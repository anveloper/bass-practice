// Score time ↔ video time through each bar's measured start in the recording (Practice.sync).
// Between those points time is stretched linearly, so the score follows the band's own tempo.

type Bar = { start: number; end: number };

export const toVideo = (bars: Bar[], sync: number[] | null, t: number) => {
  if (!sync) return t;
  const i = Math.max(
    0,
    bars.findLastIndex((b) => b.start <= t)
  );
  const bar = bars[i];
  return sync[i] + ((t - bar.start) / (bar.end - bar.start)) * (sync[i + 1] - sync[i]);
};

export const toScore = (bars: Bar[], sync: number[] | null, seconds: number) => {
  if (!sync) return seconds;
  const i = Math.max(
    0,
    Math.min(
      bars.length - 1,
      sync.findLastIndex((s) => s <= seconds)
    )
  );
  const bar = bars[i];
  return bar.start + ((seconds - sync[i]) / (sync[i + 1] - sync[i])) * (bar.end - bar.start);
};

export const FLOAT_GAP = 12;

/**
 * Where the floating video goes: the bottom spot, unless it would cover the playing bar
 * and the top spot (just under the controls) would not.
 */
export const floatTop = ({
  row,
  panelHeight,
  viewportHeight,
  controlsBottom,
}: {
  row: { top: number; bottom: number } | null;
  panelHeight: number;
  viewportHeight: number;
  controlsBottom: number;
}) => {
  const low = viewportHeight - panelHeight - FLOAT_GAP;
  const high = controlsBottom + FLOAT_GAP;
  const covers = (top: number) => !!row && row.bottom > top && row.top < top + panelHeight;
  return covers(low) && !covers(high) ? high : low;
};
