const paper = $("paper"),
  picker = $("file"),
  tracks = $("tracks");
let active,
  mode = "ScoreTab",
  request = 0;
function preferredTrack(score) {
  const program = score.tracks.findIndex(
    ({ playbackInfo: { program } }) => program >= 32 && program <= 39,
  );
  if (program >= 0) return program;
  const named = score.tracks.findIndex(
    ({ name }) =>
      /bass|베이스/i.test(name) && !/bass\s*drum|베이스\s*드럼/i.test(name),
  );
  return Math.max(0, named);
}

function parse(data) {
  const loader = alphaTab.importer.ScoreLoader;
  const score =
    typeof data === "string"
      ? loader.loadAlphaTex(data)
      : loader.loadScoreFromBytes(data);
  if (!score.masterBars.length || !score.tracks.length) throw Error("빈 악보");
  for (const track of score.tracks) {
    for (const staff of track.staves) {
      if (staff.isPercussion) continue;
      if (staff.tuning.length) {
        staff.showTablature = true;
        staff.showStandardNotation = true;
        if (staff.tuning.join() === "43,38,33,28")
          for (const bar of staff.bars) bar.clef = alphaTab.model.Clef.F4;
      }
    }
  }
  score.stylesheet.multiTrackMultiBarRest = false;
  score.stylesheet.perTrackMultiBarRest = null;
  return score;
}

function chordNames(track, index) {
  const events = [];
  for (const staff of track.staves)
    for (const voice of staff.bars[index]?.voices ?? []) {
      for (const beat of voice.beats) {
        const name = beat.chord?.name?.trim();
        if (name) events.push({ time: beat.displayStart, name });
      }
    }
  return events.sort((a, b) => a.time - b.time).map((e) => e.name);
}

function drawChords(track, count, columns) {
  const bars = Array.from({ length: count }, (_, i) => {
    const events = chordNames(track, i);
    return events.length
      ? events
      : active.track === 0
        ? (active.chords?.[i] ?? [])
        : [];
  });
  if (!bars.some((bar) => bar.length)) {
    paper.textContent =
      "이 트랙에 코드 정보가 없습니다. TAB 또는 오선을 선택하세요.";
    return;
  }
  const grid = document.createElement("div");
  grid.className = "chords";
  grid.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  bars.forEach((names, i) => {
    const cell = document.createElement("div"),
      number = document.createElement("small");
    number.textContent = i + 1;
    cell.append(number, names.length ? names.join("  ") : "—");
    cell.onclick = () => chooseBar(i);
    grid.append(cell);
  });
  paper.replaceChildren(grid);
}

