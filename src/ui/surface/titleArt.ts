import { paintMarks } from "./marks";
import type { MarkPlace } from "./marks";

/** Draws a floating title: what is above the water as it is, what is below bent and in the colour of the water. */
import { figureCells } from "../figure";
import type { FigureCell } from "../figure";

/** A digit of the floating line, or the words between two figures, and where it starts in px. */
export interface TitleCell extends FigureCell {
  x: number;
}

export interface TitleFace {
  /** The lines of the title. Only the last one floats. */
  lines: readonly string[];
  /** The last line in pieces, so that its digits can roll. */
  cells: readonly TitleCell[];
  fontPx: number;
  /** Height of its figures or capitals in px. The share of it under water is the sink. */
  capPx: number;
  widthPx: number;
  /** Line distance in px. */
  leadingPx: number;
  /** Where a question mark at the end starts. Its dot has to stay under its hook, or it reads as a full stop. */
  hookPx: number | null;
}

const FAMILY = '"Besley Variable", Rockwell, Georgia, serif';
const TRACKING = -0.03;
/** Blank space around the letters, for the shift of the part under water. */
export const BLEED = 32;
/** Water makes things look a little nearer and moves them aside, but never so far that a word comes apart. */
const MAGNIFY = 1.03;
const NEARER_PX = 9;
const SHIFT_PX = 6;
/** How much further a slope of the surface moves what is under it, and the most a wave can do, in px. */
const BEND_PX = 46;
const BENT_PX = 15;
/** What is left of all that under a question mark. */
const HOOKED = 0.22;
const LEADING = 1.02;

export const titleFont = (px: number) => `700 ${px}px ${FAMILY}`;

let ruler: CanvasRenderingContext2D | null = null;
function measure(text: string, px: number): TextMetrics | null {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return null;
  ruler.font = titleFont(px);
  ruler.letterSpacing = `${TRACKING * px}px`;
  return ruler.measureText(text);
}
const widthOf = (text: string, px: number) => measure(text, px)?.width ?? text.length * px * 0.6;

/** Breaks a text into at most `count` lines, as even as its words allow. */
export function wrapEvenly(
  text: string,
  count: number,
  width: (line: string) => number,
): readonly string[] {
  const words = text.split(" ").filter(Boolean);
  if (count < 2 || words.length < 2) return [text];
  const fill = (room: number) => {
    const lines: string[] = [];
    for (const word of words) {
      const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && width(longer) <= room) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  };
  // The narrowest column that takes no more lines than this.
  let low = Math.max(...words.map(width));
  let high = Math.max(low, width(text));
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2;
    if (fill(middle).length <= count) high = middle;
    else low = middle;
  }
  return fill(high + 0.01);
}

/** Without a figure in it a line stays in one piece, with the spacing the typeface gives it. */
function cellsOf(line: string, px: number): TitleCell[] {
  if (!/\d/.test(line)) return [{ key: "words", text: line, rolls: false, x: 0 }];
  let read = "";
  return figureCells(line).map((cell) => {
    read += cell.text;
    return { ...cell, x: widthOf(read, px) - widthOf(cell.text, px) };
  });
}

export const MOST_LINES = 4;
/** Several lines of the largest type would push everything else off the screen. */
const stackedMax = (room: number): number => (room < 560 ? 60 : 104);

/** The largest setting that fits: one line while that stays above `min`, then as many as it takes. */
export function setTitle(
  text: string,
  room: number,
  min: number,
  max: number,
  like: string,
  most = MOST_LINES,
): TitleFace {
  const fit = (lines: readonly string[]) =>
    Math.min(
      lines.length > 1 ? Math.min(max, stackedMax(room)) : max,
      (room / Math.max(1, ...[...lines, like].map((line) => widthOf(line, 100)))) * 98,
    );
  let lines: readonly string[] = [text];
  let px = fit(lines);
  for (let count = 2; px < min && count <= most; count++) {
    lines = wrapEvenly(text, count, (line) => widthOf(line, 100));
    px = fit(lines);
  }
  px = Math.max(24, Math.floor(px));
  const figure = /^\d/.test(text) ? "0" : "H";
  const last = lines[lines.length - 1];
  return {
    lines,
    cells: cellsOf(last, px),
    hookPx: last.endsWith("?") ? widthOf(last.slice(0, -1), px) : null,
    fontPx: px,
    capPx: measure(figure, px)?.actualBoundingBoxAscent ?? px * 0.7,
    widthPx: Math.ceil(Math.max(...lines.map((line) => widthOf(line, px))) + px * 0.06),
    leadingPx: Math.round(px * LEADING),
  };
}

export interface TitleMark {
  /** Height on the figures in percent, as the draught marks on the side of a ship. */
  at: number;
  label: string;
}
const MARK_ROOM = 88;

/** A piece of the floating line as it is seen at one moment. */
export interface ShownCell {
  text: string;
  x: number;
  /** Px below its place, and how much of it is left, while it rolls. */
  off: number;
  part: number;
}

