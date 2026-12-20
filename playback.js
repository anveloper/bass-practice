const $ = (id) => document.getElementById(id);
// Capture paired notes before alphaTab splits them into MIDI on/off events.
function scoreTimeline(score, track) {
  const midi = alphaTab.midi;
  const file = new midi.MidiFile();
  const handler = new midi.AlphaSynthMidiFileHandler(file);
  const generator = new midi.MidiFileGenerator(score, null, handler);
  const notes = [],
    tempos = [{ tick: 0, bpm: score.tempo, time: 0 }];
  handler.addNote = (index, tick, length, key, velocity) => {
    if (index === track && length > 0 && velocity > 0)
      notes.push({ start: tick, end: tick + length, key, velocity });
  };
  handler.addTempo = (tick, bpm) => tempos.push({ tick, bpm });
  generator.generate();
  tempos.sort((a, b) => a.tick - b.tick);

  // Convert both ends independently so sustained notes can span tempo changes.
  const seconds = (tick, tempo) =>
    tempo.time + ((tick - tempo.tick) * 60) / (tempo.bpm * file.division);
  for (let i = 1; i < tempos.length; i++)
    tempos[i].time = seconds(tempos[i].tick, tempos[i - 1]);
  const time = (tick) =>
    seconds(tick, tempos.findLast((t) => t.tick <= tick) ?? tempos[0]);
  const visible = new Set([track]);
  const bars = generator.tickLookup.masterBars.map((bar) => {
    const beats = [];
    // Lookup slices are relative to this occurrence of the bar, including repeats.
    for (let slice = bar.firstBeat; slice; slice = slice.nextBeat) {
      const beat = slice.getVisibleBeatAtStart(visible);
      if (beat) beats.push({ beat, time: time(bar.start + slice.start) });
    }
    return {
      index: bar.masterBar.index,
      start: time(bar.start),
      end: time(bar.end),
      beats,
    };
  });
  let end = bars.at(-1)?.end ?? 0;
  for (const note of notes) {
    note.start = time(note.start);
    note.end = time(note.end);
    end = Math.max(end, note.end);
  }
  notes.sort((a, b) => a.start - b.start);
  let next = 0;
  for (const bar of bars) {
    while (notes[next]?.end <= bar.start) next++;
    bar.rest = !(notes[next]?.start < bar.end);
  }
  return { bars, notes, end, tempos };
}

function soundNote(output, note, origin, rate) {
  const start = Math.max(audio.currentTime, origin + note.start / rate);
  const end = origin + note.end / rate;
  if (end <= start) return;
  const osc = audio.createOscillator(),
    gain = audio.createGain();
  osc.type = "triangle";
  osc.frequency.value = 440 * 2 ** ((note.key - 69) / 12);
  const peak = (0.32 * note.velocity) / 127;
  const attack = Math.min(0.006, (end - start) / 3);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(
    peak * 0.45,
    end - Math.min(0.035, (end - start) / 3),
  );
  gain.gain.linearRampToValueAtTime(0, end);
  osc.connect(gain).connect(output);
  const voices = session.voices;
  voices.add(osc);
  osc.onended = () => voices.delete(osc);
  osc.start(start);
  osc.stop(end);
}

const scorePlay = $("score-play"),
  scoreStop = $("score-stop"),
  statusText = $("score-status");