const scoreRows = new Map();
function drawScore(track, count, columns) {
  if (
    mode === "Tab" &&
    !track.staves.some((s) => s.showTablature && s.tuning.length)
  ) {
    paper.textContent =
      "이 트랙에 현 정보가 없어 TAB을 표시할 수 없습니다. 오선을 선택하세요.";
    return;
  }
  const settings = new alphaTab.Settings();
  Object.assign(settings.core, {
    engine: "svg",
    enableLazyLoading: false,
    useWorkers: false,
  });
  Object.assign(settings.display, {
    barsPerRow: columns,
    barCountPerPartial: columns,
    startBar: 1,
    barCount: count,
    staveProfile: alphaTab.StaveProfile[mode],
    padding: [9, 8],
    lastSystemFillThreshold: 0,
  });
  for (let i = 0; i <= alphaTab.NotationElement.ChordDiagrams; i++)
    settings.notation.elements.set(i, false);
  settings.notation.elements.set(alphaTab.NotationElement.EffectTempo, false);
  if (columns === 2) settings.display.resources.tablatureFont.size = 16;
  const renderer = new alphaTab.rendering.ScoreRenderer(settings);
  renderer.width = Math.max(
    paper.clientWidth,
    columns * (active.alphaTex === exercise ? 165 : 290),
  );
  const rows = document.createDocumentFragment();
  let failed = false;
  renderer.error.on(() => (failed = true));
  renderer.partialRenderFinished.on((part) => {
    const svg = new DOMParser().parseFromString(
      part.renderResult,
      "image/svg+xml",
    ).documentElement;
    if (svg.localName !== "svg") throw Error("SVG");
    for (const el of svg.querySelectorAll("*")) {
      if (
        ![
          "g",
          "path",
          "rect",
          "text",
          "circle",
          "line",
          "ellipse",
          "polygon",
          "polyline",
          "tspan",
          "defs",
          "clipPath",
        ].includes(el.localName)
      )
        el.remove();
      for (const attr of [...el.attributes])
        if (/^on|href/i.test(attr.name) || /url\s*\(/i.test(attr.value))
          el.removeAttribute(attr.name);
    }
    svg.setAttribute("viewBox", `0 0 ${part.width} ${part.height}`);
    svg.setAttribute("role", "img");
    svg.setAttribute(
      "aria-label",
      `${part.firstMasterBarIndex + 1}–${part.lastMasterBarIndex + 1}마디`,
    );
    const row = { svg, x: part.x, y: part.y, renderer };
    for (let i = part.firstMasterBarIndex; i <= part.lastMasterBarIndex; i++)
      scoreRows.set(i, row);
    svg.onclick = (event) => {
      const rect = svg.getBoundingClientRect();
      const x =
        part.x + ((event.clientX - rect.left) * part.width) / rect.width;
      for (
        let i = part.firstMasterBarIndex;
        i <= part.lastMasterBarIndex;
        i++
      ) {
        const bounds =
          renderer.boundsLookup.findMasterBarByIndex(i)?.lineAlignedBounds;
        if (bounds && x >= bounds.x && x <= bounds.x + bounds.w)
          return chooseBar(i);
      }
    };
    rows.append(svg);
  });
  renderer.renderScore(active.score, [active.track]);
  if (
    failed ||
    renderer.boundsLookup.staffSystems.length !== Math.ceil(count / columns) ||
    !rows.childElementCount
  )
    throw Error("렌더링 실패");
  paper.replaceChildren(rows);
}

let startBar = 0,
  columns;
const jump = $("bar");
function updateNavigation() {
  const total = active?.score?.masterBars.length;
  if (!total) return;
  const current = session?.bar ?? startBar;
  jump.max = total;
  $("position").textContent = `${current + 1} / ${total}`;
  $("first").disabled = current === 0;
  $("previous").disabled = current < columns;
  $("next").disabled = current - (current % columns) + columns >= total;
}
function shiftSystem(delta) {
  const current = session?.bar ?? startBar;
  chooseBar(current - (current % columns) + delta * columns);
}
$("previous").onclick = () => shiftSystem(-1);
$("next").onclick = () => shiftSystem(1);
$("first").onclick = () => chooseBar(0);
$("navigation").onsubmit = (event) => {
  event.preventDefault();
  chooseBar(Number(jump.value) - 1);
};
function chooseBar(index) {
  if (
    !active.score ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= active.score.masterBars.length
  )
    return;
  jump.value = "";
  startBar = index;
  stopScore();
  markBar(index, true);
}
function render() {
  scoreRows.clear();
  const entry = active;
  $("title").textContent = entry.tab
    ? `${entry.artist} — ${entry.label}`
    : entry.title || entry.label;
  $("detail").textContent = entry.tab
    ? `영상 약 ${entry.duration} · 연습 포인트 — ${entry.hint}`
    : entry.hint || entry.artist || "";
  $("info").hidden = !!entry.tab;
  $("song").hidden = !entry.tab;
  $("lesson").hidden = !entry.tab;
  if (entry.tab) {
    $("duration").textContent =
      `${entry.artist} · ${entry.label} · ${entry.duration}`;
    $("edition").hidden = !(entry.publisher || entry.printScore);
    $("print-score").hidden = !entry.printScore;
    if (entry.printScore) $("print-score").href = entry.printScore;
    else $("print-score").removeAttribute("href");
    $("tab").href = entry.tab;
    $("watch").href = "https://www.youtube.com/watch?v=" + entry.video;
    $("publisher").hidden = !entry.publisher;
    if (entry.publisher) $("publisher").href = entry.publisher;
    else $("publisher").removeAttribute("href");
    $("filename").textContent = entry.filename || "";
  }
  $("transport").hidden = !entry.score;
  paper.hidden = !!entry.tab && !entry.score && !entry.loading;
  tracks.hidden = !(entry.score?.tracks.length > 1);

  $("modes").hidden = !entry.score;
  if (!entry.score) {
    updatePlayback();
    paper.textContent = entry.loading
      ? "악보 불러오는 중…"
      : entry.tab
        ? ""
        : "악보를 열 수 없습니다. 연습곡을 다시 선택하세요.";
    return;
  }
  const total = entry.score.masterBars.length;
  columns = paper.clientWidth < 800 ? 2 : 4;
  for (const button of $("modes").children)
    button.setAttribute("aria-pressed", button.dataset.mode === mode);
  try {
    const track = entry.score.tracks[entry.track];
    (mode === "Chords" ? drawChords : drawScore)(track, total, columns);
  } catch (error) {
    scoreRows.clear();
    console.error(error);
    paper.textContent =
      "악보를 표시하지 못했습니다. 다른 악보 보기를 선택하세요.";
  }
  updatePlayback();
}

async function select(entry, file) {
  const token = ++request;
  if (file && entry === active && video) resetMapping();
  else closeVideo();
  stopScore();
  startBar = 0;
  jump.value = "";
  if (!file) {
    $("lesson").open = false;
    $("edition").open = false;
    if (!entry.tab && mode === "Chords") mode = "ScoreTab";
  }
  window.scrollTo(0, 0);
  active = entry;
  timeline = null;
  $("error").textContent = "";
  for (const button of $("library").children)
    button.setAttribute("aria-pressed", button.textContent === entry.label);
  $("sample").setAttribute("aria-pressed", entry === sample);
  entry.loading = false;
  if (file || (!entry.score && (entry.src || !entry.tab))) {
    entry.loading = true;
    render();
    try {
      let data;
      if (file)
        data = /\.(alphatex|atex|txt)$/i.test(file.name)
          ? await file.text()
          : new Uint8Array(await file.arrayBuffer());
      else if (entry.src) {
        const response = await fetch(entry.src);
        if (!response.ok) throw Error("HTTP " + response.status);
        data = entry.src.endsWith(".json")
          ? await response.json()
          : /\.(alphatex|atex|txt)$/i.test(entry.src)
            ? await response.text()
            : new Uint8Array(await response.arrayBuffer());
      } else data = entry.alphaTex;
      if (token !== request) return;
      const score = parse(data.alphaTex ?? data);
      Object.assign(entry, {
        score,
        filename: file?.name,
        title: data.title || entry.title || score.title,
        artist: entry.artist || data.artist || score.artist,
        chords: data.chords ?? entry.chords,
        track: preferredTrack(score),
      });
    } catch (error) {
      if (token !== request) return;
      console.error(error);
      $("error").textContent =
        "악보를 읽지 못했습니다. 파일 형식과 내용을 확인하세요.";
    } finally {
      if (token === request) entry.loading = false;
    }
  }
  tracks.replaceChildren(
    ...(entry.score?.tracks ?? []).map(
      (track, i) => new Option(track.name || `트랙 ${i + 1}`, i),
    ),
  );
  tracks.selectedIndex = entry.track ?? -1;
  render();
}

for (const entry of library) {
  const button = document.createElement("button");
  button.textContent = entry.label;
  button.onclick = () => select(entry);
  $("library").append(button);
}
$("sample").onclick = () => select(sample);
$("open").onclick = () => picker.click();
picker.onchange = () => {
  const file = picker.files[0];
  picker.value = "";
  if (file) return select(active, file);
};
tracks.onchange = () => {
  if (video) resetMapping();
  stopScore();
  timeline = null;
  startBar = 0;
  active.track = tracks.selectedIndex;
  render();
};
for (const button of $("modes").children)
  button.onclick = () => {
    mode = button.dataset.mode;
    render();
  };
select(library[0]);
let width = paper.clientWidth;
new ResizeObserver(() => {
  if (width !== paper.clientWidth) {
    width = paper.clientWidth;
    render();
  }
}).observe(paper);

const bpm = $("bpm"),
  play = $("play");
let audio, timer, deadline;
function setTempo(delta) {
  bpm.value = Math.min(
    240,
    Math.max(30, Math.round(Number(bpm.value) || 80) + delta),
  );
}
bpm.onchange = () => setTempo(0);
$("down").onclick = () => setTempo(-1);
$("up").onclick = () => setTempo(1);
function tick() {
  const osc = audio.createOscillator(),
    gain = audio.createGain(),
    now = audio.currentTime;
  osc.frequency.value = 1100;
  gain.gain.setValueAtTime(0.28, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.06);
  $("pulse").animate(
    [{ background: "#1555df" }, { background: "#ccd4df" }],
    150,
  );
  deadline =
    Math.max(deadline, performance.now() - 30) +
    60000 / Math.min(240, Math.max(30, Number(bpm.value) || 80));
  timer = setTimeout(tick, deadline - performance.now());
}
function stop() {
  clearTimeout(timer);
  timer = null;
  play.textContent = "▶ 시작";
  play.setAttribute("aria-pressed", false);
}
play.onclick = async () => {
  if (timer) return stop();
  try {
    setTempo(0);
    audio ??= new AudioContext();
    play.disabled = true;
    await audio.resume();
    deadline = performance.now();
    tick();
    play.textContent = "■ 정지";
    play.setAttribute("aria-pressed", true);
  } catch {
    stop();
    $("error").textContent =
      "메트로놈을 시작할 수 없습니다. 브라우저의 오디오 설정을 확인하세요.";
  } finally {
    play.disabled = false;
  }
};
window.addEventListener("pagehide", stop);
