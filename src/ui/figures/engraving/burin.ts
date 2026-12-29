import { clamp } from "../shapes";
import type { Point } from "../shapes";

/** The tools of the engraver: lines that swell and run out, and the colours laid over them by hand. */

/** Plates are printed away from the page, so that no list waits for them. */
export type Paper = OffscreenCanvasRenderingContext2D;

export type Rgb = readonly [number, number, number];

export const INK: Rgb = [24, 32, 30];
export const PAPER: Rgb = [246, 239, 222];

export const rgbOf = (hex: string): Rgb => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const css = ([r, g, b]: Rgb, alpha = 1): string =>
  `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)} / ${alpha})`;
/** 0 black .. 1 white, as the eye sees it. */
export const lightness = ([r, g, b]: Rgb): number =>
  Math.cbrt(0.2126 * (r / 255) ** 2.2 + 0.7152 * (g / 255) ** 2.2 + 0.0722 * (b / 255) ** 2.2);

/** 0 below `from`, 1 above `to`, with a soft way between. Works downwards too. */
export function ramp(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** Smooth noise between 0 and 1 over the plane. */
export function makeNoise(seed: number): (x: number, y: number) => number {
  const at = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (x, y) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - ix, y - iy];
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx;
    const low = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
    return top + (low - top) * sy;
  };
}

/** A smooth curve through the points, as many small steps. */
export function curve(points: readonly Point[], steps = 6, closed = false): Point[] {
  const count = points.length;
  const at = (i: number) =>
    closed ? points[(i + count) % count] : points[Math.min(count - 1, Math.max(0, i))];
  const out: Point[] = [];
  for (let i = 0; i < (closed ? count : count - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const [w0, w1, w2, w3] = [
        (-t + 2 * t2 - t3) / 2,
        (2 - 5 * t2 + 3 * t3) / 2,
        (t + 4 * t2 - 3 * t3) / 2,
        (-t2 + t3) / 2,
      ];
      out.push([
        a[0] * w0 + b[0] * w1 + c[0] * w2 + d[0] * w3,
        a[1] * w0 + b[1] * w1 + c[1] * w2 + d[1] * w3,
      ]);
    }
  }
  if (!closed) out.push(points[count - 1]);
  return out;
}

/** The way from a to b that hangs through to one side by `sag`, a share of its length. */
export function arc(a: Point, b: Point, sag: number, steps = 5): Point[] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  return Array.from({ length: steps + 1 }, (_, i): Point => {
    const t = i / steps;
    const k = 4 * t * (1 - t) * sag;
    return [a[0] + dx * t - dy * k, a[1] + dy * t + dx * k];
  });
}

export function trace(path: Path2D, points: readonly Point[], closed = true): Path2D {
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  if (closed) path.closePath();
  return path;
}

export type Width = number | ((t: number, x: number, y: number) => number);

/** Thick in the middle and pointed at both ends, as a burin leaves it. */
export const swell =
  (width: number): Width =>
  (t) =>
    width * Math.sqrt(Math.sin(Math.PI * Math.min(0.985, Math.max(0.015, t))));
/** Full at the start and pointed at the end. */
export const tail =
  (width: number): Width =>
  (t) =>
    width * (1 - t * 0.92) ** 0.8;

/** Lines of one ink, gathered so that they are printed in one go. */
export class Ink {
  path = new Path2D();
  private readonly least: number;

  /** Where a line gets thinner than `least`, the plate prints nothing. */
  constructor(least: number) {
    this.least = least;
  }

  line(points: readonly Point[], width: Width): void {
    const count = points.length;
    if (count < 2) return;
    const wide = points.map(([x, y], i) =>
      typeof width === "number" ? width : width(i / (count - 1), x, y),
    );
    let from = 0;
    while (from < count) {
      while (from < count && !(wide[from] > this.least)) from++;
      let to = from;
      while (to + 1 < count && wide[to + 1] > this.least) to++;
      // The line runs out in a point.
      if (from < count) this.run(points, wide, Math.max(0, from - 1), Math.min(count - 1, to + 1));
      from = to + 1;
    }
  }

  private run(points: readonly Point[], wide: readonly number[], from: number, to: number): void {
    const back: number[] = [];
    for (let i = from; i <= to; i++) {
      const [x, y] = points[i];
      const p = points[Math.max(0, i - 1)];
      const q = points[Math.min(points.length - 1, i + 1)];
      const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
      const k = Math.max(0, wide[i]) / 2 / (Math.hypot(dx, dy) || 1);
      if (i === from) this.path.moveTo(x - dy * k, y + dx * k);
      else this.path.lineTo(x - dy * k, y + dx * k);
      back.push(x + dy * k, y - dx * k);
    }
    for (let i = back.length - 2; i >= 0; i -= 2) this.path.lineTo(back[i], back[i + 1]);
    this.path.closePath();
  }

  dot(x: number, y: number, r: number): void {
    this.path.moveTo(x + r, y);
    this.path.arc(x, y, r, 0, Math.PI * 2);
  }

  print(c: Paper, colour: string): void {
    c.fillStyle = colour;
    c.fill(this.path);
    this.path = new Path2D();
  }
}

/** How the lines are cut for a print of this size. */
export interface Cut {
  /** One pixel of the print. */
  px: number;
  outline: number;
  line: number;
  hair: number;
}
export const cutFor = (scale: number): Cut => {
  const px = 1 / scale;
  return {
    px,
    outline: px * clamp(0.95 + scale * 0.0017, 1, 3.6),
    line: px * clamp(0.62 + scale * 0.0011, 0.68, 2.2),
    hair: px * clamp(0.42 + scale * 0.0007, 0.46, 1.35),
  };
};
