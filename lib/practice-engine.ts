// Playback for one practice page: the synthesized bass line, the bar cursor, and the official video
// that drives the cursor instead of the synth when it is open. React renders the controls from snapshots.
import { drawChords, drawScore, DrawError, type Drawn, type Mode, type Row } from "@/lib/render-score";
import { clockTime, scoreTimeline, type AlphaTab, type Score, type TimedBar, type Timeline } from "@/lib/score";
import { floatTop, toScore, toVideo } from "@/lib/video-sync";
import { loadYouTubeApi, VIDEO_STATE, videoFailureText, type YouTubePlayer } from "@/lib/youtube";

export type Snapshot = {
  total: number;
  current: number;
  prevDisabled: boolean;
  nextDisabled: boolean;
  clock: string;
  status: string;
  playLabel: string;
  playDisabled: boolean;
  stopDisabled: boolean;
  speedDisabled: boolean;
  videoOpen: boolean;
  videoLabel: string;
  alignment: boolean;
  offset: number;
  calibration: string;
  tapDisabled: boolean;
  rates: number[];
  rate: number;
  rateDisabled: boolean;
  message: string;
  error: string;
};

export type Loaded = {
  score: Score;
  track: number;
  chords?: string[][];
  /** Measured bar starts in the video; null for lesson files, which only get a start offset. */
  sync: number[] | null;
  video?: string;
  label: string;
  minBarWidth: number;
};

type Session = {
  bar: number;
  cursor: number;
  now?: number;
  rest?: boolean;
  voices: Set<OscillatorNode>;
  output?: GainNode | null;
  rate?: number | null;
  pending?: boolean;
  offset?: number;
  origin?: number;
  next?: number;
  timer?: ReturnType<typeof setTimeout>;
  followed?: Element;
  row?: Row;
  current?: TimedBar;
  points?: { time: number; x: number }[];
  line?: SVGLineElement;
};

type Video = {
  player?: YouTubePlayer;
  ready: boolean;
  rate: number;
  rates: number[];
  state: number;
  offset: number;
  calibrated: boolean;
  message: string;
  timeout?: ReturnType<typeof setTimeout>;
  poll?: ReturnType<typeof setTimeout>;
  lastTime?: number;
  starting?: boolean;
  stopped?: boolean;
};

const { PLAYING, PAUSED, BUFFERING, ENDED } = VIDEO_STATE;

