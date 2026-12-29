import { clamp, lerp } from "../shapes";
import type { Point } from "../shapes";
import {
  css,
  curve,
  cutFor,
  Ink,
  INK,
  lightness,
  makeNoise,
  mix,
  PAPER,
  ramp,
  tail,
  trace,
} from "./burin";
import type { Cut, Paper, Rgb, Width } from "./burin";

/** Animals that are not fish are put together from parts: closed shapes with a rounded shade, and limbs. */

export interface Look {
  colour: Rgb;
  /** Colours over it, each with how much of it lies at a place of the plate. */
  marks?: readonly { at: (x: number, y: number) => number; colour: Rgb }[];
  /** Light comes through. */
  glass?: boolean;
  /** How far the shading reaches in, as a share of the height. 0 leaves the shape flat. */
  round?: number;
  /** Strength of the outline. */
  line?: number;
  /** How much the underside fades to paper. */
  pale?: number;
  /** Stippled skin. */
  grain?: boolean;
}

export class Bench {
  readonly c: Paper;
  readonly scale: number;
  readonly cut: Cut;
  readonly noise: (x: number, y: number) => number;

  constructor(c: Paper, scale: number, seed: number) {
    this.c = c;
    this.scale = scale;
    this.cut = cutFor(scale);
    this.noise = makeNoise(seed);
  }

  /** Clouds without a grid in them, 0 to 1. The higher `fine`, the smaller. */
  mottle(x: number, y: number, fine: number): number {
    const { noise } = this;
    const [u, v] = [x * fine, y * fine];
    const [du, dv] = [noise(u * 1.6 + 5, v * 1.6) * 1.2, noise(u * 1.6, v * 1.6 + 9) * 1.2];
    return noise(u + du, v + dv) * 0.68 + noise(u * 2.3 + dv, v * 2.3 + du) * 0.32;
  }

  /** A closed shape: paper, a thin wash, shade cut from its edges inwards, and the outline. */
  part(points: readonly Point[], look: Look, inside?: (ink: Ink) => void): void {
    const { c, cut, noise } = this;
    const path = trace(new Path2D(), points);
    let [left, top, right, bottom] = [9, 9, -9, -9];
    let area = 0;
    points.forEach(([x, y], i) => {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      const [u, v] = points[(i + 1) % points.length];
      area += x * v - u * y;
    });
    const [w, h] = [right - left, bottom - top];
    const {
      colour,
      marks = [],
      glass = false,
      round = 0.3,
      line = 1,
      pale = 0.35,
      grain = false,
    } = look;
    c.save();
    c.fillStyle = css(PAPER, glass ? 0.72 : 1);
    c.fill(path);
    c.clip(path);
    const cells = clamp(this.scale / 2.6, 30, 420);
    const [m, n] = [Math.max(2, Math.ceil(w * cells)), Math.max(2, Math.ceil(h * cells))];
    this.wash([left, top, w, h], [m, n], (x, y) => {
      const t = (y - top) / h;
      let tone = mix(colour, PAPER, pale * ramp(0.62, 1, t));
      tone = mix(tone, INK, 0.16 * ramp(0.2, 0, t));
      for (const { at, colour: over } of marks) tone = mix(tone, over, at(x, y) * 0.94);
      const cloud = noise(x * 11 + 3, y * 11) * 0.6 + noise(x * 34, y * 34) * 0.4;
      const light = 1 - 0.34 * ramp(0.22, 0, Math.abs(t - 0.28));
      return [tone, (0.82 + 0.34 * (cloud - 0.5)) * light * (glass ? 0.86 : 1)];
    });
    const ink = new Ink(cut.px * 0.16);
    const chalk = new Ink(cut.px * 0.2);
    if (round)
      this.shade(
        points,
        area > 0 ? 1 : -1,
        Math.min(w, h) * round,
        ink,
        chalk,
        lightness(colour) < 0.34,
      );
    if (grain) {
      const dots = Math.min(700, (w * h * this.scale * this.scale) / 130);
      for (let i = 0; i < dots; i++) {
        const x = left + w * noise(i * 7.31, 1.7);
        const y = top + h * noise(i * 3.17, 9.1);
        ink.dot(x, y, cut.hair * (0.45 + 0.4 * noise(i * 1.3, 4)));
      }
    }
    inside?.(ink);
    chalk.print(c, css(PAPER, 0.5));
    ink.print(c, css(INK, glass ? 0.7 : 0.88));
    c.restore();
    if (!line) return;
    const edge = new Ink(0);
    const closed = [...points, points[0]];
    edge.line(closed, (_, x, y) => {
      const low = ramp(top, bottom, y);
      return cut.outline * line * (0.72 + 0.34 * low) * (0.8 + 0.4 * noise(x * 31, y * 31));
    });
    edge.print(c, css(INK, 0.95));
  }

