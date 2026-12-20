"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { findPractice } from "@/lib/library";
import { createEngine, type Engine, type Snapshot } from "@/lib/practice-engine";
import type { Mode } from "@/lib/render-score";
import { parse, preferredTrack, type AlphaTab, type LoadedScore } from "@/lib/score";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const MODES: { mode: Mode; label: string }[] = [
  { mode: "Tab", label: "TAB" },
  { mode: "Score", label: "오선" },
  { mode: "ScoreTab", label: "오선 + TAB" },
  { mode: "Chords", label: "코드" },
];
const SPEEDS = [50, 65, 75, 85, 100, 110, 125];

// Parsed scores stay for the tab's lifetime, so moving between practices does not reload them.
const scores = new Map<string, LoadedScore>();
// A personal lesson file replaces a song's score until the tab is reloaded; it is never uploaded.
const lessons = new Map<string, { data: LoadedScore; name: string }>();

const loadPractice = async (at: AlphaTab, slug: string): Promise<LoadedScore> => {
  const cached = scores.get(slug);
  if (cached) return cached;
  const practice = findPractice(slug);
  if (!practice) throw Error(slug);
  let loaded: LoadedScore;
  if (practice.src) {
    const response = await fetch(BASE + practice.src);
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    if (practice.src.endsWith(".json")) {
      const data: { alphaTex: string; title?: string; artist?: string; chords?: string[][] } = await response.json();
      loaded = { score: parse(at, data.alphaTex), title: data.title, artist: data.artist, chords: data.chords };
    } else loaded = { score: parse(at, await response.text()) };
  } else loaded = { score: parse(at, practice.alphaTex ?? "") };
  scores.set(slug, loaded);
  return loaded;
};

