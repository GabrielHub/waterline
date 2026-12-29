import { clamp, hash, lerp } from "../shapes";
import type { Point } from "../shapes";
import { buildOf, STATIONS } from "./builds";
import type { Build, Fin, SideFin, Subject, TailFin } from "./builds";
import {
  css,
  curve,
  Ink,
  INK,
  lightness,
  makeNoise,
  mix,
  PAPER,
  ramp,
  swell,
  tail,
  trace,
  arc,
  cutFor,
} from "./burin";
import type { Paper, Rgb } from "./burin";
import { coatOf } from "./markings";
import { layWash } from "./parts";
import type { Coat, FinName } from "./markings";
import type { Plate } from "./plate";

/**
 * A fish as a copper plate: outline, scales, fin rays and shading cut as lines, with a thin wash of its own colours
 * laid over by hand. One unit is the length from the snout to the root of the tail, down is positive.
 */

const RAD = Math.PI / 180;

/** One ray of a fin, from its root to its tip. */
interface Ray {
  points: Point[];
  spine: boolean;
}
interface FinShape {
  name: FinName;
  rays: Ray[];
  /** The skin between the rays, as a closed line. */
  skin: Point[];
  /** Its free edge from the first ray to the last. */
  margin: Point[];
  /** A long feeler in front of it. */
  thread?: Point[];
}

/** Heights of back and belly along the body. */
class Trunk {
  readonly outline: Point[];
  private readonly top: Float64Array;
  private readonly bottom: Float64Array;
  private static readonly N = 240;

  constructor(build: Build) {
    const wave = build.top.length && Math.max(...build.top) < 9.6 && !build.shields ? 0.006 : 0;
    const sway = (x: number) => wave * Math.sin(x * 7.2) * ramp(0.15, 0.4, x);
    const point = (i: number, side: 1 | -1): Point => {
      const x = STATIONS[i] / 100;
      return [x, (side * (side < 0 ? build.top : build.bottom)[i]) / 100 + sway(x)];
    };
    const last = STATIONS.length - 1;
    const belly = STATIONS.map((_, i) => point(last - i, 1));
    const back = STATIONS.slice(1).map((_, i) => point(i + 1, -1));
    const line = curve([...belly, ...back], 9);
    this.outline = line;
    const nose = last * 9;
    this.top = Trunk.heights(line.slice(nose));
    this.bottom = Trunk.heights(line.slice(0, nose + 1).reverse());
  }

  private static heights(line: readonly Point[]): Float64Array {
    const out = new Float64Array(Trunk.N + 1);
    let k = 1;
    for (let i = 0; i <= Trunk.N; i++) {
      const x = i / Trunk.N;
      while (k < line.length - 1 && line[k][0] < x) k++;
      const [a, b] = [line[k - 1], line[k]];
      out[i] = lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1), 0, 1));
    }
    return out;
  }

  private static read(list: Float64Array, x: number): number {
    const at = clamp(x, 0, 1) * Trunk.N;
    const i = Math.min(Trunk.N - 1, Math.floor(at));
    return list[i] + (list[i + 1] - list[i]) * (at - i);
  }
  back(x: number): number {
    return Trunk.read(this.top, x);
  }
  belly(x: number): number {
    return Trunk.read(this.bottom, x);
  }
  middle(x: number): number {
    return (this.back(x) + this.belly(x)) / 2;
  }
  half(x: number): number {
    return (this.belly(x) - this.back(x)) / 2;
  }
  /** The place at `x`, `turn` degrees round the body: -90 is the ridge of the back, 90 the keel of the belly. */
  at(x: number, turn: number): Point {
    return [x, this.middle(x) + this.half(x) * Math.sin(turn * RAD)];
  }
}

/** A value between the given ones, on a smooth line through them. */
function pick(values: readonly number[], s: number): number {
  const at = clamp(s, 0, 1) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(at));
  const t = at - i;
  const [b, c] = [values[i], values[i + 1]];
  const m = i ? (c - values[i - 1]) / 2 : c - b;
  const n = i + 2 < values.length ? (values[i + 2] - b) / 2 : c - b;
  return b + t * (m + t * (3 * (c - b) - 2 * m - n + t * (2 * (b - c) + m + n)));
}

/** A ray from its root in a direction, bent a little on the way. Angles in degrees, 0 to the right, down positive. */
function ray(root: Point, angle: number, length: number, bend: number, spine = false): Ray {
  const steps = 6;
  const points: Point[] = [root];
  let [x, y] = root;
  for (let i = 1; i <= steps; i++) {
    const a = (angle + bend * (i / steps - 0.5)) * RAD;
    x += (Math.cos(a) * length) / steps;
    y += (Math.sin(a) * length) / steps;
    points.push([x, y]);
  }
  return { points, spine };
}

const tipOf = (r: Ray): Point => r.points[r.points.length - 1];

/** The place on a ray, 0 at its root to 1 at its tip. */
function along(r: Ray, s: number): Point {
  const j = clamp(s, 0, 1) * 6;
  const i = Math.min(5, Math.floor(j));
  const [a, b] = [r.points[i], r.points[i + 1]];
  return [lerp(a[0], b[0], j - i), lerp(a[1], b[1], j - i)];
}

/** The skin follows the tips. Behind a spine it is cut in. */
function finOf(name: FinName, rays: Ray[], foot: readonly Point[]): FinShape {
  const spines = rays.filter((r) => r.spine).length;
  const margin: Point[] = [];
  // Perches have a comb of spines. One or two in front of a soft fin stand close behind each other.
  const depth = spines > 3 ? 0.67 : 0.93;
  for (let i = 0; i < spines; i++) {
    const [a, next] = [rays[i], rays[i + 1]];
    margin.push(tipOf(a));
    if (!next) break;
    const [low, high, b] = [along(a, depth), along(next, depth), tipOf(next)];
    const cut: Point = [lerp(low[0], high[0], 0.16), lerp(low[1], high[1], 0.16)];
    margin.push(cut, ...arc(cut, b, a.points[0][1] > tipOf(a)[1] ? 0.06 : -0.06, 4).slice(1, 4));
  }
  margin.push(
    ...(rays.length - spines > 2
      ? curve(rays.slice(spines).map(tipOf), 4)
      : rays.slice(spines).map(tipOf)),
  );
  const [first, last] = [rays[0], rays[rays.length - 1]];
  return {
    name,
    rays,
    margin,
    skin: [...first.points.slice(0, 6), ...margin, ...last.points.slice(0, 6).reverse(), ...foot],
  };
}

function longFin(name: FinName, fin: Fin, trunk: Trunk, up: boolean, longer: number): FinShape {
  const count = Math.max(2, fin.count);
  const edge = (x: number) => (up ? trunk.back(x) : trunk.belly(x));
  const s = up ? -1 : 1;
  const rays = Array.from({ length: count }, (_, i): Ray => {
    const t = i / (count - 1);
    const x = lerp(fin.from, fin.to, t) / 100;
    // Longer fins grow most towards their rear end.
    const length = (pick(fin.rays, t) / 100) * (1 + (longer - 1) * (0.35 + 0.65 * t));
    const lean = lerp(fin.lean[0], fin.lean[1], t);
    const spine = i < fin.spines;
    const root: Point = [x, edge(x) - s * 0.012];
    return ray(root, s * (90 - lean), length + 0.012, s * (spine ? -8 : -16), spine);
  });
  const foot = [1, 0.75, 0.5, 0.25, 0].map((t): Point => {
    const x = lerp(fin.from, fin.to, t) / 100;
    return [x, edge(x) - s * Math.min(0.02, trunk.half(x) * 0.6)];
  });
  return finOf(name, rays, foot);
}

