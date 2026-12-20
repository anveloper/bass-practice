"use client";

import { useEffect, useRef, useState } from "react";

const clamp = (bpm: number) => Math.min(240, Math.max(30, Math.round(bpm) || 80));

export const Metronome = () => {
  const [bpm, setBpm] = useState(80);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const pulse = useRef<HTMLSpanElement>(null);
  const bpmRef = useRef(bpm);
  const audio = useRef<AudioContext | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setRunning(false);
  };
  useEffect(() => {
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, []);

  const start = async () => {
    if (running) return stop();
    try {
      const context = (audio.current ??= new AudioContext());
      await context.resume();
      let deadline = performance.now();
      const tick = () => {
        const osc = context.createOscillator();
        const gain = context.createGain();
        const now = context.currentTime;
        osc.frequency.value = 1100;
        gain.gain.setValueAtTime(0.28, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
        osc.connect(gain).connect(context.destination);
        osc.start(now);
        osc.stop(now + 0.06);
        pulse.current?.animate([{ background: "#1555df" }, { background: "#ccd4df" }], 150);
        deadline = Math.max(deadline, performance.now() - 30) + 60000 / clamp(bpmRef.current);
        timer.current = setTimeout(tick, deadline - performance.now());
      };
      tick();
      setRunning(true);
      setError("");
    } catch {
      stop();
      setError("메트로놈을 시작할 수 없습니다. 브라우저의 오디오 설정을 확인하세요.");
    }
  };

  const button = "w-[38px] bg-[#304460] p-0 text-xl text-white hover:enabled:bg-[#45638c] hover:enabled:text-white";
  return (
    <details className="flex-none whitespace-nowrap">
      <summary className="cursor-pointer py-1.5">메트로놈</summary>
      <div
        role="group"
        aria-label="메트로놈"
        className="absolute top-full right-0 z-30 flex max-w-full flex-wrap items-center justify-center gap-1.5 bg-[#152843] p-2 text-sm"
      >
        <span ref={pulse} aria-hidden="true" className="size-[9px] rounded-full bg-[#ccd4df]" />
        독립 메트로놈
        <button aria-label="1 BPM 낮추기" onClick={() => setBpm((b) => clamp(b - 1))} className={`ml-2 ${button}`}>
          −
        </button>
        <label>
          <input
            type="number"
            inputMode="numeric"
            min={30}
            max={240}
            value={bpm}
            onChange={(e) => setBpm(Number(e.target.value))}
            onBlur={() => setBpm(clamp(bpm))}
            className="w-[43px] [appearance:textfield] text-center text-[19px] font-bold [&::-webkit-inner-spin-button]:appearance-none"
          />{" "}
          BPM
        </label>
        <button aria-label="1 BPM 높이기" onClick={() => setBpm((b) => clamp(b + 1))} className={button}>
          +
        </button>
        <button
          aria-pressed={running}
          onClick={() => void start()}
          className="ml-1 w-20 bg-[#2262db] text-sm text-white aria-pressed:bg-[#b83c39] hover:enabled:text-white"
        >
          {running ? "■ 정지" : "▶ 시작"}
        </button>
        {error && <p className="w-full text-[#ffb4ae]">{error}</p>}
      </div>
    </details>
  );
};