let timeline, session, marker;
function markBar(index, manual = false) {
  const next =
    mode === "Chords"
      ? paper.children[0]?.children[index]
      : scoreRows.get(index)?.svg;
  if (marker !== next) {
    marker?.setAttribute("data-playing", "false");
    marker = next;
    marker?.setAttribute("data-playing", "true");
  }
  if (video) placeVideo();
  if (
    !marker ||
    (!manual && (!session || !(session.output || video?.state === PLAYING)))
  )
    return;
  const row =
    mode === "Chords"
      ? paper.children[0].children[index - (index % columns)]
      : marker;
  if (!manual && session.followed === row) return;
  if (!manual) session.followed = row;
  const { top, bottom } = row.getBoundingClientRect();
  const inset = $("transport").getBoundingClientRect().bottom;
  // With the video open, scroll before the bar reaches the floating video's bottom spot.
  if (top < inset || bottom > (video ? videoFloor() : window.innerHeight))
    window.scrollBy({
      top: top - inset - 6,
      behavior:
        manual || window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
    });
}
function moveCursor() {
  const s = session;
  const row = scoreRows.get(s.bar);
  const bar = timeline?.bars[s.cursor];
  if (!row || !bar || bar.index !== s.bar) return;
  if (s.row !== row || s.current !== bar) {
    const lookup = row.renderer.boundsLookup;
    const bounds = lookup.findMasterBarByIndex(s.bar)?.lineAlignedBounds;
    if (!bounds) return;
    s.row = row;
    s.current = bar;
    s.points = [{ time: bar.start, x: bounds.x }];
    for (const { beat, time } of bar.beats) {
      const x = lookup.findBeat(beat)?.onNotesX;
      if (Number.isFinite(x)) s.points.push({ time, x });
    }
    s.points.push({ time: bar.end, x: bounds.x + bounds.w });
    const line = (s.line ??= document.createElementNS(
      "http://www.w3.org/2000/svg",
      "line",
    ));
    line.setAttribute("class", "playback-cursor");
    line.setAttribute("y1", bounds.y - row.y);
    line.setAttribute("y2", bounds.y + bounds.h - row.y);
    if (line.parentNode !== row.svg) row.svg.append(line);
  }
  const i = s.points.findLastIndex((p) => p.time <= s.now);
  const from = s.points[Math.max(0, i)],
    to = s.points[i + 1];
  const x =
    to && i >= 0
      ? from.x + ((to.x - from.x) * (s.now - from.time)) / (to.time - from.time)
      : from.x;
  s.line.setAttribute("x1", x - row.x);
  s.line.setAttribute("x2", x - row.x);
}
const speed = $("speed");
speed.onchange = () => updatePlayback();
function clockTime(seconds) {
  const whole = Math.floor(seconds + 1e-7);
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}
function updateClock(now) {
  const rate = video?.rate ?? session?.rate ?? Number(speed.value) / 100;
  const tempo =
    timeline.tempos.findLast((t) => t.time <= now) ?? timeline.tempos[0];
  const position = video
    ? "악보 " + clockTime(now) + " / " + clockTime(timeline.end)
    : clockTime(now / rate) + " / " + clockTime(timeline.end / rate);
  const text = `${Math.round(tempo.bpm * rate * 10) / 10} BPM · ${position}`;
  if ($("clock").textContent !== text) $("clock").textContent = text;
}
function updatePlayback() {
  updateNavigation();
  let ready = active?.score && !active.loading;
  if (ready && !timeline) {
    try {
      timeline = scoreTimeline(active.score, active.track);
    } catch (error) {
      console.error(error);
      ready = false;
      $("error").textContent = "이 악보의 재생 시간을 계산할 수 없습니다.";
    }
  }
  videoControls(ready);
  speed.disabled = !!(session?.pending || session?.output);
  if (ready)
    updateClock(
      session?.now ??
        timeline.bars.find((b) => b.index === startBar)?.start ??
        0,
    );
  else $("clock").textContent = "";
  if (video) {
    const playing = video.state === PLAYING || video.state === BUFFERING;
    scorePlay.disabled = !ready || !video.ready;
    scoreStop.disabled = !session && !playing && !video.starting;
    scorePlay.textContent = playing ? "Ⅱ 일시정지" : "▶ 영상 재생";
    statusText.textContent = session
      ? session.bar +
        1 +
        "마디 · " +
        (video.state === BUFFERING
          ? "버퍼링"
          : playing
            ? session.rest
              ? "쉼표"
              : "영상 재생 중"
            : "일시정지")
      : `영상 · ${startBar + 1}마디부터`;
  } else {
    scorePlay.disabled = !ready || !!session?.pending;
    scoreStop.disabled = !session;
    scorePlay.textContent = session?.output ? "Ⅱ 일시정지" : "▶ 악보 재생";
    statusText.textContent = session
      ? `${session.bar + 1}마디 · ${session.output ? (session.rest ? "쉼표" : "재생 중") : "일시정지"}${session.output ? " · 속도 변경은 일시정지 후" : ""}`
      : ready
        ? `합성음 · ${startBar + 1}마디부터`
        : "";
  }
  if (!session && ready && startBar) markBar(startBar);
  if (session) {
    markBar(session.bar);
    moveCursor();
  }
}
function silence() {
  clearTimeout(session.timer);
  session.output?.disconnect();
  session.output = null;
  for (const osc of session.voices) osc.stop();
  session.voices.clear();
}
function stopScore() {
  if (video) pauseVideo();
  clearSession();
}
function clearSession() {
  if (session?.voices) silence();
  session?.line?.remove();
  session = null;
  marker?.setAttribute("data-playing", "false");
  marker = null;
  updatePlayback();
}
function schedule() {
  const s = session;
  const now = (audio.currentTime - s.origin) * s.rate;
  if (now >= timeline.end) return stopScore();
  while (
    s.next < timeline.notes.length &&
    timeline.notes[s.next].start <= now + 0.15 * s.rate
  ) {
    const note = timeline.notes[s.next++];
    if (note.end > now) soundNote(s.output, note, s.origin, s.rate);
  }
  syncPosition(s, now);
  s.timer = setTimeout(schedule, 30);
}
function syncPosition(s, now) {
  s.now = now;
  updateClock(now);
  if (
    now < timeline.bars[s.cursor].start ||
    timeline.bars[s.cursor + 1]?.start <= now
  ) {
    let low = 0,
      high = timeline.bars.length;
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2);
      if (timeline.bars[mid].start <= now) low = mid;
      else high = mid;
    }
    s.cursor = low;
  }
  const current = timeline.bars[s.cursor];
  const bar = current.index;
  if (s.bar !== bar || s.rest == null) {
    s.rest = current.rest;
    s.bar = bar;
    updatePlayback();
  } else moveCursor();
}
scorePlay.onclick = async () => {
  if (video) return toggleVideoPlayback();
  if (session?.output) {
    session.offset = Math.max(
      session.offset,
      (audio.currentTime - session.origin) * session.rate,
    );
    if (session.offset >= timeline.end) return stopScore();
    silence();
    session.rate = null;
    syncPosition(session, session.offset);
    updatePlayback();
    return;
  }
  const s = (session ??= { bar: startBar, voices: new Set() });
  s.rate = Number(speed.value) / 100;
  s.pending = true;
  updatePlayback();
  try {
    audio ??= new AudioContext();
    await audio.resume();
    if (session !== s) return;

    if (s.offset == null) {
      const first = timeline.bars.findIndex((b) => b.index === startBar);
      const start = timeline.bars[first]?.start;
      if (start == null || !timeline.notes.length) {
        stopScore();
        statusText.textContent = "선택한 마디부터 재생할 음이 없습니다.";
        return;
      }
      s.offset = s.now = start;
      s.cursor = first;
    }
    s.next = timeline.notes.findIndex((n) => n.end > s.offset);
    if (s.next < 0) s.next = timeline.notes.length;
    s.output = audio.createGain();
    s.output.connect(audio.destination);
    s.origin = audio.currentTime - s.offset / s.rate;
    s.pending = false;
    updatePlayback();
    schedule();
  } catch (error) {
    if (session !== s) return;
    console.error(error);
    stopScore();
    statusText.textContent =
      "악보를 재생할 수 없습니다. 오디오 설정과 악보를 확인하세요.";
  }
};
scoreStop.onclick = stopScore;
window.addEventListener("pagehide", stopScore);