function tailShape(fin: TailFin, trunk: Trunk, longer: number): FinShape {
  const root = trunk.half(1);
  const mid = trunk.middle(1);
  const rays = Array.from({ length: fin.count }, (_, i): Ray => {
    const t = i / (fin.count - 1);
    const side = t * 2 - 1;
    // Rays stand closer together near the edges.
    const spread = Math.sign(side) * Math.abs(side) ** 0.9 * fin.spread;
    const start: Point = [0.995 + 0.012 * (1 - side * side), mid + side * root * 0.9];
    return ray(start, spread, (pick(fin.rays, t) / 100) * longer, side * -12);
  });
  return finOf("tail", rays, [
    [0.97, mid + root * 0.6],
    [0.97, mid - root * 0.6],
  ]);
}

function sideShape(name: FinName, fin: SideFin, trunk: Trunk, longer: number): FinShape {
  const x = fin.x / 100;
  const width = Math.min(0.03, 0.006 + fin.count * 0.0016);
  const y = name === "pelvic" ? trunk.belly(x) - 0.012 : trunk.middle(x) + fin.y / 100;
  const slope = name === "pelvic" ? 0 : 62 * RAD;
  const rays = Array.from({ length: Math.max(2, fin.count) }, (_, i): Ray => {
    const t = i / (Math.max(2, fin.count) - 1);
    const from: Point = [
      x + Math.cos(slope) * width * (t - 0.5),
      y + Math.sin(slope) * width * (t - 0.5),
    ];
    // The first ray is the strongest. In a pelvic fin it stands in front, behind the gills on top.
    const angle =
      name === "pelvic" ? fin.angle + fin.spread * (0.5 - t) : fin.angle + fin.spread * (t - 0.5);
    const reach =
      name === "pelvic" ? 0.94 + 0.12 * t - 0.5 * t ** 1.7 : 0.86 + 0.5 * t - 0.86 * t * t;
    const thread = fin.thread && i === 0 ? fin.thread / 100 : 0;
    return ray(
      from,
      angle,
      (fin.length / 100) * reach * longer + thread,
      name === "pelvic" ? -14 : 10,
    );
  });
  const shape = finOf(name, rays, []);
  if (!fin.thread) return shape;
  // The skin ends where the thread begins.
  const short = ray(
    rays[0].points[0],
    fin.angle + fin.spread / 2,
    (fin.length / 100) * longer,
    -14,
  );
  return { ...finOf(name, [short, ...rays.slice(1)], []), thread: rays[0].points };
}

interface FishPlan {
  build: Build;
  trunk: Trunk;
  fins: FinShape[];
  coat: Coat;
  threads: { points: Point[]; width: number }[];
  adipose: Point[] | null;
  seed: number;
  box: readonly [number, number, number, number];
  eye: number;
}

const LONGER = { short: 0, long: 0.42, flowing: 0.85, none: 0 } as const;

function plan(species: Subject): FishPlan {
  const build = buildOf(species);
  const trunk = new Trunk(build);
  const longer = 1 + LONGER[species.look.fins] * (build.flows ?? 0.3);
  const fins: FinShape[] = [];
  if (build.tail) fins.push(tailShape(build.tail, trunk, longer));
  if (build.dorsal2) fins.push(longFin("dorsal", build.dorsal2, trunk, true, longer));
  if (build.dorsal) fins.push(longFin("dorsal", build.dorsal, trunk, true, longer));
  if (build.anal) fins.push(longFin("anal", build.anal, trunk, false, longer));
  if (build.pelvic) fins.push(sideShape("pelvic", build.pelvic, trunk, longer));
  if (build.pectoral) fins.push(sideShape("pectoral", build.pectoral, trunk, 1));
  const threads: FishPlan["threads"] = (build.barbels ?? []).map((b) => {
    const root: Point = [b.x / 100, trunk.middle(b.x / 100) + b.y / 100];
    const points: Point[] = [root];
    const steps = 14;
    let [x, y] = root;
    for (let i = 1; i <= steps; i++) {
      const a = (180 - b.angle + b.bend * (i / steps) ** 1.3 * -1) * RAD;
      x += (Math.cos(a) * b.length) / 100 / steps;
      y += (Math.sin(a) * b.length) / 100 / steps;
      points.push([x, y]);
    }
    return { points, width: 0.0052 + b.length * 0.00004 };
  });
  for (const { thread } of fins) if (thread) threads.push({ points: thread, width: 0.0085 });
  let adipose: Point[] | null = null;
  if (build.adipose) {
    const [at, length, height] = build.adipose.map((v) => v / 100);
    const end = Math.min(0.985, at + length);
    adipose = curve(
      [
        [at, trunk.back(at) + 0.006],
        [lerp(at, end, 0.5), trunk.back(lerp(at, end, 0.5)) - height * 0.72],
        [lerp(at, end, 0.92), trunk.back(end) - height],
        [end + height * 0.28, trunk.back(end) - height * 0.62],
        [end, trunk.back(end) + 0.006],
      ],
      6,
    );
  }
  // Small fish have large eyes for their size.
  const eye = (build.eye[2] / 100) * clamp((7 / species.sizeCm) ** 0.13, 0.78, 1.22);
  let [left, high, right, low] = [0, 0, 1, 0];
  const reach = ([x, y]: Point) => {
    left = Math.min(left, x);
    right = Math.max(right, x);
    high = Math.min(high, y);
    low = Math.max(low, y);
  };
  trunk.outline.forEach(reach);
  for (const fin of fins) {
    fin.skin.forEach(reach);
    for (const r of fin.rays) reach(tipOf(r));
  }
  for (const { points } of threads) points.forEach(reach);
  adipose?.forEach(reach);
  if (build.finlets)
    for (let x = 0.3; x < 0.95; x += 0.05) reach([x, trunk.back(x) - finletHeight(build)]);
  const seed = hash(species.id);
  return {
    build,
    trunk,
    fins,
    coat: coatOf(species),
    threads,
    adipose,
    seed,
    box: [left, high, right, low],
    eye,
  };
}

const finletHeight = (build: Build) =>
  build.skin === "tiles" ? 0.062 : build.finlets === 3 ? 0.062 : 0.02;

/** Thick in the middle and nearly nothing at both ends. */
const swellAt = (t: number) => Math.sqrt(Math.sin(Math.PI * clamp(t, 0.02, 0.98)));

