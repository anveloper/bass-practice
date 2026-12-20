import { describe, expect, it } from "vitest";
import { FLOAT_GAP, floatTop, toScore, toVideo } from "@/lib/video-sync";

// Two 2-second bars in the score; in the recording they last 3 s and 1 s, starting at 10 s.
const bars = [
  { start: 0, end: 2 },
  { start: 2, end: 4 },
];
const sync = [10, 13, 14];

describe("bar-time mapping", () => {
  it("stretches each bar to its measured length in the video", () => {
    expect(toVideo(bars, sync, 1)).toBeCloseTo(11.5);
    expect(toVideo(bars, sync, 3)).toBeCloseTo(13.5);
    expect(toScore(bars, sync, 11.5)).toBeCloseTo(1);
    expect(toScore(bars, sync, 13.5)).toBeCloseTo(3);
  });

  it("is the identity without bar times (lesson files)", () => {
    expect(toVideo(bars, null, 3)).toBe(3);
    expect(toScore(bars, null, 3)).toBe(3);
  });

  it("round-trips through every bar", () => {
    for (const t of [0, 0.7, 2, 3.9]) expect(toScore(bars, sync, toVideo(bars, sync, t))).toBeCloseTo(t);
  });
});

describe("floating video placement", () => {
  const base = { panelHeight: 200, viewportHeight: 800, controlsBottom: 50 };
  const low = 800 - 200 - FLOAT_GAP;
  const high = 50 + FLOAT_GAP;

  it("stays at the bottom while the playing bar is clear of it", () => {
    expect(floatTop({ ...base, row: { top: 100, bottom: 250 } })).toBe(low);
    expect(floatTop({ ...base, row: null })).toBe(low);
  });

  it("moves to the top when it would cover the playing bar", () => {
    expect(floatTop({ ...base, row: { top: 560, bottom: 700 } })).toBe(high);
  });

  it("stays at the bottom when the top would cover the bar too", () => {
    expect(floatTop({ ...base, row: { top: 60, bottom: 700 } })).toBe(low);
  });
});
