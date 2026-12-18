// Run the entry scripts with a small DOM stand-in and the real vendored renderer.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const read = (path) => fs.readFileSync(path.split("?")[0], "utf8");
const html = read("index.html");
class Element {
  style = {};
  children = [];
  dataset = {};
  clientWidth = 1260;
  setAttribute(key, value) {
    this[key] = value;
  }
  append(...children) {
    for (const child of children) {
      if (typeof child === "object") {
        child.remove();
        child.parentNode = this;
      }
      this.children.push(child);
    }
  }
  remove() {
    if (!this.parentNode) return;
    const siblings = this.parentNode.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentNode = null;
  }
  replaceChildren(...children) {
    this.children = children[0]?.fragment ? children[0].children : children;
  }
  get childElementCount() {
    return this.children.length;
  }
  click() {
    if (!this.disabled) return this.onclick();
  }
  querySelectorAll() {
    return [];
  }
}
const nodes = Object.fromEntries(
  [...html.matchAll(/ id="(.*?)"/g)].map((m) => [m[1], new Element()]),
);
for (const [, mode] of html.matchAll(/data-mode="(.*?)"/g))
  nodes.modes.append(Object.assign(new Element(), { dataset: { mode } }));
const sounds = [];
class AudioNode {
  frequency = {};
  gain = {
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  };
  connect(target) {
    return target;
  }
  disconnect() {}
  start(time) {
    this.startTime = time;
    sounds.push(this);
  }
  stop(time) {
    this.endTime = time;
  }
}
let scheduled;
const context = vm.createContext({
  AudioContext: class {
    currentTime = 0;
    async resume() {}
    createOscillator() {
      return new AudioNode();
    }
    createGain() {
      return new AudioNode();
    }
  },
  setTimeout(callback) {
    scheduled = callback;
    return 1;
  },
  clearTimeout() {
    scheduled = null;
  },
  console,
  document: {
    getElementById: (id) => nodes[id],
    createElement: () => new Element(),
    createElementNS: (_, localName) =>
      Object.assign(new Element(), { localName }),
    createDocumentFragment: () =>
      Object.assign(new Element(), { fragment: true }),
    addEventListener() {},
  },
  window: { addEventListener() {} },
  ResizeObserver: class {
    observe() {}
  },
  Option: class {},
  DOMParser: class {
    parseFromString(xml) {
      assert.match(xml, /^<svg .*<\/svg>$/s);
      return {
        documentElement: Object.assign(new Element(), {
          localName: "svg",
          xml,
        }),
      };
    }
  },
  fetch: async (path) => ({ ok: true, json: () => JSON.parse(read(path)) }),
  Uint8Array,
});
for (const [, path] of html.matchAll(/script defer src="(.*?)"/g)) {
  if (path.includes("vendor")) context.alphaTab = require(path);
  else vm.runInContext(read(path), context);
}
const { paper, library, modes, range, next, prev } = nodes;
const run = (code) => vm.runInContext(code, context);
(async () => {
  assert.equal(library.children.length, 4);
  assert.equal(paper.children.length, 3);
  assert.equal(range.textContent, "1–12마디");
  const play = nodes["score-play"],
    stop = nodes["score-stop"];
  await play.click();
  assert.equal(sounds.length, 1);
  assert.ok(Math.abs(sounds[0].frequency.value - 43.65) < 0.01);
  assert.equal(sounds[0].endTime, 0.5);
  const firstRow = paper.children[0];
  const cursor = firstRow.children[0];
  const beatX = (bar, beat) =>
    run(
      `scoreRows.get(${bar}).renderer.boundsLookup.findMasterBarByIndex(${bar}).bars[0].beats[${beat}].onNotesX`,
    );
  assert.equal(cursor.localName, "line");
  assert.equal(cursor.x1, beatX(0, 0));
  run("audio.currentTime = 0.2");
  scheduled();
  assert.ok(cursor.x1 > beatX(0, 0) && cursor.x1 < beatX(0, 1));
  assert.equal(cursor.x1, cursor.x2);
  const paused = cursor.x1;
  await play.click();
  assert.equal(scheduled, null);
  for (const button of modes.children.slice(0, 3)) {
    button.click();
    assert.equal(cursor.parentNode, paper.children[0]);
    assert.ok(cursor.y2 > cursor.y1);
    assert.ok(
      Math.abs(cursor.x1 - (beatX(0, 0) * 0.6 + beatX(0, 1) * 0.4)) < 1e-6,
    );
  }
  await play.click();
  assert.equal(cursor.x1, paused);
  assert.equal(sounds.at(-1).endTime, 0.5);
  const resumedRow = paper.children[0];
  run("audio.currentTime = 2.1");
  scheduled();
  assert.equal(paper.children[0], resumedRow);
  assert.match(nodes["score-status"].textContent, /2마디/);
  run("audio.currentTime = 8");
  scheduled();
  assert.equal(cursor.parentNode, paper.children[1]);
  assert.equal(resumedRow.children.length, 0);
  assert.equal(cursor.x1, beatX(4, 0));
  assert.ok(
    cursor.y1 >= 0 &&
      cursor.y2 <= Number(cursor.parentNode.viewBox.split(" ")[3]),
  );
  paper.clientWidth = 354;
  run("render()");
  assert.equal(cursor.parentNode, paper.children[2]);
  assert.equal(cursor.x1, beatX(4, 0));
  paper.clientWidth = 1260;
  run("render()");
  run("audio.currentTime = 24.1");
  scheduled();
  assert.equal(range.textContent, "13–24마디");
  assert.equal(paper.children[0]["data-playing"], "true");
  assert.equal(cursor.parentNode, paper.children[0]);
  prev.click();
  assert.equal(cursor.parentNode, null);
  assert.equal(scheduled, null);
  paper.clientWidth = 354;
  await library.children[1].click();
  await play.click();
  assert.equal(range.textContent, "7–12마디");
  assert.match(nodes["score-status"].textContent, /7마디/);
  assert.ok(Math.abs(sounds.at(-1).frequency.value - 82.41) < 0.01);
  assert.ok(Math.abs(sounds.at(-1).endTime - 24.1 - 60 / 128 / 4) < 1e-6);
  const pickup = paper.children[0].children[0];
  assert.equal(pickup.x1, beatX(6, 2));
  run("audio.currentTime = 24.4");
  scheduled();
  assert.ok(pickup.x1 > beatX(7, 0));
  assert.match(nodes["score-status"].textContent, /8마디 · 쉼표/);
  await library.children.at(-1).click();
  assert.equal(scheduled, null);
  assert.ok(play.disabled);
  context.fixture = String.raw`\tempo 120
\track "Bass" \tuning (G2 D2 A1 E1)
0.4.4 r.4 (1.3 2.2).2 | \tempo 60 1.4.1
\track "Other" 1.1.1`;
  await run('select({local:true},{name:"tracks.atex",text:async()=>fixture})');
  await play.click();
  assert.deepEqual(
    JSON.parse(
      run("JSON.stringify(timeline.notes.map(n=>[n.key,n.start,n.end]))"),
    ),
    [
      [28, 0, 0.5],
      [34, 1, 2],
      [40, 1, 2],
      [29, 2, 6],
    ],
  );
  run("audio.currentTime = session.origin + 0.5");
  scheduled();
  assert.equal(paper.children[0].children[0].x1, beatX(0, 1));
  run("audio.currentTime = session.origin + 4");
  scheduled();
  const endX = run(
    "session.row.renderer.boundsLookup.findMasterBarByIndex(1).lineAlignedBounds",
  );
  assert.ok(
    Math.abs(
      paper.children[0].children[0].x1 - (beatX(1, 0) + endX.x + endX.w) / 2,
    ) < 1e-6,
  );
  nodes.tracks.selectedIndex = 1;
  nodes.tracks.onchange();
  assert.equal(scheduled, null);
  await play.click();
  assert.equal(run("timeline.notes.length"), 1);
  assert.equal(run("timeline.notes[0].key"), 65);
  stop.click();
  assert.equal(scheduled, null);
  let pages = 0,
    maxHeight = 0;
  for (const [index, total] of [
    [0, 24],
    [1, 108],
  ]) {
    await library.children[index].click();
    for (const [width, size] of [
      [1260, 12],
      [354, 6],
    ]) {
      paper.clientWidth = width;
      run("active.position=0;render()");
      assert.ok(prev.disabled);
      for (let i = 0; i < total; i += size) {
        for (const button of modes.children.slice(0, 3)) {
          button.click();
          assert.equal(range.textContent, `${i + 1}–${i + size}마디`);
          assert.equal(paper.children.length, 3);
          let height = 0;
          for (const [j, svg] of paper.children.entries()) {
            const start = i + (j * size) / 3;
            assert.equal(
              svg["aria-label"],
              `${start + 1}–${start + size / 3}마디`,
            );
            const [, , w, h] = svg.viewBox.split(" ").map(Number);
            height += (h * width) / w;
            assert.equal(
              svg.xml.includes("&#57442;"),
              button.dataset.mode !== "Tab",
            );
            assert.ok(!svg.xml.includes("NaN"));
          }
          if (size === 12) maxHeight = Math.max(height, maxHeight);
          pages++;
        }
        if (i + size < total) next.click();
      }
      assert.ok(next.disabled);
      modes.children[3].click();
      assert.match(paper.textContent, /코드 정보가 없습니다/);
      prev.click();
      assert.equal(run("active.position"), total - 2 * size);
    }
  }
  await library.children.at(-1).click();
  assert.ok(nodes.pager.hidden);
  await run(
    'select(active,{name:"test.atex",text:async()=>exercise.split(" | ").slice(0,7).join(" | ")})',
  );
  modes.children[2].click();
  next.click();
  assert.equal(paper.children.length, 1);
  assert.equal(range.textContent, "7–7마디");
  run('active.chords=[[],[],[],[],[],[],["Dm","G7"]]');
  modes.children[3].click();
  assert.equal(paper.children[0].children[0].children[1], "Dm  G7");
  await play.click();
  assert.equal(paper.children[0].children[0]["data-playing"], "true");
  stop.click();
  assert.equal(paper.children[0].children[0]["data-playing"], "false");
  assert.equal(
    run(
      'chordNames({staves:[{bars:[{voices:[{beats:[{displayStart:10,chord:{name:"G7"}},{displayStart:0,chord:{name:"Dm"}}]}]}]}]},0).join(" ")',
    ),
    "Dm G7",
  );
  await library.children[3].click();
  const xml = `<score-partwise version="3.1">
    <part-list><score-part id="P1"><part-name>Bass</part-name></score-part></part-list>
    <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions><clef><sign>F</sign><line>4</line></clef></attributes>
    <harmony><root><root-step>D</root-step></root><kind>minor</kind></harmony>
    <note><pitch><step>D</step><octave>2</octave></pitch><duration>4</duration><type>whole</type></note>
    </measure></part></score-partwise>`;
  context.xmlFile = {
    name: "test.musicxml",
    arrayBuffer: async () => new TextEncoder().encode(xml).buffer,
  };
  await run("select(active,xmlFile)");
  assert.equal(paper.children[0].children[0].children[1], "Dm");
  modes.children[1].click();
  assert.equal(paper.children.length, 1);
  assert.ok(maxHeight < 550);
  console.log({ pages, maxHeight });
})();