/** The title printed twice, as it looks in the air and under water. */
export interface TitleSheet {
  dry: HTMLCanvasElement;
  wet: HTMLCanvasElement;
  width: number;
  height: number;
  /** Baseline of the last line, from the top of the sheet. */
  baseline: number;
}

export function titleSheet(face: TitleFace, marked: boolean, scale: number): TitleSheet {
  const width = face.widthPx + (marked ? MARK_ROOM : 0);
  const baseline = Math.ceil(face.fontPx * 0.98 + face.leadingPx * (face.lines.length - 1));
  const height = Math.ceil(baseline + face.fontPx * 0.32);
  const blank = () => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    return canvas;
  };
  return { dry: blank(), wet: blank(), width, height, baseline };
}

/** Prints the title on its sheet. `beside` says where the figures end and how deep they float, for the marks. */
export function printTitle(
  sheet: TitleSheet,
  face: TitleFace,
  marks: readonly TitleMark[],
  colours: { dry: string; wet: string; ground: string },
  scale: number,
  cells: readonly ShownCell[],
  beside: Pick<MarkPlace, "x" | "level">,
): void {
  const { baseline } = sheet;
  for (const key of ["dry", "wet"] as const) {
    const c = sheet[key].getContext("2d");
    if (!c) continue;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, sheet.width, sheet.height);
    c.fillStyle = colours[key];
    c.font = titleFont(face.fontPx);
    c.letterSpacing = `${TRACKING * face.fontPx}px`;
    const above = face.lines.length - 1;
    for (let i = 0; i < above; i++)
      c.fillText(face.lines[i], 0, baseline - (above - i) * face.leadingPx);
    for (const { text, x, off, part } of cells) {
      if (part <= 0) continue;
      c.save();
      if (off !== 0) {
        // Digits roll behind a window as high as themselves.
        c.beginPath();
        c.rect(-BLEED, baseline - face.capPx * 1.06, sheet.width + BLEED * 2, face.capPx * 1.3);
        c.clip();
      }
      c.globalAlpha = part;
      c.fillText(text, x, baseline + off);
      c.restore();
    }
    const place = { baseline, capPx: face.capPx, ...beside };
    paintMarks(c, marks, place, key === "wet" ? { colour: colours.ground, scale } : undefined);
  }
}

export interface Water {
  /** Height of the surface over the title in px below its resting level, by px from the left of the title. */
  at: (x: number) => number;
  slope: (x: number) => number;
  still: boolean;
}

interface Pose {
  /** The resting surface, in px from the top of the canvas. */
  surface: number;
  /** How far the baseline is under water, in px. Null while the title is still in the air. */
  sunk: number | null;
  water: Water;
  scale: number;
  hookPx: number | null;
}

const between = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));

export function paintTitle(
  canvas: HTMLCanvasElement,
  sheet: TitleSheet,
  { surface, sunk, water, scale, hookPx }: Pose,
): void {
  const c = canvas.getContext("2d");
  if (!c) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  if (sunk === null) {
    c.drawImage(sheet.dry, BLEED * scale, Math.round((surface - sheet.baseline) * scale));
    return;
  }
  const { width: w } = sheet;
  const columns = water.still && hookPx === null ? 1 : Math.ceil(w + BLEED * 2);
  const each = (w + BLEED * 2) / columns;
  // A floating thing rides the wave: it rises with the water under its middle and leans with it.
  const lift = water.still ? 0 : water.at(w / 2) * 0.55;
  const lean = water.still ? 0 : (water.at(w * 0.9) - water.at(w * 0.1)) / w / 2;
  const nearer = 1 + Math.min(MAGNIFY - 1, NEARER_PX / (w / 2));
  for (let i = 0; i < columns; i++) {
    const left = i * each - BLEED;
    const x = left + each / 2;
    const top = Math.round((surface + sunk - sheet.baseline + lift + (x - w / 2) * lean) * scale);
    const line = Math.round((surface + (water.still ? 0 : water.at(x))) * scale);
    const to = Math.round((left + BLEED) * scale);
    const wide = Math.round((left + BLEED + each) * scale) - to;

    const dry = Math.min(sheet.dry.height, line - top);
    if (dry > 0) c.drawImage(sheet.dry, left * scale, 0, each * scale, dry, to, top, wide, dry);

    const wet = canvas.height - line;
    const bend = water.still ? 0 : BENT_PX * Math.tanh((water.slope(x) * BEND_PX) / BENT_PX);
    const aside = (left - w / 2) * (1 - 1 / nearer) + SHIFT_PX + bend;
    // Towards a question mark the letters are pulled straight again, over the width of the last one.
    const straight = hookPx === null ? 0 : between(0, 1 + (x - hookPx) / (sheet.height * 0.4), 1);
    if (wet > 0)
      c.drawImage(
        sheet.wet,
        (left - aside * (1 - (1 - HOOKED) * straight)) * scale,
        line - top,
        (each * scale) / nearer,
        wet / MAGNIFY,
        to,
        line,
        wide,
        wet,
      );
  }
}