export const createEngine = ({
  at,
  paper,
  controls,
  panel,
  playerHost,
  onChange,
}: {
  at: AlphaTab;
  paper: HTMLElement;
  controls: HTMLElement;
  panel: HTMLElement;
  playerHost: HTMLElement;
  onChange: (snapshot: Snapshot) => void;
}) => {
  let loaded: Loaded | null = null;
  let drawn: Drawn | null = null;
  let timeline: Timeline | null = null;
  let session: Session | null = null;
  let video: Video | null = null;
  let marker: Element | null = null;
  let audio: AudioContext | null = null;
  let mode: Mode = "ScoreTab";
  let columns = 4;
  let startBar = 0;
  let speed = 100;
  let error = "";
  let drawError = "";
  let notice = "";
  let lastSnapshot = "";
  /** Why the video closed by itself, shown until it is opened again. */
  let videoNotice = "";

  const total = () => loaded?.score.masterBars.length ?? 0;
  const syncTimes = () => loaded?.sync ?? null;

  // ---- snapshot -------------------------------------------------------------------------------
  const emit = (clockAt?: number) => {
    const ready = !!loaded && !!timeline;
    const current = session?.bar ?? startBar;
    const playing = !!video && (video.state === PLAYING || video.state === BUFFERING);
    const rate = video?.rate ?? session?.rate ?? speed / 100;
    let clock = "";
    if (timeline) {
      const now = clockAt ?? session?.now ?? timeline.bars.find((b) => b.index === startBar)?.start ?? 0;
      const tempo = timeline.tempos.findLast((t) => t.time <= now) ?? timeline.tempos[0];
      const position = video
        ? `악보 ${clockTime(now)} / ${clockTime(timeline.end)}`
        : `${clockTime(now / rate)} / ${clockTime(timeline.end / rate)}`;
      clock = `${Math.round(tempo.bpm * rate * 10) / 10} BPM · ${position}`;
    }
    let status = "";
    if (video)
      status = session
        ? `${session.bar + 1}마디 · ${
            video.state === BUFFERING ? "버퍼링" : playing ? (session.rest ? "쉼표" : "영상 재생 중") : "일시정지"
          }`
        : `영상 · ${startBar + 1}마디부터`;
    else if (session)
      status = `${session.bar + 1}마디 · ${session.output ? (session.rest ? "쉼표" : "재생 중") : "일시정지"}${
        session.output ? " · 속도 변경은 일시정지 후" : ""
      }`;
    else if (ready) status = `합성음 · ${startBar + 1}마디부터`;
    const snapshot: Snapshot = {
      total: total(),
      current,
      prevDisabled: current < columns,
      nextDisabled: current - (current % columns) + columns >= total(),
      clock,
      status: notice || status,
      playLabel: video ? (playing ? "Ⅱ 일시정지" : "▶ 영상 재생") : session?.output ? "Ⅱ 일시정지" : "▶ 악보 재생",
      playDisabled: video ? !ready || !video.ready : !ready || !!session?.pending,
      stopDisabled: video ? !session && !playing && !video.starting : !session,
      speedDisabled: !!(session?.pending || session?.output),
      videoOpen: !!video,
      videoLabel: video ? "영상 닫기" : videoNotice ? "영상 다시 열기" : "영상",
      alignment: !!video?.ready && ready,
      offset: video?.offset ?? 0,
      calibration: video?.calibrated ? "수동" : syncTimes() ? "원곡 맞춤" : "미보정",
      tapDisabled: !timeline?.notes.length,
      rates: video?.rates ?? [],
      rate: video?.rate ?? 1,
      rateDisabled: !video?.ready,
      message: video?.message ?? videoNotice,
      error: drawError || error,
    };
    const key = JSON.stringify(snapshot);
    if (key !== lastSnapshot) {
      lastSnapshot = key;
      onChange(snapshot);
    }
  };

  const update = () => {
    if (loaded && !timeline) {
      try {
        timeline = scoreTimeline(at, loaded.score, loaded.track);
      } catch (e) {
        console.error(e);
        error = "이 악보의 재생 시간을 계산할 수 없습니다.";
      }
    }
    emit();
    if (!session && timeline && startBar) markBar(startBar);
    if (session) {
      markBar(session.bar);
      moveCursor();
    }
  };

  // ---- bar marker, scrolling and the floating video ------------------------------------------
  const videoFloor = () => window.innerHeight - panel.offsetHeight - 12;
  const placeVideo = () => {
    if (!video) return;
    const top = floatTop({
      row: marker?.getBoundingClientRect() ?? null,
      panelHeight: panel.offsetHeight,
      viewportHeight: window.innerHeight,
      controlsBottom: controls.getBoundingClientRect().bottom,
    });
    panel.style.top = `${top}px`;
  };

  const markBar = (index: number, manual = false) => {
    const next = drawn?.kind === "chords" ? drawn.cells[index] : drawn?.rows.get(index)?.svg;
    if (marker !== next) {
      marker?.setAttribute("data-playing", "false");
      marker = next ?? null;
      marker?.setAttribute("data-playing", "true");
    }
    placeVideo();
    if (!marker || (!manual && (!session || !(session.output || video?.state === PLAYING)))) return;
    const row = drawn?.kind === "chords" ? drawn.cells[index - (index % columns)] : marker;
    if (!manual && session?.followed === row) return;
    if (!manual && session) session.followed = row;
    const { top, bottom } = row.getBoundingClientRect();
    const inset = controls.getBoundingClientRect().bottom;
    // With the video open, scroll before the bar reaches the floating video's bottom spot.
    if (top < inset || bottom > (video ? videoFloor() : window.innerHeight))
      window.scrollBy({
        top: top - inset - 6,
        behavior: manual || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
  };

  const moveCursor = () => {
    const s = session;
    if (!s || drawn?.kind !== "score" || !timeline || s.now == null) return;
    const row = drawn.rows.get(s.bar);
    const bar = timeline.bars[s.cursor];
    if (!row || !bar || bar.index !== s.bar) return;
    if (s.row !== row || s.current !== bar) {
      const lookup = row.renderer.boundsLookup;
      const bounds = lookup?.findMasterBarByIndex(s.bar)?.lineAlignedBounds;
      if (!lookup || !bounds) return;
      s.row = row;
      s.current = bar;
      s.points = [{ time: bar.start, x: bounds.x }];
      for (const { beat, time } of bar.beats) {
        const x = lookup.findBeat(beat)?.onNotesX;
        if (x != null && Number.isFinite(x)) s.points.push({ time, x });
      }
      s.points.push({ time: bar.end, x: bounds.x + bounds.w });
      s.line ??= document.createElementNS("http://www.w3.org/2000/svg", "line");
      s.line.setAttribute("class", "playback-cursor");
      s.line.setAttribute("y1", String(bounds.y - row.y));
      s.line.setAttribute("y2", String(bounds.y + bounds.h - row.y));
      if (s.line.parentNode !== row.svg) row.svg.append(s.line);
    }
    const points = s.points ?? [];
    const i = points.findLastIndex((p) => p.time <= (s.now ?? 0));
    const from = points[Math.max(0, i)];
    const to = points[i + 1];
    const x = to && i >= 0 ? from.x + ((to.x - from.x) * ((s.now ?? 0) - from.time)) / (to.time - from.time) : from.x;
    s.line?.setAttribute("x1", String(x - row.x));
    s.line?.setAttribute("x2", String(x - row.x));
  };

  // ---- synthesized playback ------------------------------------------------------------------
  const soundNote = (s: Session, note: Timeline["notes"][number]) => {
    if (!audio || !s.output || s.origin == null || !s.rate) return;
    const start = Math.max(audio.currentTime, s.origin + note.start / s.rate);
    const end = s.origin + note.end / s.rate;
    if (end <= start) return;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "triangle";
    osc.frequency.value = 440 * 2 ** ((note.key - 69) / 12);
    const peak = (0.32 * note.velocity) / 127;
    const attack = Math.min(0.006, (end - start) / 3);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(peak * 0.45, end - Math.min(0.035, (end - start) / 3));
    gain.gain.linearRampToValueAtTime(0, end);
    osc.connect(gain).connect(s.output);
    s.voices.add(osc);
    osc.onended = () => s.voices.delete(osc);
    osc.start(start);
    osc.stop(end);
  };

  const silence = (s: Session) => {
    clearTimeout(s.timer);
    s.output?.disconnect();
    s.output = null;
    for (const osc of s.voices) osc.stop();
    s.voices.clear();
  };

  const clearSession = () => {
    if (session) silence(session);
    session?.line?.remove();
    session = null;
    marker?.setAttribute("data-playing", "false");
    marker = null;
    update();
  };

  const stopScore = () => {
    if (video) pauseVideo();
    clearSession();
  };

  const syncPosition = (s: Session, now: number) => {
    if (!timeline) return;
    s.now = now;
    const bars = timeline.bars;
    if (now < bars[s.cursor].start || (bars[s.cursor + 1] && bars[s.cursor + 1].start <= now)) {
      let low = 0;
      let high = bars.length;
      while (low + 1 < high) {
        const mid = Math.floor((low + high) / 2);
        if (bars[mid].start <= now) low = mid;
        else high = mid;
      }
      s.cursor = low;
    }
    const current = bars[s.cursor];
    if (s.bar !== current.index || s.rest == null) {
      s.rest = current.rest;
      s.bar = current.index;
      update();
    } else {
      emit(now);
      moveCursor();
    }
  };

  const schedule = () => {
    const s = session;
    if (!s || !audio || !timeline || s.origin == null || !s.rate) return;
    const now = (audio.currentTime - s.origin) * s.rate;
    if (now >= timeline.end) return stopScore();
    while (s.next != null && s.next < timeline.notes.length && timeline.notes[s.next].start <= now + 0.15 * s.rate) {
      const note = timeline.notes[s.next++];
      if (note.end > now) soundNote(s, note);
    }
    syncPosition(s, now);
    s.timer = setTimeout(schedule, 30);
  };

  const togglePlay = async () => {
    if (video) return toggleVideoPlayback();
    if (!timeline) return;
    if (session?.output && audio && session.origin != null && session.rate) {
      session.offset = Math.max(session.offset ?? 0, (audio.currentTime - session.origin) * session.rate);
      if (session.offset >= timeline.end) return stopScore();
      silence(session);
      session.rate = null;
      syncPosition(session, session.offset);
      update();
      return;
    }
    const s = (session ??= { bar: startBar, cursor: 0, voices: new Set() });
    s.rate = speed / 100;
    s.pending = true;
    notice = "";
    update();
    try {
      audio ??= new AudioContext();
      await audio.resume();
      if (session !== s || !timeline) return;
      if (s.offset == null) {
        const first = timeline.bars.findIndex((b) => b.index === startBar);
        const start = timeline.bars[first]?.start;
        if (start == null || !timeline.notes.length) {
          stopScore();
          notice = "선택한 마디부터 재생할 음이 없습니다.";
          emit();
          return;
        }
        s.offset = s.now = start;
        s.cursor = first;
      }
      const offset = s.offset;
      s.next = timeline.notes.findIndex((n) => n.end > offset);
      if (s.next < 0) s.next = timeline.notes.length;
      s.output = audio.createGain();
      s.output.connect(audio.destination);
      s.origin = audio.currentTime - s.offset / s.rate;
      s.pending = false;
      update();
      schedule();
    } catch (e) {
      if (session !== s) return;
      console.error(e);
      stopScore();
      notice = "악보를 재생할 수 없습니다. 오디오 설정과 악보를 확인하세요.";
      emit();
    }
  };

  // ---- bar navigation -------------------------------------------------------------------------
  const chooseBar = (index: number) => {
    if (!loaded || !Number.isInteger(index) || index < 0 || index >= total()) return;
    startBar = index;
    notice = "";
    stopScore();
    markBar(index, true);
  };
  const shiftSystem = (delta: number) => {
    const current = session?.bar ?? startBar;
    chooseBar(current - (current % columns) + delta * columns);
  };

  // ---- official video ---------------------------------------------------------------------------
  const resetMapping = () => {
    if (!video) return;
    video.offset = 0;
    video.calibrated = false;
  };

  const closeVideo = (message = "") => {
    const old = video;
    video = null;
    if (old) {
      clearTimeout(old.timeout);
      clearTimeout(old.poll);
      old.player?.destroy();
      playerHost.replaceChildren();
      stopScore();
    }
    videoNotice = message;
    emit();
  };

  const followVideo = () => {
    if (!video?.player || !timeline?.bars.length) return;
    const seconds = video.player.getCurrentTime();
    if (!Number.isFinite(seconds)) return;
    video.lastTime = seconds;
    const s = (session ??= { bar: startBar, cursor: 0, voices: new Set() });
    const now = toScore(timeline.bars, syncTimes(), seconds - video.offset);
    syncPosition(s, Math.max(0, Math.min(timeline.end, now)));
  };

  // Read only. Native seeks (including scrubbing while paused) never echo seekTo.
  const pollVideo = (v: Video) => {
    if (video !== v || !v.player) return;
    if (v.state === PLAYING || (v.state === PAUSED && v.player.getCurrentTime() !== v.lastTime)) followVideo();
    v.poll = setTimeout(() => pollVideo(v), v.state === PLAYING ? 40 : 250);
  };

  const refreshRate = () => {
    if (!video?.player) return;
    video.rate = video.player.getPlaybackRate() || 1;
    video.rates = [...new Set([...video.player.getAvailablePlaybackRates(), video.rate])];
    update();
  };

  const videoState = (state: number) => {
    const v = video;
    if (!v) return;
    clearTimeout(v.poll);
    v.state = state;
    if (state === PLAYING || state === ENDED || state === PAUSED) v.starting = false;
    if (state === PLAYING) {
      v.message = "";
      refreshRate();
      v.stopped = false;
    }
    if (state === ENDED) {
      v.stopped = true;
      return clearSession();
    }
    if (timeline && !v.stopped && (state === PLAYING || state === PAUSED)) pollVideo(v);
    update();
  };

  const pauseVideo = () => {
    if (!video) return;
    clearTimeout(video.poll);
    video.stopped = true;
    if (video.ready && (video.state === PLAYING || video.state === BUFFERING || video.starting))
      video.player?.pauseVideo();
    video.starting = false;
    video.state = PAUSED;
  };

  const toggleVideoPlayback = () => {
    const v = video;
    if (!v?.player || !timeline) return;
    if (v.state === PLAYING || v.state === BUFFERING) return v.player.pauseVideo();
    if (!session) {
      const bar = timeline.bars.find((b) => b.index === startBar);
      if (!bar) return;
      v.player.seekTo(Math.max(0, toVideo(timeline.bars, syncTimes(), bar.start) + v.offset), true);
    }
    v.stopped = false;
    v.starting = true;
    v.player.playVideo();
    update();
  };

  const openVideo = async () => {
    if (!loaded?.video) return;
    stopScore();
    const v: Video = (video = {
      ready: false,
      rate: 1,
      rates: [],
      state: -1,
      offset: 0,
      calibrated: false,
      message: "",
    });
    videoNotice = "";
    update();
    requestAnimationFrame(placeVideo);
    // Events from a player that was closed meanwhile are ignored.
    const live =
      <A extends unknown[]>(fn: (...args: A) => void) =>
      (...args: A) => {
        if (video === v) fn(...args);
      };
    const fail = (code?: number) => closeVideo(videoFailureText(code) + (code ? ` (${code})` : ""));
    try {
      const api = await loadYouTubeApi();
      if (video !== v) return;
      const frame = document.createElement("iframe");
      frame.title = `${loaded.label} YouTube`;
      frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      frame.src = `https://www.youtube.com/embed/${loaded.video}?enablejsapi=1&playsinline=1&origin=${encodeURIComponent(
        location.origin
      )}`;
      playerHost.append(frame);
      v.timeout = setTimeout(
        live(() => fail()),
        15000
      );
      v.player = new api.Player(frame, {
        events: {
          onReady: live(({ target }: { target: YouTubePlayer }) => {
            clearTimeout(v.timeout);
            v.player = target;
            v.ready = true;
            refreshRate();
            videoState(target.getPlayerState());
          }),
          onStateChange: live(({ data }: { data: number }) => {
            if (v.ready) videoState(data);
          }),
          onPlaybackRateChange: live(() => {
            if (v.ready) refreshRate();
          }),
          onError: live(({ data }: { data: number }) => fail(data)),
          onAutoplayBlocked: live(() => {
            v.message = "자동 재생이 차단되었습니다. 영상의 재생 버튼을 누르세요.";
            videoState(PAUSED);
          }),
        },
      });
    } catch {
      if (video === v) fail();
    }
  };

  const setOffset = (seconds: number) => {
    if (!video) return;
    if (Number.isFinite(seconds)) {
      video.offset = Math.round(seconds * 1000) / 1000;
      video.calibrated = true;
      if (!video.stopped && (video.state === PAUSED || video.state === PLAYING)) followVideo();
    }
    update();
  };

  // ---- loading and drawing ----------------------------------------------------------------------
  const load = (next: Loaded) => {
    // A new file or track keeps the open video but needs a new start offset.
    if (video) resetMapping();
    stopScore();
    loaded = next;
    timeline = null;
    startBar = 0;
    error = "";
    notice = "";
    update();
  };

  const draw = (nextMode: Mode, nextColumns: number) => {
    if (!loaded) return;
    mode = nextMode;
    columns = nextColumns;
    marker = null;
    try {
      drawn =
        mode === "Chords"
          ? drawChords(paper, loaded.score, loaded.track, loaded.chords, columns, chooseBar)
          : drawScore(at, paper, loaded.score, loaded.track, mode, columns, loaded.minBarWidth, chooseBar);
    } catch (e) {
      drawn = null;
      paper.replaceChildren();
      if (!(e instanceof DrawError)) console.error(e);
      drawError = e instanceof DrawError ? e.message : "악보를 표시하지 못했습니다. 다른 악보 보기를 선택하세요.";
      update();
      return;
    }
    drawError = "";
    if (session) session.row = undefined;
    update();
  };

  const onScroll = () => placeVideo();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  // The player grows once its iframe arrives; place it again then.
  const resize = new ResizeObserver(placeVideo);
  resize.observe(panel);

  return {
    load,
    draw,
    chooseBar,
    shiftSystem,
    togglePlay,
    stop: stopScore,
    setSpeed: (value: number) => {
      speed = value;
      update();
    },
    toggleVideo: () => (video ? closeVideo() : openVideo()),
    setVideoRate: (rate: number) => {
      video?.player?.setPlaybackRate(rate);
      // The request can be rejected. Show only the rate reported by the player.
      refreshRate();
    },
    setOffset,
    nudge: (delta: number) => setOffset((video?.offset ?? 0) + delta),
    tap: () => {
      if (!video?.player || !timeline?.notes.length) return;
      setOffset(video.player.getCurrentTime() - toVideo(timeline.bars, syncTimes(), timeline.notes[0].start));
    },
    destroy: () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      resize.disconnect();
      closeVideo();
      void audio?.close();
    },
  };
};

export type Engine = ReturnType<typeof createEngine>;
