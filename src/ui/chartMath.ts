/** Clean axis steps (1, 2, 2.5 or 5 times a power of ten) that cover [low, high]. */
export function niceTicks(low: number, high: number, count = 4): number[] {
  if (!(high > low)) return [low];
  const rough = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough * 0.999) ?? 10 * power;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, i) =>
    Number(((first + i) * step).toPrecision(12)),
  );
}

/** Moves labels apart so each has `gap` pixels, keeping their order and staying inside [min, max]. */
export function spreadLabels(
  wanted: readonly number[],
  gap: number,
  min: number,
  max: number,
): number[] {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  let floor = min;
  for (const label of order) {
    label.y = Math.max(label.y, floor);
    floor = label.y + gap;
  }
  let ceiling = max;
  for (const label of order.reverse()) {
    label.y = Math.min(label.y, ceiling);
    ceiling = label.y - gap;
  }
  const placed = Array.from({ length: wanted.length }, () => 0);
  for (const label of order) placed[label.i] = label.y;
  return placed;
}

/** Index of the entry in a sorted list closest to `x`. */
export function nearestIndex(sorted: readonly number[], x: number): number {
  let best = 0;
  for (let i = 1; i < sorted.length; i++) {
    if (Math.abs(sorted[i] - x) < Math.abs(sorted[best] - x)) best = i;
  }
  return best;
}

/** About the width of a letter on an axis, px. */
const LETTER = 7;
const BEFORE = { start: 0, middle: 0.5, end: 1 } as const;

export interface AxisLabel {
  at: number;
  text: string;
  anchor: keyof typeof BEFORE;
}

/**
 * The labels under a chart that have room. Long ones, such as dates with their year, would run into each other or out of
 * the picture.
 */
export function placeLabels(labels: readonly AxisLabel[], width: number): AxisLabel[] {
  let taken = 0;
  return labels.filter(({ at, text, anchor }) => {
    const wide = text.length * LETTER;
    const from = at - wide * BEFORE[anchor];
    if (from < taken || from + wide > width) return false;
    taken = from + wide + LETTER;
    return true;
  });
}
