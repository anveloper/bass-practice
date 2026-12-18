// Run the entry scripts with a small DOM stand-in and the real vendored renderer.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const read = (path) => fs.readFileSync(path, "utf8");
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
    this.children.push(...children);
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
const context = vm.createContext({
  console,
  document: {
    getElementById: (id) => nodes[id],
    createElement: () => new Element(),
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
  await library.children[2].click();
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