  private shade(
    points: readonly Point[],
    turn: number,
    deep: number,
    ink: Ink,
    chalk: Ink,
    dark: boolean,
  ): void {
    const { cut, noise } = this;
    const step = Math.max(cut.px * 3.1, 0.004);
    let left = 0;
    for (let i = 0; i < points.length; i++) {
      const [a, b] = [points[i], points[(i + 1) % points.length]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      // Outwards, for a shape that runs clockwise on the plate.
      const [nx, ny] = [(turn * dy) / length, (-turn * dx) / length];
      const facing = nx * 0.3 + ny * 0.95;
      for (; left < length; left += step) {
        const t = left / length;
        const p: Point = [a[0] + dx * t, a[1] + dy * t];
        const long =
          deep *
          (facing > 0 ? 0.25 + 0.75 * facing : 0.34 * -facing) *
          (0.55 + 0.75 * noise(p[0] * 90, p[1] * 90));
        const width = cut.hair * (facing > 0 ? 1.15 : 0.8);
        const q: Point = [p[0] - nx * long + 0.18 * long, p[1] - ny * long];
        ink.line(
          [p, [lerp(p[0], q[0], 0.55) - 0.04 * long, lerp(p[1], q[1], 0.55)], q],
          tail(width),
        );
        // Dark animals catch light along their back.
        if (dark && facing < -0.25) {
          const r: Point = [p[0] - nx * cut.outline * 1.7, p[1] - ny * cut.outline * 1.7];
          chalk.line(
            [r, [r[0] + (dx / length) * step, r[1] + (dy / length) * step]],
            cut.line * 1.3 * -facing,
          );
        }
      }
      left -= length;
    }
  }

  /** Lays colour on in small cells and smooths them. */
  wash(
    [x, y, w, h]: readonly [number, number, number, number],
    [m, n]: readonly [number, number],
    pigment: (x: number, y: number) => readonly [Rgb, number],
  ): void {
    layWash(this.c, [x, y, w, h], [m, n], pigment);
  }

  /** A limb or feeler: `width` across, light in the middle, with an inked underside. */
  limb(points: readonly Point[], width: Width, colour: Rgb, strength = 1): void {
    const { c, cut } = this;
    const wide = (t: number, x: number, y: number) =>
      Math.max(cut.px * 1.15, typeof width === "number" ? width : width(t, x, y));
    const thick = wide(0.3, 0, 0) * this.scale > 4;
    // Both ends are round.
    const lay = (more: number, tone: string) => {
      const line = new Ink(0);
      line.line(points, (t, x, y) => wide(t, x, y) + more);
      const last = points[points.length - 1];
      line.print(c, tone);
      line.dot(...points[0], (wide(0, ...points[0]) + more) / 2);
      line.dot(...last, (wide(1, ...last) + more) / 2);
      line.print(c, tone);
    };
    if (thick) lay(cut.outline * 1.1 * strength, css(INK, 0.95));
    lay(0, css(mix(colour, PAPER, 0.3)));
    if (wide(0.3, 0, 0) * this.scale > 9) {
      const ink = new Ink(cut.px * 0.15);
      const count = points.length;
      let along = 0;
      for (let i = 1; i < count; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const length = Math.hypot(dx, dy) || 1;
        const half = wide(i / count, b[0], b[1]) / 2;
        const side = dx > 0 ? 1 : -1;
        for (; along < length; along += cut.px * 3.4) {
          const t = along / length;
          const [x, y] = [a[0] + dx * t, a[1] + dy * t];
          const [ox, oy] = [(-dy / length) * half * side, (dx / length) * half * side];
          ink.line(
            [
              [x + ox, y + oy],
              [x + ox * 0.1, y + oy * 0.1],
            ],
            tail(cut.hair),
          );
        }
        along -= length;
      }
      ink.print(c, css(INK, 0.85));
    }
  }

  /** An eye with a light in it. */
  eye(x: number, y: number, r: number, iris: Rgb | null): void {
    const { c, cut } = this;
    const size = Math.max(r, cut.px * 1.4);
    const disc = (at: number, colour: string, dx = 0, dy = 0) => {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(x + dx, y + dy, at, 0, Math.PI * 2);
      c.fill();
    };
    disc(size + cut.line * 0.8, css(INK));
    if (iris && size * this.scale > 3) disc(size, css(iris));
    disc(size * (iris ? 0.56 : 0.92), css(INK));
    if (size * this.scale > 2.2) disc(size * 0.2, css(PAPER), -size * 0.28, -size * 0.3);
  }
}

/** Paints a field of pigment cell by cell on the given place, softened to a wash. */
export function layWash(
  c: Paper,
  [x, y, w, h]: readonly [number, number, number, number],
  [m, n]: readonly [number, number],
  pigment: (x: number, y: number) => readonly [Rgb, number],
): void {
  const sheet = new OffscreenCanvas(m, n);
  const s = sheet.getContext("2d");
  if (!s) return;
  const image = s.createImageData(m, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < m; i++) {
      const [colour, dense] = pigment(x + ((i + 0.5) / m) * w, y + ((j + 0.5) / n) * h);
      const k = (j * m + i) * 4;
      image.data[k] = colour[0];
      image.data[k + 1] = colour[1];
      image.data[k + 2] = colour[2];
      image.data[k + 3] = clamp(dense, 0, 1) * 255;
    }
  s.putImageData(image, 0, 0);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.drawImage(sheet, x, y, w, h);
}

/** A closed smooth shape through the points. */
/** Takes the corners off a closed shape. */
export function soften(points: readonly Point[], times = 2): Point[] {
  let shape = [...points];
  for (let k = 0; k < times; k++)
    shape = shape.flatMap((a, i): Point[] => {
      const b = shape[(i + 1) % shape.length];
      return [
        [lerp(a[0], b[0], 0.25), lerp(a[1], b[1], 0.25)],
        [lerp(a[0], b[0], 0.75), lerp(a[1], b[1], 0.75)],
      ];
    });
  return shape;
}

/** Feelers and legs that show on pale paper as well as on dark water. */
export const middling = (colour: Rgb): Rgb =>
  mix(colour, [166, 146, 118], ramp(0.62, 0.86, lightness(colour)) * 0.62);

export const blob = (points: readonly Point[], steps = 6): Point[] => curve(points, steps, true);

/** A closed shape around a middle line. `side` gives its half width above and below. */
export function sleeve(
  line: readonly Point[],
  half: (t: number) => readonly [above: number, below: number],
): Point[] {
  const above: Point[] = [];
  const below: Point[] = [];
  line.forEach(([x, y], i) => {
    const p = line[Math.max(0, i - 1)];
    const q = line[Math.min(line.length - 1, i + 1)];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const l = Math.hypot(dx, dy) || 1;
    const [a, b] = half(i / (line.length - 1));
    above.push([x + (dy / l) * a, y - (dx / l) * a]);
    below.push([x - (dy / l) * b, y + (dx / l) * b]);
  });
  return [...above, ...below.reverse()];
}

/** The smallest box around the points, widened by `room`. */
export function boxOf(points: readonly Point[], room = 0): [number, number, number, number] {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return [left - room, top - room, right + room, bottom + room];
}
