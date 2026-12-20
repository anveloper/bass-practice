import type * as AlphaTabModule from "@coderline/alphatab";

export type AlphaTab = typeof AlphaTabModule;
export type Score = AlphaTabModule.model.Score;
export type Track = AlphaTabModule.model.Track;
export type Beat = AlphaTabModule.model.Beat;

export type TimedNote = { start: number; end: number; key: number; velocity: number };
export type TimedBar = {
  index: number;
  start: number;
  end: number;
  beats: { beat: Beat; time: number }[];
  rest: boolean;
};
export type Timeline = {
  bars: TimedBar[];
  notes: TimedNote[];
  end: number;
  tempos: { tick: number; bpm: number; time: number }[];
};

/** Loaded practice data: the score plus what a JSON source may add. */
export type LoadedScore = { score: Score; title?: string; artist?: string; chords?: string[][] };

export const parse = (at: AlphaTab, data: string | Uint8Array): Score => {
  const loader = at.importer.ScoreLoader;
  const score = typeof data === "string" ? loader.loadAlphaTex(data) : loader.loadScoreFromBytes(data);
  if (!score.masterBars.length || !score.tracks.length) throw Error("빈 악보");
  for (const track of score.tracks)
    for (const staff of track.staves) {
      if (staff.isPercussion || !staff.tuning.length) continue;
      staff.showTablature = true;
      staff.showStandardNotation = true;
      if (staff.tuning.join() === "43,38,33,28") for (const bar of staff.bars) bar.clef = at.model.Clef.F4;
    }
  score.stylesheet.multiTrackMultiBarRest = false;
  score.stylesheet.perTrackMultiBarRest = null;
  return score;
};

/** A GM bass program first, then a track named bass (not bass drum). */
export const preferredTrack = (score: Score) => {
  const program = score.tracks.findIndex(
    ({ playbackInfo }) => playbackInfo.program >= 32 && playbackInfo.program <= 39
  );
  if (program >= 0) return program;
  const named = score.tracks.findIndex(
    ({ name }) => /bass|베이스/i.test(name) && !/bass\s*drum|베이스\s*드럼/i.test(name)
  );
  return Math.max(0, named);
};

export const chordNames = (track: Track, index: number) => {
  const events: { time: number; name: string }[] = [];
  for (const staff of track.staves)
    for (const voice of staff.bars[index]?.voices ?? [])
      for (const beat of voice.beats) {
        const name = beat.chord?.name?.trim();
        if (name) events.push({ time: beat.displayStart, name });
      }
  return events.sort((a, b) => a.time - b.time).map((e) => e.name);
};

/** Paired notes and bar times in seconds, captured before alphaTab splits notes into MIDI on/off events. */
export const scoreTimeline = (at: AlphaTab, score: Score, track: number): Timeline => {
  const file = new at.midi.MidiFile();
  const handler = new at.midi.AlphaSynthMidiFileHandler(file);
  const generator = new at.midi.MidiFileGenerator(score, null, handler);
  const ticks: { start: number; end: number; key: number; velocity: number }[] = [];
  const tempos = [{ tick: 0, bpm: score.tempo, time: 0 }];
  handler.addNote = (index, tick, length, key, velocity) => {
    if (index === track && length > 0 && velocity > 0) ticks.push({ start: tick, end: tick + length, key, velocity });
  };
  handler.addTempo = (tick, bpm) => {
    tempos.push({ tick, bpm, time: 0 });
  };
  generator.generate();
  tempos.sort((a, b) => a.tick - b.tick);

  // Convert both ends independently so sustained notes can span tempo changes.
  const seconds = (tick: number, tempo: (typeof tempos)[number]) =>
    tempo.time + ((tick - tempo.tick) * 60) / (tempo.bpm * file.division);
  for (let i = 1; i < tempos.length; i++) tempos[i].time = seconds(tempos[i].tick, tempos[i - 1]);
  const time = (tick: number) => seconds(tick, tempos.findLast((t) => t.tick <= tick) ?? tempos[0]);
  const visible = new Set([track]);
  const bars: TimedBar[] = generator.tickLookup.masterBars.map((bar) => {
    const beats: TimedBar["beats"] = [];
    // Lookup slices are relative to this occurrence of the bar, including repeats.
    for (let slice = bar.firstBeat; slice; slice = slice.nextBeat) {
      const beat = slice.getVisibleBeatAtStart(visible);
      if (beat) beats.push({ beat, time: time(bar.start + slice.start) });
    }
    return { index: bar.masterBar.index, start: time(bar.start), end: time(bar.end), beats, rest: false };
  });
  const notes = ticks.map((n) => ({ ...n, start: time(n.start), end: time(n.end) }));
  let end = bars.at(-1)?.end ?? 0;
  for (const note of notes) end = Math.max(end, note.end);
  notes.sort((a, b) => a.start - b.start);
  let next = 0;
  for (const bar of bars) {
    while (notes[next] && notes[next].end <= bar.start) next++;
    bar.rest = !(notes[next] && notes[next].start < bar.end);
  }
  return { bars, notes, end, tempos };
};

export const clockTime = (seconds: number) => {
  const whole = Math.floor(seconds + 1e-7);
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
};
