import { readFileSync } from "node:fs";
import * as alphaTab from "@coderline/alphatab";
import { describe, expect, it } from "vitest";
import { findPractice, hrefOf, practices } from "@/lib/library";
import { parse, preferredTrack, scoreTimeline } from "@/lib/score";
import { generateStaticParams } from "@/app/[slug]/page";

const read = (src: string) => readFileSync(`public${src}`, "utf8");

describe("practices", () => {
  it("gives every practice its own page, the first one at the root", () => {
    expect(hrefOf(practices[0])).toBe("/");
    expect(generateStaticParams()).toEqual(practices.slice(1).map(({ slug }) => ({ slug })));
    expect(new Set(practices.map((p) => p.slug)).size).toBe(practices.length);
    expect(findPractice("dean-town")?.label).toBe("Dean Town");
    expect(findPractice("nothing")).toBeUndefined();
  });

  it("loads the chromatic exercise: 24 bars at the default tempo", () => {
    const score = parse(alphaTab, practices[0].alphaTex ?? "");
    const timeline = scoreTimeline(alphaTab, score, 0);
    expect(score.masterBars.length).toBe(24);
    expect(timeline.bars).toHaveLength(24);
    expect(timeline.notes).toHaveLength(96);
    expect(timeline.end).toBeCloseTo(24 * 4 * (60 / score.tempo));
  });

  it.each([
    ["maria-tambien", 83, 105],
    ["dean-town", 97, 110],
    ["hysteria", 87, 93],
    ["cant-stop", 102, 92],
    ["around-the-world", 95, 96],
  ])("%s: arrangement bars and tempo match its measured bar times", (slug, bars, tempo) => {
    const practice = findPractice(slug);
    const score = parse(alphaTab, read(practice?.src ?? ""));
    expect(score.masterBars.length).toBe(bars);
    expect(score.tempo).toBe(tempo);
    expect(preferredTrack(score)).toBe(0);
    // One start per bar plus the end, rising, inside the video.
    const sync = practice?.sync ?? [];
    expect(sync).toHaveLength(bars + 1);
    expect(sync.every((t, i) => i === 0 || t > sync[i - 1])).toBe(true);
    const timeline = scoreTimeline(alphaTab, score, 0);
    expect(timeline.bars.at(-1)?.end).toBeCloseTo((bars * 240) / tempo);
  });

  it.each(["dean-town", "hysteria"])("%s: writes repeated 16ths out in full", (slug) => {
    const score = parse(alphaTab, read(findPractice(slug)?.src ?? ""));
    expect(score.tracks[0].staves[0].bars[1].voices[0].beats).toHaveLength(16);
  });

  it("reads the sample's title and chords from JSON", () => {
    const data = JSON.parse(read("/scores/its-a-vibe.json"));
    const score = parse(alphaTab, data.alphaTex);
    expect(score.masterBars.length).toBe(108);
    expect(data.title).toBe("It's a Vibe");
  });
});
