/** Lays pictures of different sizes out in rows, like words in a line: each takes the room it needs. */

export interface Box {
  width: number;
  height: number;
}

export interface PackedRow {
  /** Index of the first item and of the one after the last. */
  first: number;
  end: number;
  top: number;
  /** From the top of the row to the line that all pictures stand on. */
  ground: number;
  height: number;
  lefts: readonly number[];
  widths: readonly number[];
}

export interface PackSpec {
  /** Width to fill. */
  room: number;
  gap: number;
  /** Room for the text under a small picture. */
  least: number;
  /** Most items in one row. */
  most: number;
  /** Under the pictures: text, and the space to the next row. */
  below: number;
}

/** The space between items never grows past this many gaps, so that a short row stays together. */
const LOOSEST = 3;

export function packRows(sizes: readonly Box[], spec: PackSpec): readonly PackedRow[] {
  const { room, gap, least, most, below } = spec;
  if (room <= 0) return [];
  const rows: PackedRow[] = [];
  const cell = (i: number) => Math.min(room, Math.max(least, sizes[i].width));
  let top = 0;
  for (let first = 0; first < sizes.length;) {
    let end = first + 1;
    let used = cell(first);
    while (end < sizes.length && end - first < most && used + gap + cell(end) <= room + 0.5) {
      used += gap + cell(end);
      end++;
    }
    const between = end - first - 1;
    const last = end === sizes.length;
    const spare = between && !last ? Math.min((room - used) / between, gap * LOOSEST) : 0;
    const lefts: number[] = [];
    const widths: number[] = [];
    let left = 0;
    let ground = 0;
    for (let i = first; i < end; i++) {
      lefts.push(left);
      widths.push(cell(i));
      left += cell(i) + gap + Math.max(0, spare);
      ground = Math.max(ground, sizes[i].height);
    }
    rows.push({ first, end, top, ground, height: ground + below, lefts, widths });
    top += ground + below;
    first = end;
  }
  return rows;
}
