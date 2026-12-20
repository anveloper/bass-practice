import type * as AlphaTabModule from "@coderline/alphatab";
import { chordNames, type AlphaTab, type Score } from "@/lib/score";

export type Mode = "Tab" | "Score" | "ScoreTab" | "Chords";
export type Row = { svg: SVGSVGElement; x: number; y: number; renderer: AlphaTabModule.rendering.ScoreRenderer };
/** The chord grid's cells, or the score rows by bar. */
export type Drawn = { kind: "chords"; cells: HTMLElement[] } | { kind: "score"; rows: Map<number, Row> };

const SAFE_TAGS = new Set([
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
]);

export class DrawError extends Error {}

export const drawChords = (
  container: HTMLElement,
  score: Score,
  track: number,
  extra: string[][] | undefined,
  columns: number,
  onChoose: (bar: number) => void
): Drawn => {
  const bars = Array.from({ length: score.masterBars.length }, (_, i) => {
    const names = chordNames(score.tracks[track], i);
    return names.length ? names : track === 0 ? (extra?.[i] ?? []) : [];
  });
  if (!bars.some((bar) => bar.length))
    throw new DrawError("이 트랙에 코드 정보가 없습니다. TAB 또는 오선을 선택하세요.");
  const grid = document.createElement("div");
  grid.className = "chords";
  grid.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  const cells = bars.map((names, i) => {
    const cell = document.createElement("div");
    const number = document.createElement("small");
    number.textContent = String(i + 1);
    cell.append(number, names.length ? names.join("  ") : "—");
    cell.onclick = () => onChoose(i);
    return cell;
  });
  grid.append(...cells);
  container.replaceChildren(grid);
  return { kind: "chords", cells };
};

export const drawScore = (
  at: AlphaTab,
  container: HTMLElement,
  score: Score,
  track: number,
  mode: Exclude<Mode, "Chords">,
  columns: number,
  minBarWidth: number,
  onChoose: (bar: number) => void
): Drawn => {
  const staves = score.tracks[track].staves;
  if (mode === "Tab" && !staves.some((s) => s.showTablature && s.tuning.length))
    throw new DrawError("이 트랙에 현 정보가 없어 TAB을 표시할 수 없습니다. 오선을 선택하세요.");
  const count = score.masterBars.length;
  const settings = new at.Settings();
  Object.assign(settings.core, { engine: "svg", enableLazyLoading: false, useWorkers: false });
  Object.assign(settings.display, {
    barsPerRow: columns,
    barCountPerPartial: columns,
    startBar: 1,
    barCount: count,
    staveProfile: at.StaveProfile[mode],
    padding: [9, 8],
    lastSystemFillThreshold: 0,
  });
  for (let i = 0; i <= at.NotationElement.ChordDiagrams; i++) settings.notation.elements.set(i, false);
  settings.notation.elements.set(at.NotationElement.EffectTempo, false);
  if (columns === 2) settings.display.resources.tablatureFont.size = 16;
  const renderer = new at.rendering.ScoreRenderer(settings);
  renderer.width = Math.max(container.clientWidth, columns * minBarWidth);
  const fragment = document.createDocumentFragment();
  const rows = new Map<number, Row>();
  let failed = false;
  renderer.error.on(() => (failed = true));
  renderer.partialRenderFinished.on((part) => {
    const svg = new DOMParser().parseFromString(String(part.renderResult), "image/svg+xml").documentElement;
    if (!(svg instanceof SVGSVGElement)) throw Error("SVG");
    // The markup comes from alphaTab; keep drawing elements only and drop handlers and links.
    for (const el of [...svg.querySelectorAll("*")]) {
      if (!SAFE_TAGS.has(el.localName)) el.remove();
      for (const attr of [...el.attributes])
        if (/^on|href/i.test(attr.name) || /url\s*\(/i.test(attr.value)) el.removeAttribute(attr.name);
    }
    svg.setAttribute("viewBox", `0 0 ${part.width} ${part.height}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${part.firstMasterBarIndex + 1}–${part.lastMasterBarIndex + 1}마디`);
    const row = { svg, x: part.x, y: part.y, renderer };
    for (let i = part.firstMasterBarIndex; i <= part.lastMasterBarIndex; i++) rows.set(i, row);
    svg.onclick = (event) => {
      const rect = svg.getBoundingClientRect();
      const x = part.x + ((event.clientX - rect.left) * part.width) / rect.width;
      for (let i = part.firstMasterBarIndex; i <= part.lastMasterBarIndex; i++) {
        const bounds = renderer.boundsLookup?.findMasterBarByIndex(i)?.lineAlignedBounds;
        if (bounds && x >= bounds.x && x <= bounds.x + bounds.w) return onChoose(i);
      }
    };
    fragment.append(svg);
  });
  renderer.renderScore(score, [track]);
  if (
    failed ||
    renderer.boundsLookup?.staffSystems.length !== Math.ceil(count / columns) ||
    !fragment.childElementCount
  )
    throw new DrawError("악보를 표시하지 못했습니다. 다른 악보 보기를 선택하세요.");
  container.replaceChildren(fragment);
  return { kind: "score", rows };
};