function print(c: Paper, fish: FishPlan, scale: number): void {
  const { build, trunk, coat, seed } = fish;
  const cut = cutFor(scale);
  const noise = makeNoise(seed);
  const gillAt = build.gill / 100;
  /** The rear edge of the gill cover, which is where the head ends. */
  const headEnd = (v: number) =>
    gillAt * (1 - 0.12 * v * v - (v < -0.22 ? 0.62 * (-v - 0.22) ** 1.6 : 0));
  const at = (x: number, y: number): readonly [number, number] => [
    x,
    clamp((y - trunk.middle(x)) / (trunk.half(x) || 1), -1, 1),
  ];

  const painted = new Map<number, Rgb>();
  /** The colour of the wash on the body. */
  const wash = (u: number, v: number): Rgb => {
    const pale = coat.pale * ramp(0.12, 0.92, v);
    let colour = mix(coat.body, PAPER, pale);
    colour = mix(colour, INK, 0.2 * ramp(-0.35, -1, v));
    for (const { at: amount, colour: other } of coat.marks)
      colour = mix(colour, other, amount(u, v) * 0.93);
    return colour;
  };

  const finAt = (fin: FinShape) => {
    const tint = coat.fins[fin.name];
    const skin = trace(new Path2D(), fin.skin);
    const root = fin.rays[Math.floor(fin.rays.length / 2)].points[0];
    const reach = Math.max(
      ...fin.rays.map((r) =>
        Math.hypot(tipOf(r)[0] - r.points[0][0], tipOf(r)[1] - r.points[0][1]),
      ),
    );
    const edge = coat.seam && fin.name !== "pectoral" && fin.name !== "pelvic" ? coat.seam : tint;
    // The colour is strongest near the body or, with a seam, at the edge, and runs out in between.
    const tones: readonly (readonly [number, Rgb, number])[] = [
      [0, tint, 0.82],
      [0.55, tint, 0.55],
      [0.82, mix(tint, edge, 0.7), 0.62],
      [1, edge, coat.seam ? 0.86 : 0.46],
    ];
    c.save();
    if (fin.name === "dorsal" || fin.name === "anal") {
      // A long fin is washed in strips that follow its edge.
      c.clip(skin);
      const strips = scale < 200 ? 5 : 12;
      for (let k = 0; k < strips; k++) {
        const s = k / strips;
        const at = tones.findIndex((tone, i) => s >= tone[0] && s < (tones[i + 1]?.[0] ?? 2));
        const [from, to] = [tones[at], tones[at + 1]];
        const t = (s - from[0]) / (to[0] - from[0]);
        const colour = mix(PAPER, mix(from[1], to[1], t), lerp(from[2], to[2], t));
        const foot = fin.rays.map((r) => along(r, s)).reverse();
        c.fillStyle = css(colour, coat.glass ? 0.5 : 1);
        c.fill(k ? trace(new Path2D(), [...fin.margin, ...foot]) : skin);
      }
    } else {
      c.fillStyle = css(PAPER, coat.glass ? 0.34 : 0.62);
      c.fill(skin);
      const flow = c.createRadialGradient(
        root[0],
        root[1],
        reach * 0.05,
        root[0],
        root[1],
        reach * 1.05,
      );
      for (const [stop, colour, strength] of tones) flow.addColorStop(stop, css(colour, strength));
      c.fillStyle = flow;
      c.fill(skin);
    }
    c.clip(skin);
    if (coat.finMarks && fin.name !== "pectoral") {
      const marks = new Ink(0);
      const bands = coat.finMarks.kind === "bands";
      const n = Math.min(
        Math.max(2, Math.round((reach * scale) / (bands ? 26 : 13))),
        bands ? 5 : 7,
      );
      if (bands)
        for (let k = 1; k <= n; k++)
          marks.line(
            fin.rays.map((r, i) =>
              along(r, (k - 0.45 + (noise(i * 0.7, k * 5.1) - 0.5) * 0.16) / n),
            ),
            (_, x, y) => (reach / n) * (0.4 + (noise(x * 50, y * 50) - 0.5) * 0.24),
          );
      else
        fin.rays.forEach((r, i) => {
          const step = fin.rays.length > 24 ? 3 : 1;
          if (i % step) return;
          const beside = fin.rays[i + step] ?? fin.rays[i - step];
          for (let k = 1; k <= n; k++) {
            const s = (k - ((i / step) % 2 ? 0.25 : 0.75)) / n;
            const [p, q] = [along(r, s), along(beside, s)];
            // Spots stay apart where the rays come together.
            const size = Math.min((reach / n) * 0.27, Math.hypot(p[0] - q[0], p[1] - q[1]) * 0.4);
            marks.dot(...p, size * (0.8 + noise(i * 3.7, k * 5.1) * 0.4));
          }
        });
      marks.print(c, css(coat.finMarks.colour, 0.8));
    }
    c.restore();

    const ink = new Ink(cut.px * 0.16);
    // As many rays as the print can hold apart.
    const width = fin.rays.reduce((sum, r, i) => {
      if (!i) return 0;
      const [a, b] = [tipOf(fin.rays[i - 1]), tipOf(r)];
      return sum + Math.hypot(a[0] - b[0], a[1] - b[1]);
    }, 0);
    const room = Math.max(2, Math.floor((width * scale) / 3.4));
    const every = Math.max(1, Math.ceil(fin.rays.length / room));
    const wide = (width * scale) / fin.rays.length;
    // Where rays crowd together at the root they are cut finer.
    const [r0, r1] = [fin.rays[0].points[0], fin.rays[fin.rays.length - 1].points[0]];
    const close = (Math.hypot(r0[0] - r1[0], r0[1] - r1[1]) * scale * every) / fin.rays.length;
    const crowd = (t: number) => clamp((lerp(close, wide * every, t) / 3.6) ** 1.6, 0.1, 1);
    fin.rays.forEach((r, i) => {
      if (r.spine) {
        ink.line(r.points, (t) => cut.line * 1.5 * (1.15 - t * 0.85));
        return;
      }
      if (i % every && i !== fin.rays.length - 1) return;
      const next = fin.rays[Math.min(fin.rays.length - 1, i + 1)];
      const before = fin.rays[Math.max(0, i - 1)];
      if (wide < 7) {
        ink.line(r.points, (t) => cut.hair * (1.25 - t * 0.75) * crowd(t));
        return;
      }
      // A soft ray splits on its way to the edge, and each half once more.
      const fork = 3;
      ink.line(r.points.slice(0, fork + 1), (t) => cut.line * (1.2 - t * 0.35) * crowd(t * 0.5));
      const towards = (other: Ray, share: number, from: number) =>
        r.points.slice(from).map((p, k, rest): Point => {
          const q = other.points[from + k];
          const s = (share * k) / (rest.length - 1);
          return [lerp(p[0], q[0], s), lerp(p[1], q[1], s)];
        });
      const thin = (t: number) => cut.hair * (1.2 - t * 0.6);
      if (i) ink.line(towards(before, 0.2, fork), thin);
      if (i < fin.rays.length - 1) ink.line(towards(next, 0.2, fork), thin);
      if (wide > 18) {
        if (i) ink.line(towards(before, 0.36, 4), (t) => thin(t) * ramp(0, 0.2, t));
        if (i < fin.rays.length - 1)
          ink.line(towards(next, 0.36, 4), (t) => thin(t) * ramp(0, 0.2, t));
        // Joints of the rays.
        for (let k = 1.6; k < 3.4; k += 0.32) {
          const j = Math.floor(k);
          const [a, b] = [r.points[j], r.points[j + 1]];
          const p = along(r, k / 6);
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const [dx, dy] = [
            ((b[0] - a[0]) / l) * cut.line * 1.4,
            ((b[1] - a[1]) / l) * cut.line * 1.4,
          ];
          ink.line(
            [
              [p[0] - dy, p[1] + dx],
              [p[0] + dy, p[1] - dx],
            ],
            cut.hair * 0.6,
          );
        }
      }
      // Shade in the folds near the body.
      if (wide > 9 && i < fin.rays.length - 1)
        for (const share of [0.34, 0.62]) {
          const long = 2 + (noise(i * 2.3, share * 9) > 0.5 ? 1 : 0);
          ink.line(
            r.points.slice(0, long + 1).map((p, k): Point => {
              const q = next.points[k];
              return [lerp(p[0], q[0], share), lerp(p[1], q[1], share)];
            }),
            (t) => cut.hair * (1 - t * 0.9) * crowd(t * 0.4),
          );
        }
    });
    ink.line(fin.margin, (_, x, y) => cut.line * (0.7 + noise(x * 60, y * 60) * 0.6));
    ink.print(c, css(INK, 0.92));
  };

  const flap = (points: readonly Point[], colour: Rgb) => {
    const path = trace(new Path2D(), points);
    c.fillStyle = css(PAPER, 0.7);
    c.fill(path);
    c.fillStyle = css(colour, 0.6);
    c.fill(path);
    const ink = new Ink(0);
    ink.line(points, cut.line);
    if (scale > 260)
      for (let i = 1; i < 9; i++) {
        const t = i / 9;
        const a = points[Math.floor(t * (points.length - 1) * 0.82)];
        const root: Point = [a[0] - 0.006, trunk.back(clamp(a[0], 0, 1))];
        ink.line([root, [lerp(root[0], a[0], 0.8), lerp(root[1], a[1], 0.8)]], tail(cut.hair));
      }
    ink.print(c, css(INK, 0.92));
  };

  // What lies behind the body.
  for (const fin of fish.fins) if (fin.name !== "pectoral") finAt(fin);
  if (fish.adipose) flap(fish.adipose, coat.fins.adipose);
  if (build.finlets) finlets();

  // Eyes that stand above the head sit on a mound.
  const [eyeX, eyeY] = [build.eye[0] / 100, -build.eye[1] / 100];
  if (eyeY - fish.eye < trunk.back(eyeX)) {
    const mound = curve(
      [
        [eyeX - fish.eye * 1.7, trunk.back(eyeX - fish.eye * 1.7) + 0.01],
        [eyeX - fish.eye * 0.8, eyeY - fish.eye * 0.86],
        [eyeX + fish.eye * 0.2, eyeY - fish.eye * 1.24],
        [eyeX + fish.eye * 1.1, eyeY - fish.eye * 0.6],
        [eyeX + fish.eye * 2.3, trunk.back(eyeX + fish.eye * 2.3) + 0.01],
      ],
      6,
    );
    const path = trace(new Path2D(), mound);
    c.fillStyle = css(mix(wash(eyeX, -1), PAPER, 0.2));
    c.fill(path);
    const ink = new Ink(0);
    ink.line(mound, cut.outline * 0.8);
    ink.print(c, css(INK, 0.94));
  }

  // The body: paper, wash, then the lines.
  const end = trunk.half(1);
  const mid = trunk.middle(1);
  const whole: Point[] = [
    ...trunk.outline,
    [1.012, mid - end * 0.55],
    [1.018, mid],
    [1.012, mid + end * 0.55],
  ];
  const body = trace(new Path2D(), whole);
  c.save();
  c.fillStyle = css(PAPER, coat.glass ? 0.5 : 1);
  c.fill(body);
  c.clip(body);
  washBody();
  engraveBody();
  c.restore();
  outline();
  head();
  for (const fin of fish.fins) if (fin.name === "pectoral") finAt(fin);
  barbels();

  function washBody(): void {
    const [top, bottom] = [
      Math.min(...whole.map((p) => p[1])),
      Math.max(...whole.map((p) => p[1])),
    ];
    const cells = Math.round(clamp(scale / 2.6, 36, 420));
    // Small prints have no room for a gap between wash and line.
    const gap = clamp((scale - 200) / 900, 0, 1);
    const sheet = [
      Math.ceil(1.04 * cells),
      Math.max(4, Math.ceil((bottom - top) * cells)),
    ] as const;
    layWash(c, [0, top, sheet[0] / cells, bottom - top], sheet, (x, y) => {
      const half = trunk.half(x) || 0.001;
      const v = (y - trunk.middle(x)) / half;
      if (Math.abs(v) > 1.25) return [PAPER, 0];
      const cloud = noise(x * 9 + 7, y * 9) * 0.6 + noise(x * 31, y * 31 + 3) * 0.4;
      let dense = 0.8 + 0.34 * (cloud - 0.5);
      // Light falls from above on the flank, so the paper shines through there.
      dense *= 1 - 0.3 * ramp(0.34, 0, Math.abs(v + 0.36));
      // Pigment gathers just before the edge, and leaves the last bit of paper bare.
      const rim = (1 - Math.abs(v)) * half;
      const bare = gap * (0.0035 + 0.006 * noise(x * 24, v > 0 ? 2 : 9));
      dense *=
        lerp(0.1, 1, ramp(bare * 0.6, bare * 1.3 + 0.002, rim)) +
        0.14 * ramp(bare + 0.016, bare + 0.004, rim);
      return [wash(x, clamp(v, -1, 1)), dense * (coat.glass ? 0.55 : 1)];
    });
  }

  /** How dark a place is, 0 paper to 1: roundness, the shadow behind the gill cover, and the pattern. */
  function toneAt(x: number, v: number): number {
    const round =
      0.1 +
      0.42 * ramp(-0.5, -1, v) +
      0.6 * ramp(0.3, 1, v) -
      0.16 * ramp(0.3, 0, Math.abs(v + 0.34));
    const behind = x - headEnd(v);
    const shade = behind > 0 ? 0.42 * ramp(0.05, 0, behind) : 0;
    return round + shade;
  }
  function darkness(x: number, v: number): number {
    const key = Math.round(x * 400) * 4096 + Math.round((v + 1) * 200);
    let colour = painted.get(key);
    if (!colour) {
      colour = wash(x, v);
      painted.set(key, colour);
    }
    return 1 - lightness(colour);
  }

  function engraveBody(): void {
    const ink = new Ink(cut.px * 0.17);
    // On a dark wash the burr of the plate shows as light lines.
    const chalk = new Ink(cut.px * 0.2);
    const rows = build.rows;
    if (coat.glass) bones(ink);
    if (build.skin === "scales") scales(ink, chalk, rows);
    else if (build.skin === "tiles") tiles(ink, chalk, rows);
    else if (build.skin === "armour") armour(ink, chalk, rows);
    else if (build.skin === "plates") plates(ink, chalk, rows);
    else skin(ink, chalk, build.skin === "prickles");
    contour(ink);
    if (!coat.glass) shadeMarks(ink);
    if (build.line !== undefined && scale > 170) lateral(ink, chalk);
    if (build.shields) shields(ink);
    if (build.thorns) thorns(ink);
    chalk.print(c, css(PAPER, 0.42));
    ink.print(c, css(INK, coat.glass ? 0.7 : 0.88));
  }

  function put(
    ink: Ink,
    chalk: Ink,
    points: readonly Point[],
    x: number,
    v: number,
    width: number,
    profile: (t: number) => number,
  ): void {
    if (darkness(x, v) > 0.7) {
      chalk.line(points, (t) => width * 1.05 * profile(t));
      ink.line(
        points.map(([a, b]): Point => [a + cut.line * 0.9, b]),
        (t) => width * 1.2 * profile(t),
      );
    } else ink.line(points, (t) => width * profile(t));
  }

  function scales(ink: Ink, chalk: Ink, wanted: number): void {
    const deepest = Math.max(...STATIONS.map((x) => trunk.half(x / 100)));
    const most = Math.floor((deepest * 2 * scale) / 5.2);
    const count = Math.min(Math.round(wanted * 1.25), most);
    if (count < 5) return;
    const step = 168 / count;
    const size = ((deepest * 2) / count) * scale;
    const rich = size > 11;
    // The free edge of a scale: from rim to rim, and how far it reaches back.
    const bends = size > 24 ? 10 : size > 10 ? 6 : 4;
    const arch = Array.from({ length: bends + 1 }, (_, i) => {
      const a = ((i / bends) * 2 - 1) * 84 * RAD;
      return [Math.sin(a), Math.cos(a) ** 0.85] as const;
    });
    let x = gillAt * 0.62;
    for (let i = 0; x < 1.01; i++) {
      const wide = trunk.half(x) * step * RAD * 0.86;
      const first = -84 + (i % 2 ? step / 2 : 0);
      for (let turn = first; turn <= 84; turn += step) {
        const v = Math.sin(turn * RAD);
        if (x < headEnd(v) + 0.004) continue;
        const tone = toneAt(x, v);
        const flat = Math.cos(turn * RAD);
        const reach = wide * (0.72 + 0.38 * flat);
        const rim = arch.map(([q, out]) => trunk.at(x + reach * out, turn + (q * step) / 2));
        const width = lerp(cut.hair * 0.55, cut.line * 1.15, clamp(tone * 1.15, 0, 1));
        put(
          ink,
          chalk,
          rim,
          x,
          v,
          width,
          (t) => 0.4 + 0.75 * Math.sin(Math.PI * clamp(t * 0.8 + 0.18, 0, 1)),
        );
        if (!rich) continue;
        // Short strokes behind the edge of the scale: the shadow it casts on the next one.
        const strokes = 3 + Math.round(clamp(tone, 0, 1) * 3);
        for (let k = 0; k < strokes; k++) {
          const q = ((k + 0.5) / strokes) * 1.5 - 0.75;
          const from = x + reach * Math.sqrt(1 - q * q);
          const long =
            wide * (0.3 + 0.75 * clamp(tone, 0, 1)) * (0.75 + noise(i * 7.1 + k, turn) * 0.5);
          ink.line(
            [trunk.at(from, turn + (q * step) / 2), trunk.at(from + long, turn + (q * step) / 2.3)],
            tail(cut.hair * (0.6 + 0.6 * tone)),
          );
        }
      }
      x += wide;
    }
  }

  /** Lozenges in slanting rows, as hard as tiles. */
  function tiles(ink: Ink, chalk: Ink, wanted: number): void {
    const deepest = Math.max(...STATIONS.map((x) => trunk.half(x / 100)));
    const count = Math.min(wanted, Math.floor((deepest * 2 * scale) / 5));
    if (count < 4) return;
    const gap = ((deepest * 2) / count) * 1.35;
    for (const lean of [1, -1])
      for (let x = gillAt - 0.12; x < 1.1; x += lean > 0 ? gap : gap * 2) {
        const points: Point[] = [];
        for (let turn = -84; turn <= 84; turn += 7) {
          const px = x + (lean * (turn / 84) + 1) * deepest * (lean > 0 ? 0.55 : 1.15);
          points.push(trunk.at(clamp(px, 0, 1.01), turn));
        }
        ink.line(points, (_, px, y) => {
          const [, v] = at(px, y);
          return px < headEnd(v) + 0.004 || px > 1 ? 0 : cut.hair * (0.7 + 0.9 * toneAt(px, v));
        });
      }
    if (scale > 300) {
      for (let x = gillAt; x < 1; x += gap * 0.5)
        for (let turn = -78; turn <= 78; turn += 168 / count) {
          const v = Math.sin(turn * RAD);
          if (x < headEnd(v) + 0.01 || toneAt(x, v) < 0.3) continue;
          const j = noise(x * 90, turn) * gap * 0.4;
          put(
            ink,
            chalk,
            [trunk.at(x + j, turn), trunk.at(x + j + gap * 0.34, turn + 3)],
            x,
            v,
            cut.hair,
            swellAt,
          );
        }
    }
  }

  /** Two rows of upright plates that meet along the flank. */
  function armour(ink: Ink, chalk: Ink, wanted: number): void {
    const count = Math.min(wanted, Math.floor(scale / 5.4));
    const step = (1.01 - gillAt) / count;
    const rich = step * scale > 9;
    for (let i = 0; i <= count; i++) {
      const x = gillAt + i * step - 0.02;
      for (const side of [-1, 1]) {
        const points: Point[] = [];
        for (let k = 0; k <= 8; k++) {
          const turn = side * (3 + (k / 8) * 82);
          points.push(
            trunk.at(
              clamp(x + step * 0.9 * Math.sin((k / 8) * Math.PI * 0.62) - side * 0.002, 0, 1.01),
              turn,
            ),
          );
        }
        const from = points.findIndex((p) => p[0] > headEnd(at(...p)[1]) + 0.004);
        if (from < 0) continue;
        const seen = points.slice(from);
        const v = side * 0.5;
        put(
          ink,
          chalk,
          seen,
          x,
          v,
          cut.line * (0.85 + 0.35 * (side > 0 ? 1 : 0.4)),
          (t) => 0.55 + 0.6 * t,
        );
        if (!rich) continue;
        for (let k = 0; k < 9; k++) {
          const turn = side * (8 + k * 9.4);
          const vv = Math.sin(turn * RAD);
          const tone = toneAt(x, vv);
          const px = x + step * 0.9 * Math.sin((k / 8) * Math.PI * 0.62);
          if (px < headEnd(vv) + 0.006) continue;
          const long =
            step * (0.24 + 0.6 * clamp(tone, 0, 1)) * (0.7 + 0.6 * noise(i * 5.3, k * 3.7));
          ink.line(
            [trunk.at(px + cut.line, turn), trunk.at(px + long, turn + side * 2)],
            tail(cut.hair * (0.7 + tone * 0.5)),
          );
        }
      }
    }
    ink.line(
      Array.from({ length: 30 }, (_, i) => trunk.at(lerp(gillAt, 1, i / 29), 1)),
      (_, x) => (x < headEnd(0) + 0.006 ? 0 : cut.line * 0.9),
    );
  }

  /** Rows of plates, each with a keel that ends in a small thorn. */
  function plates(ink: Ink, chalk: Ink, wanted: number): void {
    const deepest = Math.max(...STATIONS.map((x) => trunk.half(x / 100)));
    const rows = Math.min(wanted, Math.max(2, Math.floor((deepest * 2 * scale) / 7)));
    const count = Math.min(25, Math.floor(scale / 5.6));
    const lane = 150 / rows;
    for (let row = 0; row < rows; row++) {
      const turn = -72 + (row + 0.5) * lane - 3;
      for (let i = 0; i <= count; i++) {
        const x = lerp(gillAt * 0.98, 1.005, (i + (row % 2) * 0.4) / count);
        const step = (1 - gillAt) / count;
        const v = Math.sin(turn * RAD);
        if (x < headEnd(v) + 0.004 || x > 1.005) continue;
        const tone = toneAt(x, v);
        const rim = [-1, -0.5, 0, 0.5, 1].map((q) =>
          trunk.at(x + step * (0.95 - Math.abs(q) * 0.5), turn + (q * lane) / 2),
        );
        put(
          ink,
          chalk,
          rim,
          x,
          v,
          lerp(cut.hair, cut.line * 1.25, tone),
          (t) => 0.55 + 0.6 * Math.sin(Math.PI * t),
        );
        put(
          ink,
          chalk,
          [trunk.at(x + step * 0.1, turn), trunk.at(x + step * 0.95, turn)],
          x,
          v,
          cut.line,
          (t) => 0.25 + t * 0.9,
        );
        if (step * scale > 13)
          for (let k = -2; k <= 2; k++) {
            if (!k) continue;
            ink.line(
              [
                trunk.at(x + step * 0.16, turn + k * lane * 0.17),
                trunk.at(x + step * (0.5 + 0.3 * tone), turn + k * lane * 0.15),
              ],
              tail(cut.hair * (0.6 + tone * 0.6)),
            );
          }
      }
    }
  }

  /** Bare skin: long lines that follow the body, and points. */
  function skin(ink: Ink, chalk: Ink, prickles: boolean): void {
    const lines = Math.min(17, Math.floor((trunk.half(0.35) * 2 * scale) / 5));
    if (!prickles)
      for (let i = 1; i < lines; i++) {
        const turn = -84 + (168 * i) / lines;
        const v = Math.sin(turn * RAD);
        const points = Array.from({ length: 48 }, (_, k): Point => {
          const x = lerp(gillAt * 0.7, 1.01, k / 47);
          return trunk.at(x, turn + (noise(x * 7, i * 3.1) - 0.5) * 5);
        });
        const place = (_: number, x: number) => {
          if (x < headEnd(v) + 0.006) return 0;
          const broken = ramp(0.36, 0.56, noise(x * 11 + i * 17, i * 5.7));
          return broken * (toneAt(x, v) * 1.25 - 0.16);
        };
        if (darkness(0.5, v) > 0.72) chalk.line(points, (t, x) => cut.hair * 1.1 * place(t, x));
        else ink.line(points, (t, x) => cut.line * place(t, x));
      }
    const points = Math.round(
      clamp(
        (scale * scale * trunk.half(0.4) * 2) / (prickles ? 42 : 190),
        0,
        prickles ? 2600 : 900,
      ),
    );
    for (let i = 0; i < points; i++) {
      const x = noiseAt(i, 1) * 1.0;
      const v = noiseAt(i, 2) * 2 - 1;
      if (x < headEnd(v) + 0.008 && !prickles) continue;
      if (x < 0.05) continue;
      const tone = toneAt(x, v) + 0.1;
      if (noiseAt(i, 3) > tone * 1.5) continue;
      const y = trunk.middle(x) + trunk.half(x) * v;
      const r = cut.hair * (0.55 + tone * 0.55);
      if (darkness(x, v) > 0.72) chalk.dot(x, y, r);
      else ink.dot(x, y, r);
    }
  }
  function noiseAt(i: number, k: number): number {
    const n = Math.sin((i + 1) * 12.9898 * k + seed * 0.0001 + k * 78.233) * 43758.5453;
    return n - Math.floor(n);
  }

  /** Strokes across the body from its edges inwards, which give it its roundness. */
  function contour(ink: Ink): void {
    if (scale < 90) return;
    const step = Math.max(3.1 * cut.px, 0.0052);
    for (let x = 0.03; x < 1; x += step) {
      const i = Math.round(x / step);
      const long = i % 3 === 0 ? 1 : i % 3 === 1 ? 0.55 : 0.78;
      for (const side of [-1, 1]) {
        const from = side * 89;
        const deep = (side > 0 ? 40 : 27) * long * (0.8 + 0.4 * noise(x * 40, side));
        const strength = side > 0 ? 1 : 0.72;
        const points = [0, 0.33, 0.66, 1].map((t) =>
          trunk.at(
            clamp(x + 0.016 * t * t * (side > 0 ? 1 : 0.8), 0, 1.01),
            from - side * deep * t,
          ),
        );
        ink.line(points, (t) => cut.hair * 1.15 * strength * (1 - t) ** 0.7);
      }
    }
  }

  /** Fine slanting lines in the dark parts of the pattern. */
  function shadeMarks(ink: Ink): void {
    const dark = coat.marks.filter(
      (m) => m.solid && lightness(m.colour) < 0.62 && lightness(m.colour) < lightness(coat.body),
    );
    if (scale < 170 || !dark.length) return;
    const step = Math.max(cut.px * 3.2, 0.0058);
    const lean = 0.42;
    const high = Math.max(...build.top) / 100;
    const low = Math.max(...build.bottom) / 100;
    const count = Math.ceil(Math.max(6, ((low + high) * scale) / 4));
    for (let x = -lean * (low + high); x < 1.02; x += step) {
      const points = Array.from({ length: count + 1 }, (_, k): Point => {
        const y = lerp(-high, low, k / count);
        return [x + (y + high) * lean, y];
      });
      ink.line(points, (_, px, y) => {
        if (px < 0.02 || px > 1.01) return 0;
        const [u, v] = at(px, y);
        if (Math.abs(v) > 0.97) return 0;
        let most = 0;
        for (const m of dark) most = Math.max(most, m.at(u, v));
        return cut.hair * 1.25 * ramp(0.45, 0.9, most);
      });
    }
  }

  function lateral(ink: Ink, chalk: Ink): void {
    const bow = build.line ?? 0;
    const step = Math.max(0.011, cut.px * 5);
    for (let x = gillAt + 0.015; x < 0.99; x += step) {
      const t = (x - gillAt) / (1 - gillAt);
      const v = -0.16 + 0.16 * t + bow * 0.5 * Math.sin(Math.PI * clamp(t * 1.15, 0, 1));
      const y = trunk.middle(x) + trunk.half(x) * v;
      const p: Point[] = [
        [x, y],
        [x + step * 0.6, trunk.middle(x + step * 0.6) + trunk.half(x + step * 0.6) * v],
      ];
      (darkness(x, v) > 0.7 ? chalk : ink).line(p, cut.line * 1.15);
    }
  }

  function bones(ink: Ink): void {
    const spine = Array.from({ length: 24 }, (_, i) => trunk.at(lerp(gillAt * 0.8, 1, i / 23), -6));
    ink.line(spine, cut.line * 1.1);
    for (let x = gillAt; x < 0.96; x += Math.max(0.021, cut.px * 5)) {
      ink.line([trunk.at(x, -6), trunk.at(x + 0.02, -38), trunk.at(x + 0.05, -66)], tail(cut.hair));
      ink.line(
        [trunk.at(x, -6), trunk.at(x + 0.02, 26), trunk.at(x + 0.05, x > 0.5 ? 60 : 44)],
        tail(cut.hair),
      );
    }
    // The bag of silver skin around the gut.
    c.fillStyle = css(mix(PAPER, [168, 182, 186], 0.4), 0.85);
    c.beginPath();
    c.ellipse(
      gillAt + 0.07,
      trunk.at(gillAt + 0.07, 26)[1],
      0.12,
      trunk.half(gillAt + 0.06) * 0.52,
      0.08,
      0,
      Math.PI * 2,
    );
    c.fill();
  }

  function shields(ink: Ink): void {
    for (const [turn, size, from, to] of [
      [-84, 0.036, gillAt - 0.01, 0.74],
      [-6, 0.017, gillAt, 0.98],
      [66, 0.024, gillAt + 0.02, 0.7],
    ])
      for (let x = from; x < to; x += size * (turn < -50 ? 1.12 : 1)) {
        const [cx, cy] = trunk.at(x, turn);
        const h = trunk.half(x) * (turn < -50 ? 0.34 : 0.2);
        const shape: Point[] = [
          [cx - size * 0.45, cy + h * 0.3],
          [cx, cy - h * 0.6],
          [cx + size * 0.55, cy - h * 0.1],
          [cx, cy + h * 0.8],
        ];
        c.fillStyle = css(mix(coat.marks.length ? coat.marks[0].colour : PAPER, PAPER, 0.4), 0.9);
        c.fill(trace(new Path2D(), shape));
        ink.line([...shape, shape[0]], cut.line * 0.9);
        ink.line([shape[0], shape[2]], cut.hair);
      }
  }

  function thorns(ink: Ink): void {
    const count = Math.min(build.thorns ?? 0, Math.floor(scale / 7));
    for (let i = 0; i < count; i++) {
      const x = lerp(gillAt + 0.02, 0.98, i / count);
      const h = trunk.half(x) * 0.5;
      const [cx, cy] = trunk.at(x, 2);
      ink.line(
        [
          [cx, cy - h * 0.55],
          [cx + 0.009, cy],
          [cx, cy + h * 0.55],
        ],
        cut.line,
      );
      ink.line(
        [
          [cx + 0.004, cy],
          [cx + 0.026, cy - 0.006],
        ],
        (t) => cut.line * 2 * (1 - t * 0.8),
      );
    }
  }

  function finlets(): void {
    const count = build.finlets ?? 0;
    const tall = finletHeight(build);
    const [from, to] =
      count === 3
        ? [0.34, 0.56]
        : build.skin === "tiles"
          ? [build.rows > 10 ? 0.34 : 0.5, 0.9]
          : [0.24, 0.6];
    const spiny = build.skin !== "tiles";
    const ink = new Ink(0);
    const shown = Math.min(count, Math.floor((scale * (to - from)) / 4));
    for (let i = 0; i < shown; i++) {
      const x = lerp(from, to, shown > 1 ? i / (shown - 1) : 0);
      const y = trunk.back(x) + 0.004;
      const tip: Point = [x + tall * 0.62, y - tall];
      if (spiny) {
        c.fillStyle = css(PAPER, 0.7);
        c.fill(trace(new Path2D(), [[x, y], tip, [x + tall * 0.7, y]]));
        ink.line([[x, y], tip], (t) => cut.line * 1.8 * (1 - t * 0.75));
        continue;
      }
      const sail: Point[] = curve(
        [[x, y], tip, [x + tall * 1.02, y - tall * 0.62], [x + tall * 0.94, y]],
        4,
      );
      const path = trace(new Path2D(), sail);
      c.fillStyle = css(PAPER, 0.75);
      c.fill(path);
      c.fillStyle = css(coat.fins.dorsal, 0.6);
      c.fill(path);
      ink.line(sail, cut.line * 0.8);
      ink.line([[x, y], tip], (t) => cut.line * 1.7 * (1 - t * 0.6));
      for (const s of [0.25, 0.5, 0.75])
        ink.line(
          [
            [x + tall * 0.25 * s, y - tall * s * 0.6],
            [x + tall * (0.72 + 0.2 * (1 - s)), y - tall * (s * 0.62 + 0.14)],
          ],
          tail(cut.hair),
        );
    }
    ink.print(c, css(INK, 0.92));
  }

  function outline(): void {
    const ink = new Ink(0);
    const line = trunk.outline;
    ink.line(line, (t, x, y) => {
      const below = y > trunk.middle(clamp(x, 0, 1));
      return (
        cut.outline *
        (below ? 1.12 : 0.82) *
        (0.82 + 0.36 * noise(t * 34, 5)) *
        ramp(-0.02, 0.05, Math.min(t, 1 - t) + 0.02)
      );
    });
    ink.print(c, css(INK, 0.96));
  }

  function head(): void {
    const ink = new Ink(cut.px * 0.15);
    const chalk = new Ink(cut.px * 0.2);
    const [mouth, drop] = [build.mouth[0] / 100, build.mouth[1] / 100];
    const nose = -build.top[0] / 100;
    const line = (points: readonly Point[], width: Parameters<Ink["line"]>[1]) => {
      const [x, y] = points[Math.floor(points.length / 2)];
      const place = at(clamp(x, 0, 1), y);
      if (darkness(...place) > 0.74) chalk.line(points, width);
      else ink.line(points, width);
    };
    // The gill cover: a firm edge, and a second one in front of it.
    const gill = Array.from({ length: 29 }, (_, i): Point => {
      const v = lerp(-0.62, 0.93, i / 28);
      const x = headEnd(v);
      return [x, trunk.middle(x) + trunk.half(x) * v];
    });
    const naked = build.skin === "bare" || build.skin === "prickles";
    if (build.skin !== "prickles") {
      line(
        gill,
        (t) => cut.outline * (0.5 + 0.55 * Math.sin(Math.PI * clamp(t * 0.85 + 0.1, 0, 1))),
      );
      if (scale > 200) {
        const inner = gill.slice(6, 26).map(([x, y]): Point => [x - gillAt * 0.05, y]);
        line(inner, swell(cut.hair * 0.9));
      }
      if (scale > 130 && !build.shields) {
        const front = Array.from({ length: 11 }, (_, i): Point => {
          const v = lerp(-0.12, 0.84, i / 10);
          const x = gillAt * (0.77 - 0.16 * v * v - 0.03);
          return [x, trunk.middle(x) + trunk.half(x) * v];
        });
        line(front, swell(cut.line * 0.95));
      }
    } else if (scale > 90) {
      // Puffers and frogfish breathe through a slit in front of the fin.
      const x = gillAt - 0.012;
      line(
        [
          [x, trunk.middle(x) - 0.03],
          [x - 0.008, trunk.middle(x)],
          [x + 0.002, trunk.middle(x) + 0.05],
        ],
        swell(cut.outline * 1.1),
      );
    }
    // Shade on the cheek and under the head, in lines that run with the bone.
    if (scale > 220) {
      const step = Math.max(cut.px * 3.4, 0.006);
      for (let x = 0.05; x < gillAt * 0.95; x += step) {
        const v0 = 0.95;
        const deep = 0.42 + 0.3 * noise(x * 60, 2);
        const points = [0, 0.5, 1].map((t): Point => {
          const px = x + 0.012 * t;
          return [px, trunk.middle(px) + trunk.half(px) * (v0 - deep * t)];
        });
        ink.line(points, tail(cut.hair * 0.95));
      }
      const [ex, ey] = [build.eye[0] / 100, -build.eye[1] / 100];
      for (let i = 0; i < 26; i++) {
        const a = lerp(-0.2, Math.PI * 0.86, i / 25);
        const r = fish.eye * (1.42 + 0.2 * noise(i * 3.3, 1));
        const long = fish.eye * (0.3 + 0.5 * noise(i * 1.7, 4));
        const p: Point = [ex + Math.cos(a) * r, ey + Math.sin(a) * r];
        if (p[0] < 0.015 || Math.abs(at(p[0], p[1])[1]) > 0.9) continue;
        ink.line(
          [p, [ex + Math.cos(a) * (r + long), ey + Math.sin(a) * (r + long)]],
          tail(cut.hair * 0.85),
        );
      }
    }
    if (scale > 200 && !naked)
      // Strokes on the gill cover, from its edge forwards.
      for (let v = -0.4; v < 0.92; v += Math.max(0.055, (cut.px * 3.6) / trunk.half(gillAt))) {
        const x = headEnd(v) - gillAt * 0.065;
        const long = gillAt * (0.1 + 0.16 * Math.abs(v) + 0.1 * noise(v * 40, 6));
        const points = [0, 0.5, 1].map((t): Point => {
          const px = x - long * t;
          return [px, trunk.middle(px) + trunk.half(px) * (v + 0.05 * t * t)];
        });
        ink.line(points, (t) => cut.hair * 0.95 * (1 - t * 0.9));
      }
    if (scale > 160) {
      // The crown and the snout are stippled, denser towards the edge.
      const dots = Math.round(clamp(scale * 0.62, 60, 640));
      for (let i = 0; i < dots; i++) {
        const [x, v] = [0.012 + noiseAt(i, 5) * gillAt * 0.95, 1.94 * noiseAt(i, 6) - 0.97];
        const y = trunk.middle(x) + trunk.half(x) * v;
        const near = Math.hypot(x - build.eye[0] / 100, y + build.eye[1] / 100) / fish.eye;
        const tone =
          0.12 + ramp(-0.15, -0.95, v) + 0.35 * ramp(0.2, 0.8, v) + 0.5 * ramp(0.05, 0, x);
        if (near < 1.4 || noiseAt(i, 7) > tone) continue;
        const r = cut.hair * (0.5 + 0.35 * noiseAt(i, 8));
        if (darkness(x, v) > 0.72) chalk.dot(x, y, r);
        else ink.dot(x, y, r);
      }
    }
    if (mouth && !build.beak) {
      const start: Point = [-0.002, nose];
      line(
        [start, [mouth * 0.5, nose + drop * 0.36], [mouth, nose + drop]],
        (t) => cut.outline * (1.08 - 0.62 * t),
      );
      if (mouth > 0.055 && scale > 90)
        line(
          [
            [mouth * 0.62, nose + drop * 0.2 - 0.008],
            [mouth * 1.02, nose + drop - 0.004],
            [mouth * 1.05, nose + drop + 0.012],
          ],
          swell(cut.line),
        );
      if (build.teeth && scale > 140)
        for (let x = 0.006; x < mouth; x += Math.max(0.008, cut.px * 4)) {
          const y = nose + (drop * x) / mouth;
          ink.line(
            [
              [x, y],
              [x + 0.002, y + 0.008],
            ],
            tail(cut.line * 1.2),
          );
          ink.line(
            [
              [x + 0.004, y],
              [x + 0.005, y - 0.008],
            ],
            tail(cut.line * 1.2),
          );
        }
    }
    if (build.beak) {
      c.fillStyle = css(PAPER);
      const beak = trace(
        new Path2D(),
        curve(
          [
            [0.012, nose - 0.022],
            [-0.012, nose - 0.012],
            [-0.014, nose + 0.012],
            [0.012, nose + 0.022],
          ],
          5,
        ),
      );
      c.fill(beak);
      ink.line(
        curve(
          [
            [0.012, nose - 0.022],
            [-0.012, nose - 0.012],
            [-0.014, nose + 0.012],
            [0.012, nose + 0.022],
          ],
          5,
        ),
        cut.line,
      );
      ink.line(
        [
          [-0.014, nose],
          [0.02, nose + 0.002],
        ],
        cut.outline,
      );
      ink.line(
        curve(
          [
            [0.02, nose - 0.036],
            [0.028, nose],
            [0.02, nose + 0.036],
          ],
          5,
        ),
        swell(cut.line),
      );
    }
    if (build.sucker) {
      const y = trunk.belly(0.05);
      ink.line(
        curve(
          [
            [0.01, y - 0.012],
            [0.035, y + 0.008],
            [0.075, y + 0.008],
            [0.1, y - 0.004],
          ],
          5,
        ),
        cut.outline,
      );
    }
    if (scale > 150 && !build.beak) {
      const x = build.eye[0] / 100 - fish.eye * 1.9;
      const y = -build.eye[1] / 100 - fish.eye * 0.1;
      if (x > 0.012) {
        ink.dot(x, y, cut.line * 0.95);
        ink.dot(x - cut.line * 3.4, y + cut.line * 0.8, cut.line * 0.8);
      }
    }
    if (build.bristles) {
      const count = clamp(Math.round(scale / 16), 5, 17);
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const x = lerp(0.012, 0.115, t);
        const y = trunk.back(x) + 0.008;
        const long = 0.03 + 0.036 * Math.sin(Math.PI * t) + 0.01 * noise(i * 3.1, 8);
        const tip: Point = [x - long * lerp(0.9, 0.2, t), y - long * lerp(0.55, 1, t)];
        c.strokeStyle = css(mix(coat.body, PAPER, 0.5));
        c.lineWidth = Math.max(cut.px * 1.6, 0.0052);
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x - long * 0.1, y - long * 0.6, tip[0], tip[1]);
        c.stroke();
        ink.line(
          [
            [x + 0.002, y],
            [x - long * 0.1 + 0.002, y - long * 0.6],
            [tip[0] + 0.002, tip[1]],
          ],
          cut.hair,
        );
      }
    }
    chalk.print(c, css(PAPER, 0.6));
    ink.print(c, css(INK, 0.94));
    eye();
  }

  function eye(): void {
    const [x, y] = [build.eye[0] / 100, -build.eye[1] / 100];
    const r = Math.max(fish.eye, cut.px * 1.5);
    const ring = (radius: number, colour: string) => {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(x, y, radius, 0, Math.PI * 2);
      c.fill();
    };
    const small = r * scale < 3.4;
    ring(r * 1.12, css(mix(wash(x, at(x, y)[1]), PAPER, 0.35)));
    ring(r, css(small ? mix(coat.iris, INK, 0.25) : coat.iris));
    if (!small) {
      const shade = c.createLinearGradient(x, y - r, x, y + r);
      shade.addColorStop(0, css(INK, 0.5));
      shade.addColorStop(0.45, css(INK, 0));
      ring(r, "rgb(0 0 0 / 0)");
      c.fillStyle = shade;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    const ink = new Ink(0);
    if (r * scale > 9)
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * Math.PI * 2;
        const [ca, sa] = [Math.cos(a), Math.sin(a)];
        const from = 0.62 + 0.06 * noise(i * 2.7, 2);
        const to = 0.8 + 0.18 * noise(i * 4.1, 7);
        ink.line(
          [
            [x + ca * r * from, y + sa * r * from],
            [x + ca * r * to, y + sa * r * to],
          ],
          tail(cut.hair * 0.9),
        );
      }
    const circle = Array.from({ length: 33 }, (_, i): Point => {
      const a = (i / 32) * Math.PI * 2 - Math.PI / 2;
      return [x + Math.cos(a) * r, y + Math.sin(a) * r];
    });
    ink.line(circle, (t) => cut.line * (0.95 + 0.75 * Math.cos(t * Math.PI * 2)) + cut.hair * 0.5);
    if (r * scale > 7)
      ink.line(
        Array.from({ length: 17 }, (_, i): Point => {
          const a = Math.PI * (1.06 + (i / 16) * 0.88);
          return [x + Math.cos(a) * r * 1.24, y + Math.sin(a) * r * 1.24];
        }),
        swell(cut.line * 0.9),
      );
    ink.dot(x, y, r * (small ? 0.66 : 0.56));
    ink.print(c, css(INK));
    if (r * scale > 2.4) {
      c.fillStyle = css(PAPER);
      c.beginPath();
      c.ellipse(x - r * 0.2, y - r * 0.22, r * 0.17, r * 0.13, -0.6, 0, Math.PI * 2);
      c.fill();
    }
  }

  function barbels(): void {
    const tint = mix(coat.body, PAPER, 0.5);
    for (const { points, width } of fish.threads) {
      const pale = new Ink(0);
      const wide = Math.max(width, cut.px * 1.3);
      pale.line(points, (t) => wide * (1 - t * 0.62));
      pale.print(c, css(tint));
      if (scale < 160) continue;
      const ink = new Ink(cut.px * 0.12);
      ink.line(
        points.map(([x, y]): Point => [x, y + wide * 0.34]),
        (t) => cut.line * 0.9 * (1 - t * 0.75),
      );
      ink.print(c, css(INK, 0.9));
    }
  }
}

/** The plate of a fish. */
export function fishPlate(species: Subject): Plate {
  const fish = plan(species);
  return { box: fish.box, print: (c, scale) => print(c, fish, scale) };
}