export const PracticeRoom = ({ slug }: { slug: string }) => {
  const practice = findPractice(slug);
  const paper = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const playerHost = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const loadedRef = useRef<{ data: LoadedScore; track: number } | null>(null);
  const [at, setAt] = useState<AlphaTab | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [data, setData] = useState<LoadedScore | null>(null);
  const [lesson, setLesson] = useState(() => lessons.get(slug)?.name ?? "");
  const [track, setTrack] = useState(0);
  const [mode, setMode] = useState<Mode>("ScoreTab");
  const [width, setWidth] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [speed, setSpeed] = useState(100);
  const [jump, setJump] = useState("");
  const isSong = !!practice?.video;
  const columns = width && width < 800 ? 2 : 4;

  // alphaTab touches the DOM, so it loads in the browser only.
  useEffect(() => {
    let live = true;
    import("@coderline/alphatab").then((module) => live && setAt(() => module));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!at || !paper.current || !controls.current || !panel.current || !playerHost.current) return;
    const created = createEngine({
      at,
      paper: paper.current,
      controls: controls.current,
      panel: panel.current,
      playerHost: playerHost.current,
      onChange: setSnap,
    });
    setEngine(created);
    window.scrollTo(0, 0);
    return () => created.destroy();
  }, [at]);

  useEffect(() => {
    if (!at) return;
    let live = true;
    const fromLesson = lessons.get(slug)?.data;
    (fromLesson ? Promise.resolve(fromLesson) : loadPractice(at, slug)).then(
      (loaded) => {
        if (!live) return;
        setData(loaded);
        setTrack(preferredTrack(loaded.score));
      },
      (error: unknown) => {
        console.error(error);
        if (live) setLoadError("악보를 읽지 못했습니다. 파일 형식과 내용을 확인하세요.");
      }
    );
    return () => {
      live = false;
    };
  }, [at, slug]);

  useEffect(() => {
    const element = paper.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!engine || !data || !width) return;
    if (loadedRef.current?.data !== data || loadedRef.current.track !== track) {
      loadedRef.current = { data, track };
      engine.load({
        score: data.score,
        track,
        chords: data.chords,
        sync: lesson ? null : (practice?.sync ?? null),
        video: practice?.video,
        label: practice?.label ?? slug,
        minBarWidth: slug === "chromatic" ? 165 : 290,
      });
    }
    engine.draw(mode, columns);
  }, [engine, data, track, mode, columns, width, lesson, practice, slug]);

  useEffect(() => {
    engine?.setSpeed(speed);
  }, [engine, speed]);

  const openLesson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !at) return;
    try {
      const raw = /\.(alphatex|atex|txt)$/i.test(file.name)
        ? await file.text()
        : new Uint8Array(await file.arrayBuffer());
      const loaded = { score: parse(at, raw) };
      lessons.set(slug, { data: loaded, name: file.name });
      setLesson(file.name);
      setLoadError("");
      setData(loaded);
      setTrack(preferredTrack(loaded.score));
    } catch (error) {
      console.error(error);
      setLoadError("악보를 읽지 못했습니다. 파일 형식과 내용을 확인하세요.");
    }
  };

  const submitJump = (event: FormEvent) => {
    event.preventDefault();
    engine?.chooseBar(Number(jump) - 1);
    setJump("");
  };

  const title = data?.title ?? practice?.title ?? practice?.label ?? slug;
  const detail = practice?.hint || data?.artist || "";
  const ready = !!snap?.total;
  const tracks = data?.score.tracks ?? [];

  return (
    <section aria-label={title}>
      <div
        ref={controls}
        className="sticky top-0 z-10 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-[#d6deea] bg-white px-[clamp(6px,1vw,16px)] py-1"
      >
        <div
          role="group"
          aria-label="악보 표시"
          hidden={!data}
          className="flex items-center rounded-[9px] bg-[#edf1f7] p-[3px]"
        >
          {MODES.map((m) => (
            <button
              key={m.mode}
              aria-pressed={mode === m.mode}
              onClick={() => setMode(m.mode)}
              className="aria-pressed:bg-[#1957cb] aria-pressed:text-white"
            >
              {m.label}
            </button>
          ))}
        </div>
        {tracks.length > 1 && (
          <select aria-label="트랙 선택" value={track} onChange={(e) => setTrack(Number(e.target.value))}>
            {tracks.map((t, i) => (
              <option key={i} value={i}>
                {t.name || `트랙 ${i + 1}`}
              </option>
            ))}
          </select>
        )}
        {isSong ? (
          <span className="flex items-center gap-1.5">
            <span className="font-semibold whitespace-nowrap">{practice?.artist}</span>
            <button
              aria-expanded={!!snap?.videoOpen}
              onClick={() => engine?.toggleVideo()}
              disabled={!engine}
              className="bg-[#edf1f7] text-[#152843]"
            >
              {snap?.videoLabel ?? "영상"}
            </button>
          </span>
        ) : (
          <details className="relative">
            <summary className="cursor-pointer py-1.5">
              <h1 className="inline text-sm font-bold">{title}</h1>
            </summary>
            {detail && (
              <p className="absolute top-full left-0 z-10 w-max max-w-[60vw] rounded-md border border-[#d6deea] bg-white px-2 py-1.5 text-xs text-[#51637c]">
                {detail}
              </p>
            )}
          </details>
        )}
        {ready && snap && (
          <div role="group" aria-label="악보 재생" className="flex flex-wrap items-center gap-1.5">
            <form aria-label="마디 탐색" onSubmit={submitJump} className="flex items-center gap-1 tabular-nums">
              <button
                type="button"
                aria-label="첫 마디"
                disabled={snap.current === 0}
                onClick={() => engine?.chooseBar(0)}
              >
                처음
              </button>
              <button
                type="button"
                aria-label="이전 단 첫 마디"
                disabled={snap.prevDisabled}
                onClick={() => engine?.shiftSystem(-1)}
                className="text-xl leading-none"
              >
                ‹
              </button>
              <strong aria-label="현재 마디 / 전체 마디" className="min-w-[68px] text-center">
                {snap.current + 1} / {snap.total}
              </strong>
              <button
                type="button"
                aria-label="다음 단 첫 마디"
                disabled={snap.nextDisabled}
                onClick={() => engine?.shiftSystem(1)}
                className="text-xl leading-none"
              >
                ›
              </button>
              <input
                aria-label="이동할 마디 번호"
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={snap.total}
                placeholder="마디"
                value={jump}
                onChange={(e) => setJump(e.target.value)}
                className="w-16 border border-[#bccada] px-1.5"
              />
              <button type="submit">이동</button>
            </form>
            <button
              disabled={snap.playDisabled}
              onClick={() => void engine?.togglePlay()}
              className="min-w-[104px] bg-[#1957cb] text-white hover:enabled:bg-[#1245a6] hover:enabled:text-white"
            >
              {snap.playLabel}
            </button>
            <button disabled={snap.stopDisabled} onClick={() => engine?.stop()} className="bg-[#edf1f7]">
              ■ 정지
            </button>
            {!snap.videoOpen && (
              <label className="whitespace-nowrap">
                속도{" "}
                <select value={speed} disabled={snap.speedDisabled} onChange={(e) => setSpeed(Number(e.target.value))}>
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}%
                    </option>
                  ))}
                </select>
              </label>
            )}
            <span className="font-semibold tabular-nums">{snap.clock}</span>
            <span className="text-xs break-keep text-[#51637c]">{snap.status}</span>
          </div>
        )}
        {snap?.alignment && (
          <div role="group" aria-label="영상 싱크" className="flex flex-wrap items-center gap-1 text-xs">
            <label>
              싱크{" "}
              <input
                type="number"
                step={0.001}
                value={snap.offset}
                onChange={(e) => engine?.setOffset(e.target.valueAsNumber)}
                className="w-16 border border-[#bccada] px-1"
              />
              초
            </label>
            <button aria-label="0.1초 당기기" onClick={() => engine?.nudge(-0.1)} className="bg-[#edf1f7]">
              −0.1
            </button>
            <button aria-label="0.1초 늦추기" onClick={() => engine?.nudge(0.1)} className="bg-[#edf1f7]">
              +0.1
            </button>
            <button
              title="첫 베이스 음이 들릴 때 누르기"
              disabled={snap.tapDisabled}
              onClick={() => engine?.tap()}
              className="bg-[#edf1f7]"
            >
              첫 음
            </button>
            <span className="text-[#51637c]">{snap.calibration}</span>
          </div>
        )}
      </div>
      {snap?.message && (
        <p role="status" className="px-[clamp(6px,1vw,16px)] py-0.5 text-xs text-[#51637c]">
          {snap.message}
        </p>
      )}
      {(loadError || snap?.error) && (
        <p role="alert" className="px-5 py-2.5 text-[#ad231d]">
          {loadError || snap?.error}
        </p>
      )}
      {!data && !loadError && <p className="py-2.5 text-center text-[#455675]">악보 불러오는 중…</p>}
      <div ref={paper} aria-live="polite" className="paper" />
      <div
        ref={panel}
        hidden={!snap?.videoOpen}
        className="fixed top-[calc(100vh-230px)] right-3 z-20 w-[min(300px,calc(100vw-24px))] rounded-lg border border-[#d6deea] bg-white p-1.5 text-xs shadow-[0_4px_16px_rgb(0_0_0/0.18)] transition-[top] duration-300 motion-reduce:transition-none"
      >
        <div
          ref={playerHost}
          className="[&_iframe]:mb-1 [&_iframe]:block [&_iframe]:aspect-video [&_iframe]:w-full [&_iframe]:rounded [&_iframe]:border-0"
        />
        <label>
          영상 속도{" "}
          <select
            value={snap?.rate ?? 1}
            disabled={snap?.rateDisabled}
            onChange={(e) => engine?.setVideoRate(Number(e.target.value))}
          >
            {(snap?.rates ?? []).map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </label>
      </div>
      {isSong && (
        <details className="mx-[clamp(6px,1vw,16px)] mt-2 border-t border-[#d6deea] pt-1 text-[#51637c]">
          <summary className="w-fit cursor-pointer py-1.5">개인 레슨 파일 (선택)</summary>
          <input
            ref={picker}
            type="file"
            hidden
            accept=".alphatex,.atex,.txt,.musicxml,.xml,.mxl,.gp,.gp3,.gp4,.gp5,.gpx"
            onChange={openLesson}
          />
          <button onClick={() => picker.current?.click()} className="border border-[#cbd5e3] text-[#104ec4]">
            레슨 파일 연결
          </button>{" "}
          <strong>{lesson}</strong>
        </details>
      )}
    </section>
  );
};
