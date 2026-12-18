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

  // Convert both ends independently so sustained notes can span tempo changes.
  const seconds = (tick, tempo) =>
    tempo.time + ((tick - tempo.tick) * 60) / (tempo.bpm * file.division);
  for (let i = 1; i < tempos.length; i++)
    tempos[i].time = seconds(tempos[i].tick, tempos[i - 1]);
  const time = (tick) =>
    seconds(tick, tempos.findLast((t) => t.tick <= tick) ?? tempos[0]);
  const bars = generator.tickLookup.masterBars.map((bar) => ({
    index: bar.masterBar.index,
    start: time(bar.start),
    end: time(bar.end),
  }));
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
  return { bars, notes, end };
}

function soundNote(output, note, origin) {
  const start = Math.max(audio.currentTime, origin + note.start);
  const end = origin + note.end;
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
function markBar(index) {
  marker?.setAttribute("data-playing", "false");
  marker =
    mode === "Chords"
      ? paper.children[0]?.children[index - pageStart]
      : paper.children[Math.floor((index - pageStart) / columns)];
  marker?.setAttribute("data-playing", "true");
}
function updatePlayback() {
  const ready = active.score && !active.loading;
  scorePlay.disabled = !ready || !!session?.pending;
  scoreStop.disabled = !session;
  scorePlay.textContent = session?.output ? "Ⅱ 일시정지" : "▶ 악보 재생";
  statusText.textContent = session
    ? `${session.bar + 1}마디 · ${session.output ? (session.rest ? "쉼표" : "재생 중") : "일시정지"}`
    : ready
      ? "합성 베이스 · 현재 페이지부터 첫 음 재생"
      : "";
  if (session) markBar(session.bar);
}
function silence() {
  clearTimeout(session.timer);
  session.output?.disconnect();
  session.output = null;
  for (const osc of session.voices) osc.stop();
  session.voices.clear();
}
function stopScore() {
  if (session) silence();
  session = null;
  marker?.setAttribute("data-playing", "false");
  marker = null;
  updatePlayback();
}
function schedule() {
  const s = session;
  const now = audio.currentTime - s.origin;
  if (now >= timeline.end) return stopScore();
  while (
    s.next < timeline.notes.length &&
    timeline.notes[s.next].start <= now + 0.15
  ) {
    const note = timeline.notes[s.next++];
    if (note.end > now) soundNote(s.output, note, s.origin);
  }
  while (timeline.bars[s.cursor + 1]?.start <= now) s.cursor++;
  const current = timeline.bars[s.cursor];
  const bar = current.index;
  if (s.bar !== bar || s.rest == null) {
    s.rest = current.rest;
    s.bar = active.position = bar;
    if (bar < pageStart || bar >= pageStart + columns * 3) render();
    else updatePlayback();
  }
  s.timer = setTimeout(schedule, 30);
}
scorePlay.onclick = async () => {
  if (session?.output) {
    session.offset = Math.max(
      session.offset,
      audio.currentTime - session.origin,
    );
    silence();
    updatePlayback();
    return;
  }
  const s = (session ??= { bar: pageStart, voices: new Set() });
  s.pending = true;
  updatePlayback();
  try {
    audio ??= new AudioContext();
    await audio.resume();
    if (session !== s) return;
    if (!timeline) timeline = scoreTimeline(active.score, active.track);
    if (s.offset == null) {
      const first = timeline.bars.findIndex((b) => b.index === pageStart);
      const start = timeline.bars[first]?.start;
      const note = timeline.notes.find((n) => n.end > start);
      if (!note) {
        stopScore();
        statusText.textContent = "이 페이지부터 재생할 음이 없습니다.";
        return;
      }
      s.offset = Math.max(start, note.start);
      s.cursor = first;
    }
    s.next = timeline.notes.findIndex((n) => n.end > s.offset);
    if (s.next < 0) s.next = timeline.notes.length;
    s.output = audio.createGain();
    s.output.connect(audio.destination);
    s.origin = audio.currentTime - s.offset;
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
