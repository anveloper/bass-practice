// Run the entry scripts with a small DOM stand-in and the real vendored renderer.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const read = (path) => fs.readFileSync(path.split("?")[0], "utf8");
const html = read("index.html");
class Element {
  getBoundingClientRect() {
    return this.rect ?? { top: 0, bottom: 0, left: 0, width: this.clientWidth };
  }

  style = {};
  children = [];
  dataset = {};
  clientWidth = 1260;
  setAttribute(key, value) {
    this[key] = value;
  }
  removeAttribute(key) {
    delete this[key];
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
nodes.speed.value = "100";
const sounds = [],
  requests = [];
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
    addEventListener(type, handler) {
      this[type] = handler;
    },
  },
  location: { origin: "http://127.0.0.1:8000", hash: "" },
  history: {
    pushState(_, __, url) {
      context.location.hash = url;
    },
    replaceState(_, __, url) {
      context.location.hash = url;
    },
  },
  window: {
    addEventListener() {},
    scrollTo() {},
    innerHeight: 800,
    scrollBy(opts) {
      this.scroll = opts;
    },
    matchMedia: () => ({ matches: true }),
  },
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
  fetch: async (path) => {
    requests.push(path);
    return {
      ok: true,
      json: () => JSON.parse(read(path)),
      text: async () => read(path),
    };
  },
  Uint8Array,
});
for (const [, path] of html.matchAll(/script defer src="(.*?)"/g)) {
  if (path.includes("vendor")) context.alphaTab = require(path);
  else vm.runInContext(read(path), context);
}
const { paper, library, modes } = nodes;
const run = (code) => vm.runInContext(code, context);
(async () => {
  assert.deepEqual(
    library.children.map((button) => button.textContent),
    ["크로매틱", "Maria También (Live on KEXP)", "Dean Town", "Hysteria"],
  );
  for (const asset of [
    "style.css",
    "library.js",
    "playback.js",
    "video.js",
    "app.js",
  ])
    assert.ok(html.includes(`./${asset}?v=one-line-2`));
  assert.doesNotMatch(html, /Songsterr|target="_blank"/);
  assert.match(html, /value="100" selected/);
  assert.equal(paper.children.length, 6);
  assert.ok(!nodes.pager);
  assert.doesNotMatch(html, /내 악보 열기/);
  assert.match(
    html,
    /<details id="lesson" hidden>\s*<summary>개인 레슨 파일 \(선택\)<\/summary>/,
  );
  const jumpTo = (value) => {
    nodes.bar.value = String(value);
    nodes.navigation.onsubmit({ preventDefault() {} });
  };
  assert.equal(nodes.position.textContent, "1 / 24");
  nodes.next.click();
  assert.equal(nodes.position.textContent, "5 / 24");
  nodes.previous.click();
  assert.equal(run("startBar"), 0);
  jumpTo(24);
  assert.ok(nodes.next.disabled);
  jumpTo(25);
  assert.equal(run("startBar"), 23);
  nodes.first.click();
  assert.equal(run("startBar"), 0);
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
  const target = paper.children[3];
  target.rect = { top: 900, bottom: 1050 };
  run("audio.currentTime = 24.1");
  scheduled();
  assert.equal(nodes.position.textContent, "13 / 24");
  assert.equal(target["data-playing"], "true");
  assert.equal(cursor.parentNode, target);
  assert.equal(context.window.scroll.behavior, "instant");
  context.window.scroll = null;
  scheduled();
  assert.equal(context.window.scroll, null);
  jumpTo(19);
  assert.equal(run("session"), null);
  assert.equal(run("startBar"), 18);
  assert.equal(nodes.position.textContent, "19 / 24");
  nodes.first.click();
  stop.click();
  assert.equal(cursor.parentNode, null);
  assert.equal(scheduled, null);
  paper.clientWidth = 354;
  for (const i of [0, 1, 2]) {
    await library.children[i + 1].click();
    assert.equal(nodes.lesson.open, false);
    assert.ok(nodes.alignment.hidden && !nodes.modes.hidden);
    assert.equal(run("active.score.masterBars.length"), [83, 97, 87][i]);
    assert.equal(run("active.score.tempo"), [105, 110, 93][i]);
    assert.ok(
      nodes.detail.textContent.includes(
        ["3분 14초", "3분 33초", "3분 47초"][i],
      ),
    );
    assert.ok(!nodes.transport.hidden && !paper.hidden);
    assert.equal(nodes.player.childElementCount, 0);
    assert.ok(!play.disabled && !nodes.song.hidden);
  }
  // Each practice has its own address: a reload opens the same one.
  assert.equal(run("location.hash"), "#hysteria");
  run('location.hash = "#dean-town"');
  assert.equal(run("route() === library[2]"), true);
  run('location.hash = "#nothing"');
  assert.equal(run("route() === library[0]"), true);
  run('location.hash = "#hysteria"');
  assert.deepEqual(
    requests,
    ["maria-tambien", "dean-town", "hysteria"].map(
      (name) => `./scores/${name}-beginner.alphatex`,
    ),
  );
  requests.length = 0;
  // The video-only path: what a song shows when its arrangement is unavailable.
  run("delete library[2].src; delete library[2].score");
  await library.children[2].click();
  let player;
  const toggle = nodes["video-toggle"];
  const scriptHead = (context.document.head = new Element());
  const loading = toggle.click();
  assert.equal(
    scriptHead.children[0].src,
    "https://www.youtube.com/iframe_api",
  );
  scriptHead.children[0].onerror();
  await loading;
  assert.equal(nodes["video-panel"].hidden, true);
  const retry = toggle.click();
  await toggle.click();
  context.window.YT = {
    Player: class {
      time = 0;
      state = -1;
      rate = 1;
      seeks = [];
      constructor(frame, { events }) {
        player = this;
        this.events = events;
        assert.equal(frame.referrerPolicy, "strict-origin-when-cross-origin");
        assert.match(
          frame.src,
          /enablejsapi=1&playsinline=1&origin=http%3A%2F%2F127.0.0.1/,
        );
      }
      ready() {
        this.events.onReady({ target: this });
      }
      change(data) {
        this.state = data;
        this.events.onStateChange({ data });
      }
      getCurrentTime() {
        return this.time;
      }
      getPlayerState() {
        return this.state;
      }
      getAvailablePlaybackRates() {
        return [0.5, 1, 1.5];
      }
      getPlaybackRate() {
        return this.rate;
      }
      setPlaybackRate(rate) {
        this.requested = rate;
      }
      seekTo(time) {
        this.seeks.push(time);
        this.time = time;
      }
      playVideo() {
        this.change(1);
      }
      pauseVideo() {
        this.change(2);
      }
      destroy() {
        this.destroyed = true;
      }
    },
  };
  context.window.onYouTubeIframeAPIReady();
  await retry;
  assert.equal(player, undefined);
  await toggle.click();
  player.ready();
  player.playVideo();
  assert.equal(nodes["video-message"].textContent, "");
  assert.equal(run("session"), null);
  assert.equal(scheduled, null);
  await run('select(active,{name:"local.atex",text:async()=>exercise})');
  assert.ok(!player.destroyed);
  assert.equal(player.state, 2);
  assert.equal(nodes.alignment.hidden, false);
  assert.equal(run("session"), null);
  player.time = 2.5;
  player.playVideo();
  assert.equal(run("session.bar"), 1);
  const stale = player;
  await library.children[1].click();
  assert.ok(stale.destroyed);
  // Measured bar times: the score follows the recording, not its own tempo.
  await toggle.click();
  player.ready();
  const barAt = (i) => run(`library[1].sync[${i}]`);
  assert.match(nodes.calibration.textContent, /원곡 맞춤/);
  assert.ok(
    Math.abs(run("toVideo(timeline.bars[80].start)") - barAt(80)) < 1e-9,
  );
  player.time = (barAt(80) + barAt(81)) / 2;
  player.playVideo();
  assert.equal(run("session.bar"), 80);
  // The floating video stays at the bottom and moves up only while it would cover the playing bar.
  const panel = nodes["video-panel"];
  panel.offsetHeight = 200;
  nodes.controls.rect = { top: 0, bottom: 50 };
  run("marker").rect = { top: 100, bottom: 250 };
  run("placeVideo()");
  assert.equal(panel.style.top, "588px");
  run("marker").rect = { top: 560, bottom: 700 };
  run("placeVideo()");
  assert.equal(panel.style.top, "62px");
  delete nodes.controls.rect;
  await toggle.click();
  for (const data of [100, 101, 150, 153]) {
    await toggle.click();
    stale.events.onError({ data: 150 });
    assert.ok(!nodes["video-panel"].hidden);
    player.events.onError({ data });
    assert.ok(player.destroyed);
    assert.ok(nodes["video-message"].textContent.includes(String(data)));
  }

  await nodes.sample.click();
  assert.equal(nodes.position.textContent, "1 / 108");
  assert.ok(!nodes.transport.hidden && !paper.hidden && nodes.song.hidden);
  nodes.bar.value = "87";
  const before = sounds.length;
  await play.click();
  assert.equal(run("session.bar"), 0);
  assert.equal(sounds.length, before);
  assert.match(nodes["score-status"].textContent, /1마디 · 쉼표/);
  run("audio.currentTime = session.origin + 6*4*60/128");
  scheduled();
  assert.equal(run("session.bar"), 6);
  assert.equal(nodes.bar.value, "87");
  assert.equal(nodes.position.textContent, "7 / 108");
  assert.equal(sounds.length, before);
  run("audio.currentTime = session.origin + 7*4*60/128 - 0.12");
  scheduled();
  assert.ok(Math.abs(sounds.at(-1).frequency.value - 82.41) < 0.01);
  assert.ok(Math.abs(sounds.at(-1).endTime - 24.1 - (7 * 4 * 60) / 128) < 1e-6);
  run("audio.currentTime = session.origin + 13.2");
  scheduled();
  assert.match(nodes["score-status"].textContent, /8마디 · 쉼표/);
  await library.children.at(-1).click();
  assert.equal(scheduled, null);
  assert.equal(run("session"), null);
  assert.ok(!play.disabled);
  context.fixture = String.raw`\tempo 120
\track "Bass" \tuning (G2 D2 A1 E1)
0.4.4 r.4 (1.3 2.2).2 | \tempo 60 1.4.1
\track "Other" 1.1.1`;
  await run('select(library[1],{name:"tracks.atex",text:async()=>fixture})');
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
  function checkRows(total, columns) {
    assert.equal(paper.children.length, Math.ceil(total / columns));
    assert.equal(run("scoreRows.size"), total);
    if (columns === 4) {
      for (let i = 0; i < paper.children.length; i += 3) {
        const height = paper.children.slice(i, i + 3).reduce((sum, svg) => {
          const [, , w, h] = svg.viewBox.split(" ").map(Number);
          return sum + (h * paper.clientWidth) / w;
        }, 0);
        assert.ok(height < 550);
      }
    }
    for (const [j, svg] of paper.children.entries()) {
      const start = j * columns;
      assert.equal(
        svg["aria-label"],
        `${start + 1}–${Math.min(total, start + columns)}마디`,
      );
      assert.equal(svg.xml.includes("&#57442;"), run('mode!=="Tab"'));
      assert.ok(!svg.xml.includes("NaN"));
    }
  }
  for (const [button, total] of [
    [library.children[0], 24],
    [nodes.sample, 108],
  ]) {
    await button.click();
    for (const [width, columns] of [
      [1440, 4],
      [390, 2],
      [1260, 4],
      [354, 2],
    ]) {
      paper.clientWidth = width;
      for (const mode of modes.children.slice(0, 3)) {
        mode.click();
        checkRows(total, columns);
      }
      modes.children[3].click();
      assert.match(paper.textContent, /코드 정보가 없습니다/);
    }
  }
  await library.children.at(-1).click();

  await run(
    'select(active,{name:"test.atex",text:async()=>exercise.split(" | ").slice(0,7).join(" | ")})',
  );
  modes.children[2].click();
  checkRows(7, 2);
  run('active.chords=[[],[],[],[],[],[],["Dm","G7"]]');
  modes.children[3].click();
  assert.equal(paper.children[0].children.length, 7);
  assert.equal(paper.children[0].children[6].children[1], "Dm  G7");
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
  // Original 96-bar exercise. Four repeated bars give 50 bars at each tempo.
  const backing = Array.from({ length: 96 }, (_, i) => {
    const directive = { 0: "\\ro", 3: "\\rc 2", 46: "\\tempo 100" }[i] || "";
    return directive + " 0.1.1";
  });
  const low = backing.map((_, i) =>
    i === 0 || i === 12
      ? "r.1"
      : Array.from(
          { length: 8 },
          (_, j) => `${(i + j) % 5}.${4 - (j % 3)}.8`,
        ).join(" "),
  );
  context.band = String.raw`\tempo 120
    \track "Guitar" { instrument 25 } ${backing.join(" | ")}
    \track "Low" { instrument 35 } \tuning (G2 D2 A1 E1) ${low.join(" | ")}`;
  paper.clientWidth = 1260;
  await library.children[2].click();
  nodes.file.files = [{ name: "band.atex", text: async () => context.band }];
  await nodes.file.onchange();
  assert.equal(nodes.tracks.selectedIndex, 1);
  assert.equal(run("timeline.bars.length"), 100);
  assert.equal(run("timeline.notes.length"), 97 * 8);
  assert.equal(nodes.clock.textContent, "120 BPM · 0:00 / 3:40");
  function setSpeed(value) {
    assert.ok(!nodes.speed.disabled);
    nodes.speed.value = String(value);
    nodes.speed.onchange();
  }
  checkRows(96, 4);
  paper.clientWidth = 354;
  run("render()");
  checkRows(96, 2);
  paper.clientWidth = 1260;
  run("render()");
  checkRows(96, 4);
  setSpeed(50);
  run("chooseBar(12)");
  assert.equal(nodes.clock.textContent, "60 BPM · 1:04 / 7:20");
  const count = sounds.length;
  run("audio.currentTime=100");
  await play.click();
  assert.ok(nodes.speed.disabled);
  assert.equal(sounds.length, count);
  assert.equal(run("session.offset"), 32);
  run("audio.currentTime=103.9");
  scheduled();
  assert.equal(sounds.at(-1).startTime, 104);
  assert.equal(sounds.at(-1).endTime, 104.5);
  run("audio.currentTime=104.25");
  await play.click();
  const saved = run("session.line.x1");
  setSpeed(125);
  await play.click();
  assert.ok(Math.abs(saved - run("session.line.x1")) < 1e-6);
  assert.ok(Math.abs(sounds.at(-2).endTime - 104.35) < 1e-6);
  run("audio.currentTime=session.origin+80.01");
  scheduled();
  assert.equal(nodes.clock.textContent, "125 BPM · 1:20 / 2:56");
  assert.ok(run("session.bar >=36 && session.bar <48"));
  assert.ok(
    Math.abs(sounds.at(-1).endTime - run("session.origin") - 80.24) < 1e-6,
  );
  run("audio.currentTime=session.origin+176.01");
  scheduled();
  assert.equal(scheduled, null);
  assert.ok(stop.disabled);
  setSpeed(100);

  // The first bass note follows a full bar of rest. Repeats shift later measures.
  run("chooseBar(0)");
  await play.click();
  const local = run("session");
  await toggle.click();
  assert.equal(local.output, null);
  const soundCount = sounds.length;
  player.ready();
  assert.match(nodes.calibration.textContent, /미보정/);
  player.time = 5.25;
  player.playVideo();
  nodes.tap.click();
  assert.equal(run("video.offset"), 3.25);
  assert.equal(run("session.now"), 2);
  assert.equal(run("session.line.x1"), beatX(1, 0));
  nodes.earlier.click();
  assert.equal(run("video.offset"), 3.15);
  nodes.later.click();
  nodes.offset.valueAsNumber = -1;
  nodes.offset.onchange();
  assert.equal(run("session.now"), 6.25);
  nodes.tap.click();
  player.time = 104.25;
  scheduled();
  assert.ok(run("session.bar >=36 && session.bar <48"));
  nodes["video-rate"].value = "0.5";
  nodes["video-rate"].onchange();
  assert.equal(player.requested, 0.5);
  assert.match(nodes.clock.textContent, /^100 BPM/);
  player.rate = 0.5;
  player.events.onPlaybackRateChange();
  assert.match(nodes.clock.textContent, /^50 BPM/);
  player.change(3);
  player.time = 6.25;
  assert.equal(scheduled, null);
  assert.equal(run("session.now"), 101);
  player.playVideo();
  assert.equal(run("session.now"), 3);
  assert.equal(run("session.bar"), 1);
  assert.match(nodes.clock.textContent, /^60 BPM/);
  await play.click();
  assert.equal(player.state, 2);
  player.time = 12.25;
  scheduled();
  assert.equal(run("session.now"), 9);
  await play.click();
  assert.deepEqual(player.seeks, []);
  const row = paper.children[3];
  const bounds = run(
    "scoreRows.get(12).renderer.boundsLookup.findMasterBarByIndex(12).lineAlignedBounds",
  );
  row.onclick({
    clientX:
      ((bounds.x + bounds.w / 2) * row.clientWidth) /
      Number(row.viewBox.split(" ")[2]),
  });
  assert.equal(player.state, 2);
  assert.equal(scheduled, null);
  await play.click();
  assert.deepEqual(player.seeks, [35.25]);
  assert.equal(run("session.bar"), 12);
  player.change(0);
  assert.equal(run("session"), null);
  assert.equal(scheduled, null);
  player.events.onAutoplayBlocked();
  assert.match(nodes["video-message"].textContent, /차단/);
  player.playVideo();
  nodes.tracks.selectedIndex = 0;
  nodes.tracks.onchange();
  assert.equal(player.state, 2);
  assert.equal(scheduled, null);
  assert.equal(run("video.offset"), 0);
  assert.equal(sounds.length, soundCount);
  await toggle.click();
  assert.ok(player.destroyed);
  assert.equal(nodes["local-speed"].hidden, false);
  assert.equal(scheduled, null);

  // A held note overlaps three shorter attacks. Resume inside both voices.
  context.poly = String.raw`\tempo 120 \track "Lead" 1.1.1
  \track "Electric Bass" \tuning (G2 D2 A1 E1)
  \voice 0.4.1 \voice 1.3.4 2.3.4 3.3.4 4.3.4`;
  await run('select(active,{name:"voices.atex",text:async()=>poly})');
  assert.equal(nodes.tracks.selectedIndex, 1);
  await play.click();
  run("audio.currentTime=session.origin+1.25");
  await play.click();
  const polyCount = sounds.length;
  await play.click();
  assert.equal(sounds.length, polyCount + 2);
  assert.deepEqual(
    sounds
      .slice(-2)
      .map((n) => n.endTime - run("session.origin"))
      .sort(),
    [1.5, 2],
  );
  stop.click();
  const pending = play.click();
  stop.click();
  await pending;
  assert.equal(scheduled, null);
  assert.equal(run("session"), null);
  for (const [i, filename] of [
    "tracks.atex",
    "voices.atex",
    "test.musicxml",
  ].entries()) {
    await library.children[i + 1].click();
    assert.equal(nodes.filename.textContent, filename);
    assert.ok(!nodes.transport.hidden && !paper.hidden);
    assert.ok(
      nodes.title.textContent.includes(library.children[i + 1].textContent),
    );
  }
  assert.deepEqual(requests, ["./scores/its-a-vibe.json"]);

  console.log("Continuous score and playback tests passed");
})();
