import type { Species } from "../../../data/schema";

/**
 * How fish are built, seen from the side with the head to the left. All measures are percent of the length from
 * the snout to the root of the tail fin.
 */

/** Where the heights of back and belly are given. */
export const STATIONS = [0, 1.5, 5, 11, 19, 29, 41, 55, 71, 86, 100] as const;

export type Skin =
  /** Overlapping scales in `rows` rows from back to belly. */
  | "scales"
  /** Lozenges like tiles: gars and bichirs. */
  | "tiles"
  /** Two rows of upright plates: corydoras and their kin. */
  | "armour"
  /** Rows of keeled plates: plecos and whiptails. */
  | "plates"
  /** Bare or with scales too fine to see. */
  | "bare"
  /** Bare with small prickles. */
  | "prickles";

export interface Fin {
  /** Where it stands on the back or belly. */
  from: number;
  to: number;
  /** Length of its rays, evenly from the first to the last. */
  rays: readonly number[];
  /** How far the first and last ray lean back, degrees from upright. */
  lean: readonly [number, number];
  count: number;
  /** How many of them are hard spines. */
  spines: number;
}

export interface TailFin {
  /** Length of its rays from the upper to the lower edge. */
  rays: readonly number[];
  /** Degrees between the middle and an outer ray. */
  spread: number;
  count: number;
}

export interface SideFin {
  x: number;
  /** Below the middle line. Only for the fin behind the gills. */
  y: number;
  length: number;
  /** Degrees below the horizontal. */
  angle: number;
  spread: number;
  count: number;
  /** Drawn out into a thread this long. */
  thread?: number;
}

export interface Barbel {
  x: number;
  y: number;
  length: number;
  /** Degrees: 0 forwards, 90 down, 180 back. Negative points up. */
  angle: number;
  /** Degrees it turns on the way. */
  bend: number;
}

export interface Build {
  /** Height above and depth below the middle line at each station. The first value is the tip of the snout. */
  top: readonly number[];
  bottom: readonly number[];
  /** Place and radius. */
  eye: readonly [x: number, y: number, r: number];
  gill: number;
  /** How far the mouth reaches back, and how far it drops on the way. */
  mouth: readonly [number, number];
  skin: Skin;
  rows: number;
  dorsal?: Fin;
  dorsal2?: Fin;
  anal?: Fin;
  /** The small fin without rays before the tail: place, length, height. */
  adipose?: readonly [number, number, number];
  pelvic?: SideFin;
  pectoral?: SideFin;
  tail?: TailFin;
  barbels?: readonly Barbel[];
  /** How high the lateral line arches, 0 straight. Without it there is none to see. */
  line?: number;
  /** Small fins in a row along the back. */
  finlets?: number;
  /** A row of thorns along the flank. */
  thorns?: number;
  /** Rows of large shields on bare skin. */
  shields?: boolean;
  /** Teeth along the jaws. */
  teeth?: boolean;
  /** Sucking mouth under the head. */
  sucker?: boolean;
  /** Beak of two teeth. */
  beak?: boolean;
  /** Bristles on the snout. */
  bristles?: boolean;
  /** How much long fins in the data lengthen these: 1 all of it, 0 nothing. */
  flows?: number;
}

const fin = (
  from: number,
  to: number,
  rays: readonly number[],
  lean: readonly [number, number],
  count: number,
  spines = 0,
): Fin => ({ from, to, rays, lean, count, spines });

const side = (
  x: number,
  y: number,
  length: number,
  angle: number,
  spread: number,
  count: number,
  thread?: number,
): SideFin => ({ x, y, length, angle, spread, count, thread });

const barbel = (x: number, y: number, length: number, angle: number, bend: number): Barbel => ({
  x,
  y,
  length,
  angle,
  bend,
});

const forked = (length: number, cut = 0.45, spread = 33, count = 20): TailFin => ({
  rays: [1, 0.98, 0.8, cut, 0.8, 0.98, 1].map((k) => k * length),
  spread,
  count,
});
const fan = (length: number, spread = 30, count = 18): TailFin => ({
  rays: [0.82, 0.95, 1, 1.02, 1, 0.95, 0.82].map((k) => k * length),
  spread,
  count,
});
const cut = (length: number, spread = 27, count = 18): TailFin => ({
  rays: [1, 0.96, 0.92, 0.9, 0.92, 0.96, 1].map((k) => k * length),
  spread,
  count,
});
const point = (length: number, spread = 24, count = 16): TailFin => ({
  rays: [0.5, 0.72, 0.92, 1.12, 0.92, 0.72, 0.5].map((k) => k * length),
  spread,
  count,
});

/** The same build with other proportions: `depth` scales the trunk, but not the root of the tail. */
function like(build: Build, change: Partial<Build> & { depth?: number }): Build {
  const { depth = 1, ...rest } = change;
  const scaled = (side: readonly number[]) =>
    side.map((v, i) => (i === 0 || i >= 9 ? v : v * (1 + (depth - 1) * (i === 8 ? 0.6 : 1))));
  return { ...build, top: scaled(build.top), bottom: scaled(build.bottom), ...rest };
}

const TETRA: Build = {
  top: [0.5, 3, 6.6, 10.8, 14.8, 17.6, 18, 15, 10, 6, 5.4],
  bottom: [-0.5, 2.2, 5.6, 9.6, 13.4, 16.2, 16.8, 13.4, 7.4, 5, 5.4],
  eye: [9.5, 2.6, 4.4],
  gill: 25,
  mouth: [5, 2.4],
  skin: "scales",
  rows: 11,
  dorsal: fin(45, 58, [19, 21, 14, 8], [16, 52], 11),
  anal: fin(58, 86, [14, 11, 7, 5], [18, 44], 24),
  adipose: [84, 6, 5],
  pelvic: side(46, 0, 14, 62, 26, 8),
  pectoral: side(27, 5.5, 16, 22, 26, 11),
  tail: forked(27),
  line: 0.4,
};
const SLIM_TETRA = like(TETRA, {
  depth: 0.72,
  eye: [8.6, 1.8, 3.9],
  gill: 23,
  rows: 8,
  dorsal: fin(46, 58, [15, 17, 11, 6], [18, 54], 10),
  anal: fin(60, 82, [11, 9, 6, 4], [20, 46], 18),
  pelvic: side(47, 0, 11, 62, 26, 8),
  tail: forked(25),
});
const DEEP_TETRA = like(TETRA, {
  depth: 1.36,
  eye: [10, 3, 4.6],
  rows: 13,
  dorsal: fin(44, 57, [24, 25, 16, 9], [12, 50], 12),
  anal: fin(54, 88, [20, 15, 9, 6], [22, 46], 30),
  line: 0.3,
});
/** Penguin tetras stand head up, darters lie on the sand, but both are long and slim. */
const DARTER = like(SLIM_TETRA, {
  depth: 0.92,
  bottom: [-0.5, 1.6, 3.8, 6, 7.6, 8.4, 8.6, 7.6, 5.6, 4.4, 4.6],
  dorsal: fin(38, 56, [15, 16, 12, 8], [14, 46], 12),
  anal: fin(70, 80, [9, 8, 5], [24, 46], 9),
  pectoral: side(25, 5.4, 18, 34, 34, 11),
});
const DISC: Build = {
  top: [1, 5, 11, 18.5, 26, 31.5, 33, 27.5, 16.5, 8, 7.2],
  bottom: [-1, 4.4, 10.5, 18.5, 26.5, 32, 33, 26.5, 14, 7.2, 7.2],
  eye: [11.5, 2.4, 4.2],
  gill: 26,
  mouth: [4.4, 1.6],
  skin: "scales",
  rows: 20,
  dorsal: fin(47, 63, [23, 20, 13, 8], [14, 46], 17),
  anal: fin(58, 90, [18, 13, 8, 5], [16, 38], 34),
  adipose: [82, 7, 4],
  pelvic: side(47, 0, 9, 60, 26, 8),
  pectoral: side(28, 10, 15, 28, 28, 13),
  tail: forked(24, 0.62, 36),
  line: 0.35,
};
const PIRANHA = like(DISC, {
  top: [-4, 4.5, 13, 21, 27, 30.5, 30, 24, 15, 7.4, 6.6],
  bottom: [4, 9, 13.5, 19, 25, 29.5, 30.5, 25, 14, 7, 6.6],
  eye: [12, 3.6, 3.2],
  mouth: [9, -1],
  teeth: true,
  tail: cut(23, 34),
});
const HATCHET: Build = {
  top: [6, 7.6, 9, 10.4, 11.6, 12, 11.6, 10.4, 7.8, 5.4, 5],
  bottom: [-6, -1.5, 9, 23, 33, 37.5, 35, 24, 11.5, 5.6, 5],
  eye: [9.5, 3.4, 4.8],
  gill: 23,
  mouth: [4, -2.4],
  skin: "scales",
  rows: 12,
  dorsal: fin(63, 76, [17, 14, 8], [20, 48], 10),
  anal: fin(48, 88, [15, 11, 7, 5], [28, 44], 30),
  adipose: [87, 5, 3.6],
  pelvic: side(42, 0, 6, 70, 22, 5),
  pectoral: side(25, -2, 40, -20, 15, 11),
  tail: forked(25, 0.5),
};
const PENCIL: Build = {
  top: [0, 2, 4.6, 6.8, 8.4, 9.2, 9.4, 8.8, 7, 5.2, 4.8],
  bottom: [0, 1.6, 3.8, 6, 7.8, 9, 9.4, 8.6, 6.4, 4.8, 4.8],
  eye: [8.4, 1.2, 3.1],
  gill: 21,
  mouth: [3, 0.6],
  skin: "scales",
  rows: 6,
  dorsal: fin(48, 58, [15, 14, 9], [18, 46], 9),
  anal: fin(72, 82, [11, 9, 5], [26, 46], 10),
  adipose: [87, 4.6, 3.4],
  pelvic: side(48, 0, 11, 58, 24, 7),
  pectoral: side(23, 3.6, 13, 24, 24, 10),
  tail: forked(22, 0.5, 30),
};
/** Leporinus, headstanders, hemiodus. */
const HEADSTANDER = like(PENCIL, {
  depth: 1.5,
  eye: [10.4, 2, 2.8],
  rows: 9,
  dorsal: fin(42, 56, [20, 19, 12, 8], [16, 46], 12),
  line: 0.1,
});
const PROCHILODUS = like(TETRA, {
  top: [0, 3.4, 7.6, 12.4, 17.4, 21.4, 22, 18, 11.6, 7.2, 6.6],
  bottom: [0, 3, 6.4, 10, 13.4, 16, 16.6, 14.4, 9.4, 6.6, 6.6],
  eye: [10.4, 1.4, 2.7],
  rows: 16,
  dorsal: fin(40, 54, [24, 22, 14, 9], [12, 44], 12),
  anal: fin(74, 86, [14, 11, 6], [22, 42], 11),
  tail: forked(27, 0.4, 36),
  mouth: [3, 1],
  line: 0.1,
});

const RASBORA: Build = {
  top: [0.6, 2.6, 5.2, 8, 10.4, 12, 12.4, 11, 8, 5.4, 4.8],
  bottom: [-0.6, 2, 5, 8, 10.8, 12.8, 13.2, 11.2, 7.4, 5, 4.8],
  eye: [8.8, 1.6, 3.5],
  gill: 23,
  mouth: [4.6, 1.6],
  skin: "scales",
  rows: 8,
  dorsal: fin(50, 60, [18, 17, 11], [18, 48], 9),
  anal: fin(66, 77, [13, 11, 7], [22, 46], 8),
  pelvic: side(46, 0, 12, 58, 24, 8),
  pectoral: side(25, 5.6, 16, 22, 24, 12),
  tail: forked(27, 0.4),
  line: 0.8,
};
const DEEP_RASBORA = like(RASBORA, { depth: 1.45, eye: [10, 1.8, 3.9], rows: 9 });
const DANIO = like(RASBORA, {
  depth: 0.94,
  dorsal: fin(56, 67, [15, 15, 11], [20, 48], 9),
  anal: fin(60, 82, [14, 12, 8, 5], [22, 46], 15),
  barbels: [barbel(2.6, 1.4, 6, 125, 24)],
  line: 0.9,
});
const DEEP_DANIO = like(DANIO, { depth: 1.45, rows: 10, eye: [9.4, 2.2, 3.4] });
const MINNOW = like(RASBORA, {
  depth: 0.96,
  rows: 12,
  dorsal: fin(46, 58, [15, 14, 10], [16, 44], 9),
  anal: fin(64, 75, [12, 11, 7], [22, 44], 9),
  tail: forked(23, 0.6),
});
const BITTERLING = like(RASBORA, {
  depth: 1.7,
  rows: 13,
  dorsal: fin(44, 66, [15, 16, 13, 9], [14, 40], 13),
  anal: fin(56, 74, [14, 13, 9], [18, 40], 12),
  tail: forked(24, 0.55),
});

const BARB: Build = {
  top: [0, 3, 7.4, 13, 18.4, 22.6, 23.2, 18.8, 12, 7.8, 7.2],
  bottom: [0, 2.8, 6.4, 10.6, 14.4, 17.2, 17.8, 15.2, 10, 7.2, 7.2],
  eye: [10.4, 2.4, 3.6],
  gill: 25,
  mouth: [4.2, 2],
  skin: "scales",
  rows: 10,
  dorsal: fin(43, 59, [21, 19, 13, 8], [14, 46], 11, 2),
  anal: fin(70, 81, [15, 13, 8], [20, 44], 8),
  pelvic: side(46, 0, 15, 58, 24, 9),
  pectoral: side(27, 7, 16, 24, 24, 13),
  tail: forked(27, 0.42),
  barbels: [barbel(3, 2.2, 5, 130, 20)],
  line: 0.4,
};
const SLIM_BARB = like(BARB, { depth: 0.76, rows: 8, eye: [9.4, 1.8, 3.3] });
const TINFOIL = like(BARB, {
  depth: 1.3,
  rows: 16,
  eye: [9.6, 2.6, 2.6],
  dorsal: fin(42, 58, [26, 20, 12, 9], [10, 44], 11, 2),
  tail: forked(33, 0.34, 34),
  barbels: [],
});
const TORPEDO = like(BARB, {
  depth: 0.66,
  rows: 8,
  eye: [9.4, 1.6, 2.8],
  dorsal: fin(43, 56, [19, 16, 9], [16, 46], 10, 1),
  tail: forked(27, 0.36, 32),
  barbels: [],
  line: 0.2,
});
const SHARK: Build = {
  top: [0.4, 3.4, 6.8, 10, 12.8, 14.8, 15.2, 13, 9.6, 7, 6.6],
  bottom: [-0.4, 1.6, 3.4, 5.4, 7.2, 8.6, 9.2, 8.8, 7.4, 6.2, 6.6],
  eye: [11.4, 3.4, 2.7],
  gill: 23,
  mouth: [3.4, 2.4],
  skin: "scales",
  rows: 10,
  dorsal: fin(38, 54, [24, 21, 13, 8], [12, 46], 13),
  anal: fin(72, 81, [13, 11, 7], [24, 46], 8),
  pelvic: side(47, 0, 14, 46, 24, 9),
  pectoral: side(24, 5.6, 17, 26, 26, 14),
  tail: forked(27, 0.42),
  barbels: [barbel(1.6, 1.4, 5, 105, 34)],
  line: 0,
};
const GARRA = like(SHARK, {
  top: [-1.6, 4.4, 8, 10.6, 12.4, 13.6, 13.6, 11.8, 9.2, 7.2, 6.8],
  bottom: [1.6, 3.2, 4.4, 5.6, 6.8, 7.8, 8.4, 8.2, 7.2, 6.4, 6.8],
  eye: [13, 5.2, 2.5],
  dorsal: fin(40, 54, [19, 17, 11, 8], [14, 44], 11),
  tail: forked(23, 0.6),
  mouth: [3.4, 1],
});

const GOLDFISH: Build = {
  top: [0, 3.6, 8, 13.6, 19, 22.4, 22.8, 19.4, 13, 8.8, 8.2],
  bottom: [0, 3.4, 7.2, 11.8, 15.8, 18.8, 19.8, 17.8, 12.4, 8.2, 8.2],
  eye: [10.6, 2.2, 3],
  gill: 27,
  mouth: [3.6, 1.6],
  skin: "scales",
  rows: 11,
  dorsal: fin(38, 72, [20, 18, 15, 12, 8], [12, 44], 19, 1),
  anal: fin(74, 84, [14, 12, 8], [20, 44], 8),
  pelvic: side(45, 0, 16, 54, 26, 9),
  pectoral: side(27, 9, 16, 30, 26, 14),
  tail: forked(31, 0.42, 36, 24),
  line: 0.1,
  flows: 1,
};
const FANCY = like(GOLDFISH, {
  top: [0, 5, 11, 18, 26, 33, 35, 30, 19, 10.6, 9],
  bottom: [0, 4.6, 11, 19, 27, 33.5, 35, 31, 20, 10, 8.4],
  eye: [11.5, 2.4, 3.4],
  tail: forked(38, 0.55, 44, 28),
});
const BUBBLE = like(GOLDFISH, { depth: 1.1, eye: [11, 7, 4.6], dorsal: undefined });
const LIONHEAD = like(FANCY, { depth: 0.94, dorsal: undefined, eye: [12.5, 3, 2.4] });
const TELESCOPE = like(FANCY, { eye: [10, 4, 6] });
const KOI = like(GOLDFISH, {
  depth: 0.74,
  eye: [9.4, 2, 1.7],
  rows: 13,
  dorsal: fin(39, 73, [16, 13, 11, 9, 6], [14, 44], 20, 1),
  tail: forked(25, 0.45, 32, 24),
  barbels: [barbel(3.4, 3, 6, 118, 24), barbel(1.8, 2.2, 3.4, 100, 24)],
});
const TENCH = like(KOI, {
  depth: 1.12,
  rows: 22,
  dorsal: fin(45, 60, [18, 18, 15, 11], [12, 38], 12),
  tail: cut(23, 28),
  barbels: [barbel(3, 3, 4, 120, 20)],
});
const ORFE = like(KOI, {
  depth: 1.02,
  dorsal: fin(47, 59, [19, 17, 11], [14, 44], 11),
  anal: fin(68, 82, [15, 12, 8], [20, 44], 12),
  barbels: [],
});

const LIVEBEARER: Build = {
  top: [2.4, 4, 5.8, 8.2, 11, 13.4, 14.6, 14, 11.6, 9.8, 9.4],
  bottom: [-2.4, 0.8, 5, 9.4, 13, 15.8, 16.4, 14, 11, 9.4, 9.4],
  eye: [8.6, 2.6, 4],
  gill: 24,
  mouth: [2.6, -0.6],
  skin: "scales",
  rows: 8,
  dorsal: fin(51, 66, [18, 20, 18, 12], [14, 40], 11),
  anal: fin(58, 65, [15, 11, 6], [30, 48], 6),
  pelvic: side(42, 0, 11, 56, 22, 6),
  pectoral: side(26, 2.4, 16, 12, 28, 13),
  tail: fan(28, 30),
  flows: 0.6,
};
const SLIM_LIVEBEARER = like(LIVEBEARER, { depth: 0.8, rows: 7 });
const GUPPY = like(SLIM_LIVEBEARER, { tail: fan(38, 40, 24), flows: 1 });
const SAILFIN = like(LIVEBEARER, {
  dorsal: fin(30, 68, [28, 33, 34, 32, 24], [6, 32], 17),
  flows: 0.2,
});
const SWORDTAIL = like(SLIM_LIVEBEARER, {
  tail: { rays: [22, 24, 25, 25, 25, 27, 62], spread: 27, count: 20 },
  flows: 0,
});
const SPLITFIN = like(LIVEBEARER, {
  depth: 1.16,
  rows: 11,
  dorsal: fin(56, 74, [16, 17, 15, 11], [16, 38], 14),
  anal: fin(60, 74, [13, 13, 9], [20, 40], 12),
  tail: cut(23, 28),
});
const HALFBEAK: Build = {
  top: [0, 0.6, 1.2, 2.4, 4.6, 5.8, 6.4, 6.6, 6, 4.8, 4.4],
  bottom: [0, 0.8, 1.6, 2.6, 4.4, 5.8, 6.6, 7, 6.2, 4.6, 4.4],
  eye: [20, 1.6, 1.9],
  gill: 29,
  mouth: [16, 0.4],
  skin: "scales",
  rows: 6,
  dorsal: fin(70, 88, [8, 8, 7, 5], [22, 44], 12),
  anal: fin(68, 86, [9, 9, 7, 5], [22, 44], 13),
  pelvic: side(58, 0, 7, 40, 20, 6),
  pectoral: side(30, 1, 11, 14, 24, 10),
  tail: fan(18, 26, 14),
  flows: 0.5,
};
const NEEDLE = like(HALFBEAK, {
  top: [0, 0.6, 1, 1.6, 3, 4.6, 5.2, 5.4, 4.8, 3.6, 3.4],
  bottom: [0, 0.6, 1, 1.6, 2.8, 4.4, 5, 5.2, 4.8, 3.4, 3.4],
  eye: [25, 1.4, 1.5],
  gill: 33,
  mouth: [22, 0.2],
  rows: 9,
  teeth: true,
  dorsal: fin(74, 89, [10, 8, 5], [22, 42], 15),
  anal: fin(73, 89, [10, 8, 5], [22, 42], 16),
  tail: cut(14, 28),
});

const KILLI: Build = {
  top: [3.4, 4.4, 5.6, 7, 8.4, 9.6, 10.2, 10, 9, 7.8, 7.4],
  bottom: [-3.4, -0.4, 4, 8, 10.4, 11.6, 11.8, 11, 9.2, 7.8, 7.4],
  eye: [8.6, 2.4, 3.6],
  gill: 24,
  mouth: [4, -1.6],
  skin: "scales",
  rows: 8,
  dorsal: fin(64, 80, [15, 16, 14, 10], [20, 42], 12),
  anal: fin(58, 80, [14, 15, 14, 10], [18, 40], 15),
  pelvic: side(48, 0, 8, 50, 20, 6),
  pectoral: side(26, 3.6, 14, 18, 30, 14),
  tail: fan(26, 28),
  flows: 0.6,
};
const LYRETAIL = like(KILLI, {
  dorsal: fin(56, 76, [14, 16, 18, 20], [22, 50], 13),
  anal: fin(54, 78, [14, 15, 16, 20], [22, 52], 16),
  tail: { rays: [44, 33, 26, 25, 26, 33, 44], spread: 24, count: 20 },
  flows: 0.2,
});
const NOTHO = like(KILLI, {
  depth: 1.36,
  dorsal: fin(52, 78, [15, 17, 16, 11], [16, 38], 17),
  anal: fin(52, 78, [15, 17, 16, 11], [16, 38], 17),
});
const RICEFISH = like(KILLI, {
  depth: 0.92,
  rows: 7,
  eye: [9, 2, 4.2],
  dorsal: fin(76, 84, [10, 9, 6], [28, 46], 6),
  anal: fin(56, 86, [12, 11, 9, 6], [20, 42], 20),
  tail: cut(22, 24),
});
const LAMPEYE = like(KILLI, {
  eye: [9.4, 2, 4.4],
  dorsal: fin(62, 74, [12, 12, 8], [22, 44], 9),
  anal: fin(56, 78, [14, 13, 10, 7], [20, 42], 15),
});
const FLAGFISH = like(NOTHO, { depth: 1.14, dorsal: fin(42, 74, [13, 15, 15, 11], [14, 38], 17) });

const BETTA: Build = {
  top: [1.6, 4.2, 7.4, 10.2, 12.2, 13.2, 13.4, 12.8, 11.2, 9.4, 8.8],
  bottom: [-1.6, 1.6, 5.2, 8.6, 11.4, 13, 13.2, 12.4, 10.8, 9.2, 8.8],
  eye: [9.2, 2.8, 2.9],
  gill: 27,
  mouth: [5, -1],
  skin: "scales",
  rows: 9,
  dorsal: fin(56, 72, [17, 21, 22, 16], [14, 44], 11),
  anal: fin(42, 95, [10, 13, 16, 19, 22], [22, 48], 27),
  pelvic: side(29, 0, 24, 62, 10, 5),
  pectoral: side(28, 3.6, 15, 12, 30, 12),
  tail: point(29, 34, 18),
  flows: 1,
};
const FLOWING_BETTA = like(BETTA, {
  dorsal: fin(48, 76, [26, 36, 44, 46], [4, 44], 14),
  anal: fin(36, 97, [18, 28, 36, 42, 48], [16, 40], 30),
  tail: fan(56, 72, 34),
  flows: 0,
});
const GOURAMI: Build = {
  top: [3.4, 6, 9.6, 14, 18.6, 22, 23, 20.6, 15.4, 10, 8.4],
  bottom: [-3.4, 0.6, 5.6, 12, 18, 22.4, 23.6, 21.4, 16, 10, 8.4],
  eye: [9.8, 3.4, 3.4],
  gill: 26,
  mouth: [4, -1.4],
  skin: "scales",
  rows: 13,
  dorsal: fin(46, 63, [11, 16, 20, 18], [12, 48], 14, 6),
  anal: fin(32, 95, [6, 9, 12, 14, 14], [18, 44], 38, 10),
  pelvic: side(27, 0, 8, 62, 10, 3, 52),
  pectoral: side(28, 4, 17, 14, 26, 11),
  tail: cut(23, 27),
  line: 0.4,
  flows: 0.7,
};
/** Dwarf, honey, banded gourami: the dorsal fin runs over most of the back. */
const LONG_FIN_GOURAMI = like(GOURAMI, {
  dorsal: fin(32, 92, [6, 9, 12, 14, 15], [16, 48], 26, 14),
});
const PARADISE = like(GOURAMI, {
  depth: 0.7,
  dorsal: fin(34, 82, [6, 9, 13, 20, 24], [18, 52], 20, 13),
  anal: fin(34, 90, [6, 9, 13, 20, 24], [18, 52], 30, 16),
  pelvic: side(28, 0, 17, 56, 14, 6, 12),
  tail: forked(33, 0.55, 30),
  flows: 0.6,
});
const CROAKER = like(PARADISE, {
  dorsal: fin(52, 66, [14, 18, 16], [16, 48], 9, 2),
  tail: point(28, 26),
  pelvic: side(28, 0, 10, 60, 12, 4, 26),
});
const LICORICE = like(PARADISE, {
  depth: 0.82,
  dorsal: fin(38, 84, [8, 11, 13, 13], [16, 46], 18, 11),
  anal: fin(42, 88, [8, 11, 13, 13], [16, 46], 20, 10),
  tail: fan(26, 26),
  pelvic: side(29, 0, 12, 60, 12, 5, 10),
});
const CHOCOLATE = like(GOURAMI, {
  depth: 0.92,
  top: [-1, 2.6, 7, 12.6, 17.4, 20.6, 21.4, 19.4, 14, 8.4, 6.6],
  dorsal: fin(40, 82, [8, 11, 14, 13], [16, 46], 20, 9),
  anal: fin(42, 90, [8, 11, 12, 12], [16, 44], 26, 8),
  pelvic: side(28, 0, 15, 58, 14, 5, 8),
  mouth: [4, 0.6],
});
const CTENOPOMA = like(GOURAMI, {
  depth: 0.92,
  dorsal: fin(28, 88, [7, 11, 12, 13, 15], [14, 46], 27, 16),
  anal: fin(56, 90, [9, 11, 13, 14], [18, 46], 19, 9),
  pelvic: side(29, 0, 15, 50, 22, 6),
  mouth: [8, -0.4],
  tail: fan(22, 26),
});
const KISSING = like(LONG_FIN_GOURAMI, {
  depth: 1,
  pelvic: side(29, 0, 15, 52, 20, 6),
  mouth: [3, 0.6],
  rows: 20,
});
const GIANT_GOURAMI = like(GOURAMI, {
  depth: 1.06,
  dorsal: fin(38, 78, [9, 12, 15, 16], [14, 46], 23, 12),
  rows: 14,
  eye: [9, 4, 2],
});
const PIKEHEAD = like(KILLI, {
  top: [0, 1.4, 3, 5, 7.4, 8.6, 9, 9, 8.6, 7.4, 6.8],
  bottom: [0, 1.4, 3.2, 5.2, 7.4, 8.8, 9.2, 9, 8.6, 7.4, 6.8],
  eye: [16, 1.6, 2.4],
  gill: 34,
  mouth: [14, 1.6],
  dorsal: fin(70, 84, [13, 14, 11], [18, 42], 12),
  anal: fin(58, 88, [11, 12, 6, 11, 10], [18, 42], 20),
  pelvic: side(34, 0, 11, 50, 12, 5, 12),
  tail: fan(22, 24),
});

const CICHLID: Build = {
  top: [-2, 3.6, 9.6, 15.4, 19.8, 22, 21.8, 19, 13.6, 8.6, 7.8],
  bottom: [2, 5.4, 9, 12.8, 16, 18, 18.4, 16.6, 11.8, 8, 7.8],
  eye: [14.5, 5.6, 3.1],
  gill: 32,
  mouth: [7.4, 1.4],
  skin: "scales",
  rows: 15,
  dorsal: fin(29, 88, [8, 10.5, 11.5, 12.5, 16, 16], [12, 48], 27, 15),
  anal: fin(63, 87, [9, 11.5, 15, 13], [16, 48], 12, 3),
  pelvic: side(38, 0, 19, 50, 20, 6),
  pectoral: side(34, 6.6, 20, 14, 24, 13),
  tail: cut(24, 28),
  line: -0.5,
  flows: 0.55,
};
const DEEP_CICHLID = like(CICHLID, {
  depth: 1.26,
  rows: 17,
  dorsal: fin(28, 88, [8, 11, 12, 14, 21, 22], [12, 52], 28, 16),
  anal: fin(60, 87, [9, 12, 19, 20], [16, 52], 16, 6),
  tail: fan(24, 30),
});
const BLUNT_CICHLID = like(CICHLID, {
  top: [-4, 5, 12.4, 18, 21.4, 22.8, 22, 18.8, 13.4, 8.8, 8],
  bottom: [4, 7.4, 10.4, 13.8, 16.6, 18.4, 18.8, 16.8, 12, 8.2, 8],
  mouth: [7, 0.6],
});
const MBUNA = like(CICHLID, {
  depth: 0.86,
  top: [-3.4, 3.4, 9.4, 14, 16.6, 17.8, 17.6, 15.6, 11.8, 8.2, 7.6],
  bottom: [3.4, 6.2, 9, 11.6, 13.8, 15.4, 15.8, 14.4, 10.8, 7.8, 7.6],
  dorsal: fin(27, 88, [7, 9, 9.5, 10.5, 14, 14], [14, 50], 27, 17),
  mouth: [5.4, 1],
  rows: 13,
});
const SLIM_MBUNA = like(MBUNA, { depth: 0.8, rows: 11 });
const HAP = like(CICHLID, {
  depth: 0.86,
  top: [-0.6, 3, 7.4, 12, 16, 18.6, 18.8, 16.6, 12, 7.8, 7],
  eye: [14, 4.4, 2.8],
  mouth: [9, 2],
  tail: forked(24, 0.72, 28),
});
const PREDATOR = like(HAP, {
  depth: 0.72,
  top: [0, 2.4, 5.4, 8.8, 11.6, 13.4, 13.8, 12.6, 9.6, 6.8, 6.2],
  bottom: [0, 2.4, 5.2, 8.2, 10.8, 12.4, 13, 12, 9, 6.4, 6.2],
  eye: [16.5, 3.6, 2.4],
  gill: 34,
  mouth: [13, 2.6],
  rows: 16,
});
const DWARF_CICHLID = like(CICHLID, {
  depth: 0.74,
  rows: 10,
  eye: [12, 3.8, 3.4],
  gill: 30,
  dorsal: fin(27, 89, [9, 12, 12, 13, 18, 19], [10, 52], 23, 15),
  anal: fin(63, 88, [9, 11, 17, 17], [16, 52], 9, 3),
  tail: point(29, 27),
  mouth: [6, 1.4],
  flows: 0.7,
});
const RAM = like(DWARF_CICHLID, {
  depth: 1.24,
  dorsal: fin(27, 88, [13, 22, 15, 14, 18, 17], [6, 50], 24, 14),
  tail: cut(25, 30),
});
const KRIB = like(DWARF_CICHLID, {
  depth: 0.98,
  tail: point(27, 29),
  dorsal: fin(26, 88, [7, 9, 10, 12, 17, 18], [14, 54], 25, 16),
});
const EARTHEATER = like(CICHLID, {
  top: [-5, 1.6, 7.6, 13.8, 19.2, 21.8, 21.2, 17.8, 12.6, 8.2, 7.4],
  bottom: [5, 6.6, 8.4, 10.8, 13.2, 15, 15.6, 14.2, 10.6, 7.8, 7.4],
  eye: [18, 8.6, 3],
  gill: 34,
  mouth: [6, 1.4],
  tail: forked(27, 0.76, 28),
});
const PIKE_CICHLID: Build = like(CICHLID, {
  top: [1, 2.6, 4.8, 7.4, 9.4, 10.6, 11, 10.4, 8.6, 6.8, 6.4],
  bottom: [-1, 2.4, 5, 7.4, 9.2, 10.4, 10.8, 10.2, 8.4, 6.6, 6.4],
  eye: [13.4, 3.4, 2.3],
  gill: 30,
  mouth: [10, 2.4],
  rows: 13,
  dorsal: fin(28, 88, [6, 7.5, 8, 9, 12, 12], [14, 48], 32, 18),
  anal: fin(64, 86, [7, 8, 11, 10], [18, 48], 12, 3),
  tail: fan(20, 26),
});
const JULIE = like(PIKE_CICHLID, {
  top: [0, 2.4, 4.8, 7.4, 9.2, 10.2, 10.4, 10, 8.8, 7.4, 7],
  bottom: [0, 2.2, 4.4, 6.8, 8.6, 9.8, 10.2, 9.8, 8.6, 7.2, 7],
  eye: [11.4, 2.6, 2.6],
  mouth: [5, 1],
  dorsal: fin(25, 90, [5, 6.5, 7, 7.5, 9, 9], [14, 48], 32, 23),
  anal: fin(54, 88, [5, 6.5, 8, 8], [18, 48], 16, 8),
});
const LAMPROLOGUS = like(CICHLID, {
  depth: 0.72,
  rows: 13,
  eye: [12, 4, 3],
  dorsal: fin(26, 89, [6, 8, 8.5, 9.5, 14, 15], [14, 54], 28, 19),
  anal: fin(56, 88, [6, 8, 12, 14], [18, 54], 13, 6),
  tail: cut(24, 27),
  mouth: [7, 1.4],
  flows: 0.7,
});
const SHELLDWELLER = like(LAMPROLOGUS, {
  depth: 1.02,
  eye: [12, 4.2, 3.9],
  tail: fan(20, 28),
  flows: 0,
});
const CALVUS = like(CICHLID, {
  top: [-3, 0.6, 5, 10.6, 17.4, 22, 23, 20.4, 14.6, 9.6, 8.8],
  bottom: [3, 5.4, 8.4, 12.4, 16.4, 19, 19.8, 18, 13, 9.2, 8.8],
  eye: [15.5, 5, 2.9],
  gill: 33,
  mouth: [10, 1],
  dorsal: fin(28, 90, [8, 10, 11, 12, 13, 12], [12, 44], 27, 21),
  anal: fin(52, 88, [8, 11, 13, 11], [16, 44], 18, 11),
  tail: fan(21, 28),
});
const SARDINE_CICHLID = like(HAP, {
  depth: 0.72,
  eye: [11.4, 2.8, 3.3],
  gill: 28,
  mouth: [6, 1],
  rows: 12,
  tail: forked(25, 0.5, 29),
});
const SAND_CICHLID = like(SARDINE_CICHLID, {
  top: [-3.4, 1.4, 6, 10.6, 13.6, 14.6, 14, 12, 8.8, 6.2, 5.6],
  bottom: [3.4, 5, 6.6, 8.4, 10, 11, 11.2, 10, 7.6, 5.8, 5.6],
  eye: [15.5, 6.4, 3.4],
  gill: 30,
});
const FEATHERFIN = like(HAP, {
  pelvic: side(38, 0, 18, 44, 14, 6, 42),
  tail: forked(27, 0.5, 30),
});
const GOBY_CICHLID = like(MBUNA, {
  top: [-6, 5, 11.4, 14.4, 15.4, 15.6, 14.8, 13, 10, 7.6, 7.2],
  bottom: [6, 7.4, 8.6, 9.8, 11, 11.8, 12, 11, 8.8, 7.4, 7.2],
  eye: [13, 9.4, 3.3],
  mouth: [5, 0.4],
});
const TROPHEUS = like(MBUNA, {
  top: [-4.6, 5.6, 13.4, 18, 20, 20.4, 19.4, 16.6, 12, 8.4, 7.8],
  bottom: [4.6, 7.4, 9.4, 11.8, 14.2, 15.8, 16, 14.4, 10.8, 8, 7.8],
  eye: [12.6, 6.6, 3],
  mouth: [6, 0.2],
  tail: forked(22, 0.7, 28),
});
const FRONTOSA = like(CICHLID, {
  top: [-5, 5, 13.6, 20.6, 24, 23, 20.8, 17.6, 12.6, 8.2, 7.4],
  eye: [15, 4.6, 2.7],
  tail: cut(23, 30),
  pelvic: side(38, 0, 24, 40, 16, 6, 10),
});
const PEACOCK_BASS = like(PREDATOR, {
  depth: 1.12,
  dorsal: fin(30, 88, [9, 13, 7, 14, 14, 10], [10, 44], 30, 14),
  rows: 20,
  eye: [15, 5, 2.2],
});
const PARROT_CICHLID = like(BLUNT_CICHLID, {
  depth: 1.26,
  top: [-3, 4, 9, 18, 27, 31, 29, 23.6, 15.4, 9, 8],
  mouth: [3.4, 0.4],
});
const HUMP_CICHLID = like(BLUNT_CICHLID, {
  top: [-5, 5, 16, 25, 26.8, 25.4, 23.6, 20, 14, 8.8, 8],
});
const ANGELFISH: Build = {
  top: [0, 3, 8, 17, 28, 37, 40, 32, 18, 9.6, 9],
  bottom: [0, 3, 7.4, 16, 28, 38, 40.5, 32, 17.4, 9.4, 9],
  eye: [13, 2.4, 4],
  gill: 32,
  mouth: [4.6, 1.4],
  skin: "scales",
  rows: 22,
  dorsal: fin(34, 88, [10, 22, 44, 58, 26, 13], [6, 34], 34, 12),
  anal: fin(36, 88, [12, 24, 48, 64, 26, 13], [6, 34], 34, 6),
  pelvic: side(35, 0, 12, 66, 6, 3, 74),
  pectoral: side(33, 5, 19, 10, 24, 12),
  tail: { rays: [44, 32, 28, 27, 28, 32, 42], spread: 24, count: 18 },
  flows: 0,
};
const DISCUS: Build = {
  top: [-1, 6, 14, 24.6, 34, 41, 43.4, 39, 26, 12, 8.4],
  bottom: [1, 6, 13, 23, 33, 41, 44, 39.4, 26, 12, 8.4],
  eye: [14.4, 3, 3.6],
  gill: 30,
  mouth: [4, 0.6],
  skin: "scales",
  rows: 26,
  dorsal: fin(26, 92, [4, 9, 11, 12, 14, 9], [16, 52], 42, 9),
  anal: fin(36, 92, [5, 9, 11, 13, 14, 9], [14, 50], 38, 8),
  pelvic: side(35, 0, 20, 66, 10, 6, 6),
  pectoral: side(32, 5, 19, 8, 26, 13),
  tail: fan(20, 32),
  flows: 0,
};

const RAINBOW: Build = {
  top: [2, 3.4, 5.6, 9.8, 16, 21.6, 23, 20, 13, 7.4, 6.4],
  bottom: [-2, 1.4, 4.6, 10, 16.4, 21.4, 22.6, 19.4, 12.4, 7, 6.4],
  eye: [10, 1.6, 3.6],
  gill: 25,
  mouth: [4.4, 0.6],
  skin: "scales",
  rows: 11,
  dorsal: fin(44, 52, [13, 12, 8], [18, 46], 6, 5),
  dorsal2: fin(55, 84, [11, 11, 11, 12], [18, 52], 16, 1),
  anal: fin(45, 86, [11, 13, 12, 12], [16, 50], 23, 1),
  pelvic: side(40, 0, 13, 48, 22, 6),
  pectoral: side(26, 1.6, 17, 8, 22, 13),
  tail: forked(24, 0.6, 32),
  flows: 0.6,
};
const SLIM_RAINBOW = like(RAINBOW, { depth: 0.66, rows: 8 });
const BLUE_EYE = like(RAINBOW, {
  depth: 0.52,
  rows: 7,
  eye: [9, 2, 4.2],
  dorsal: fin(42, 48, [15, 15, 9], [14, 44], 5, 4),
  dorsal2: fin(54, 72, [14, 16, 14, 8], [18, 48], 9),
  anal: fin(50, 76, [13, 15, 13, 8], [18, 48], 12),
  tail: forked(25, 0.5, 30),
});
const THREADFIN = like(BLUE_EYE, {
  dorsal: fin(40, 47, [18, 20, 14], [8, 30], 5, 3),
  dorsal2: fin(54, 68, [66, 54, 30, 10], [48, 66], 8),
  anal: fin(50, 70, [62, 50, 30, 10], [48, 66], 11),
  tail: { rays: [44, 26, 19, 17, 19, 26, 44], spread: 26, count: 16 },
  flows: 0,
});
const CELEBES = like(SLIM_RAINBOW, {
  dorsal2: fin(56, 72, [34, 28, 18, 12], [34, 62], 9),
  anal: fin(50, 74, [36, 28, 18, 12], [34, 62], 13),
  flows: 0,
});

const PERCH: Build = like(CICHLID, {
  top: [-1, 3.4, 8.4, 14, 19.6, 23.6, 24.4, 20.6, 13.4, 8, 7.2],
  bottom: [1, 4, 8.6, 14, 19, 22.4, 23, 19.4, 12, 7.8, 7.2],
  eye: [12.4, 4, 3.8],
  gill: 32,
  dorsal: fin(32, 84, [9, 12, 11, 9, 15, 13], [12, 44], 22, 10),
  anal: fin(58, 82, [8, 11, 14, 12], [18, 44], 13, 3),
  tail: forked(23, 0.76, 28),
  line: 0.5,
  rows: 18,
  flows: 0.4,
});
const BADIS = like(PERCH, {
  depth: 0.72,
  rows: 11,
  dorsal: fin(28, 88, [8, 10, 10, 11, 14, 13], [14, 46], 24, 15),
  tail: fan(23, 26),
});
const LEAF_FISH = like(PERCH, {
  top: [0, 1.6, 4.6, 10, 17.4, 23.4, 25, 21, 13.4, 7, 5.6],
  bottom: [0, 2.6, 6.8, 13, 19.6, 23.8, 24.6, 20.6, 12.6, 6.8, 5.6],
  mouth: [13, 3],
  dorsal: fin(34, 88, [7, 9, 9, 10, 13, 11], [14, 42], 27, 17),
  anal: fin(54, 88, [7, 9, 13, 11], [16, 42], 23, 12),
  tail: fan(17, 24),
});
const TIGER_PERCH = like(PERCH, {
  top: [-3, 1.6, 6, 12.4, 20.4, 26.4, 27, 23.4, 16.4, 11, 10],
  bottom: [3, 6, 10, 15, 19.4, 22.4, 23, 21.4, 16, 11, 10],
  mouth: [11, 1],
  eye: [13, 4, 2.4],
  dorsal: fin(36, 88, [8, 15, 14, 11, 16, 13], [12, 38], 26, 12),
  tail: fan(18, 26),
});
const SCAT = like(DISC, {
  adipose: undefined,
  dorsal: fin(28, 88, [10, 16, 13, 13, 17, 9], [10, 40], 27, 11),
  anal: fin(56, 88, [9, 12, 17, 9], [14, 42], 18, 4),
  pelvic: side(34, 0, 15, 54, 20, 6),
  tail: cut(20, 28),
  eye: [12, 3.4, 3.6],
});
const MONO = like(DISC, {
  adipose: undefined,
  dorsal: fin(40, 90, [22, 40, 26, 15, 9], [18, 42], 34, 2),
  anal: fin(42, 90, [22, 40, 26, 15, 9], [18, 42], 34, 2),
  pelvic: side(36, 0, 5, 60, 20, 4),
  tail: cut(19, 28),
  eye: [11.4, 3.4, 5],
});
const ARCHER = like(PERCH, {
  top: [4, 5, 6.6, 9.4, 13, 17, 20.6, 22.4, 16.6, 9.4, 8],
  bottom: [-4, 0.4, 6, 13, 19, 22.6, 23, 20, 13, 8.4, 8],
  eye: [13.4, 4, 4],
  mouth: [11, -2.4],
  dorsal: fin(56, 84, [13, 17, 14, 10], [16, 44], 17, 5),
  anal: fin(54, 84, [9, 13, 13, 9], [16, 44], 19, 3),
  tail: cut(21, 28),
  line: 0.9,
});
const GLASSFISH = like(PERCH, {
  depth: 1.02,
  rows: 0,
  skin: "bare",
  dorsal: fin(36, 48, [18, 17, 9], [14, 46], 7, 7),
  dorsal2: fin(50, 80, [15, 13, 10, 8], [18, 42], 15, 1),
  anal: fin(50, 82, [14, 12, 9, 7], [18, 42], 18, 3),
  tail: forked(25, 0.42),
});
const STICKLEBACK = like(MINNOW, {
  depth: 1,
  skin: "bare",
  rows: 0,
  top: [1, 3, 5.6, 8.4, 10.6, 11.8, 12, 10.4, 6.6, 3.2, 2.8],
  bottom: [-1, 2.4, 5.4, 8.6, 11, 12.4, 12.6, 10.4, 6, 3, 2.8],
  eye: [9.4, 2.6, 3.6],
  dorsal: fin(60, 84, [12, 11, 8, 5], [20, 44], 12),
  anal: fin(64, 84, [10, 9, 7, 5], [20, 44], 9),
  finlets: 3,
  pelvic: side(42, 0, 11, 40, 4, 2),
  tail: cut(16, 26),
});
const FROGFISH: Build = {
  top: [2, 9, 16, 22, 25.4, 27, 26.6, 23, 16, 10, 8],
  bottom: [-2, 6, 13, 19, 23, 25, 25, 21, 14, 9, 8],
  eye: [13, 11, 1.7],
  gill: 34,
  mouth: [5, 8],
  skin: "prickles",
  rows: 0,
  dorsal: fin(38, 86, [10, 13, 14, 13, 10], [12, 40], 14),
  anal: fin(66, 86, [10, 13, 10], [18, 40], 8),
  pelvic: side(30, 0, 13, 84, 30, 5),
  pectoral: side(44, 16, 15, 58, 40, 8),
  tail: fan(22, 26, 10),
};
const TOADFISH: Build = {
  top: [-1, 6, 10, 12.4, 13.4, 13.8, 13, 11, 8, 5.4, 4.6],
  bottom: [1, 5, 7.6, 9.6, 11, 11.8, 11.6, 9.8, 7, 4.8, 4.6],
  eye: [10.6, 8.8, 2.4],
  gill: 31,
  mouth: [11, 0.6],
  skin: "bare",
  rows: 0,
  dorsal: fin(32, 40, [8, 8, 5], [12, 34], 4, 3),
  dorsal2: fin(43, 96, [10, 12, 12, 11, 8], [16, 40], 22),
  anal: fin(54, 95, [8, 9, 9, 7], [18, 42], 18),
  pelvic: side(24, 0, 13, 60, 18, 4),
  pectoral: side(33, 4, 19, 22, 44, 16),
  tail: fan(17, 26),
};
const BUTTERFLY_FISH: Build = {
  top: [1, 5, 7, 8, 8.4, 8.6, 8.6, 8, 6.6, 5.2, 4.8],
  bottom: [-1, 4, 9, 13, 15.4, 16, 14.8, 12, 8, 5.4, 4.8],
  eye: [9, 3.6, 3.4],
  gill: 26,
  mouth: [7, -1.6],
  skin: "scales",
  rows: 8,
  dorsal: fin(80, 88, [11, 11, 7], [28, 50], 6),
  anal: fin(66, 86, [12, 14, 12, 9], [18, 46], 11),
  pelvic: side(38, 0, 12, 60, 50, 4, 26),
  pectoral: side(25, -3, 40, -24, 44, 10),
  tail: point(38, 34, 14),
  flows: 0,
};
const FOUR_EYES = like(KILLI, {
  top: [1, 5, 7.4, 8, 8.4, 8.8, 9, 9, 8.4, 7.4, 7],
  eye: [10, 7.4, 3.4],
  dorsal: fin(80, 88, [9, 9, 6], [28, 46], 8),
  anal: fin(68, 76, [10, 9, 6], [28, 46], 9),
  rows: 11,
});

const CORY: Build = {
  top: [-5, 2.2, 8.6, 14.6, 19.4, 22, 21, 17.4, 12.4, 9, 8.4],
  bottom: [5, 7.4, 9.4, 11.2, 12.8, 13.8, 13.8, 12.6, 9.8, 8.2, 8.4],
  eye: [16, 7, 3.1],
  gill: 31,
  mouth: [3.4, 1.2],
  skin: "armour",
  rows: 24,
  dorsal: fin(34, 52, [23, 23, 15, 9], [18, 50], 9, 1),
  adipose: [80, 9, 9],
  anal: fin(70, 80, [14, 12, 7], [24, 46], 7),
  pelvic: side(42, 0, 14, 50, 24, 7),
  pectoral: side(30, 10, 17, 28, 24, 9),
  tail: forked(27, 0.52, 33),
  barbels: [barbel(3.6, 7.4, 8, 74, 26), barbel(5.4, 8, 6, 96, 24)],
};
const LONG_NOSE_CORY = like(CORY, {
  top: [-8, -1.4, 5.4, 11.8, 17.4, 21, 20.6, 17.2, 12.4, 9, 8.4],
  bottom: [8, 9.6, 10.6, 11.8, 13, 13.8, 13.8, 12.6, 9.8, 8.2, 8.4],
  eye: [18.4, 6.6, 2.7],
  gill: 34,
});
const SLIM_CORY = like(CORY, {
  top: [-2.4, 2.6, 7, 11, 14.4, 16.6, 16, 13.4, 9.8, 7.4, 7],
  bottom: [2.4, 4.6, 6.8, 8.8, 10.4, 11.4, 11.4, 10.4, 8.4, 7, 7],
  eye: [12.4, 4.6, 3.6],
});
const HOPLO: Build = like(CORY, {
  top: [-1, 4, 7.6, 10.6, 13, 14.2, 14, 12.6, 10.6, 9.2, 8.8],
  bottom: [1, 5, 7.4, 9.4, 11, 11.8, 11.8, 11, 9.6, 8.8, 8.8],
  eye: [11, 4.4, 1.9],
  gill: 27,
  mouth: [5, 1.4],
  rows: 26,
  dorsal: fin(36, 50, [15, 15, 11, 7], [18, 46], 8, 1),
  tail: cut(21, 27),
  barbels: [barbel(3, 4, 20, 34, 40), barbel(3.4, 4.6, 14, 66, 34)],
});

const PLECO: Build = {
  top: [-6, -0.4, 5.6, 11.4, 15.8, 18, 17, 13.4, 9.4, 6.8, 6.2],
  bottom: [6, 7.6, 8.4, 8.8, 9, 9.2, 9, 8.4, 7.2, 6, 6.2],
  eye: [17, 8.4, 2],
  gill: 27,
  mouth: [0, 0],
  skin: "plates",
  rows: 5,
  dorsal: fin(33, 57, [27, 27, 21, 13], [16, 52], 9, 1),
  adipose: [79, 7, 8],
  anal: fin(64, 71, [13, 12, 8], [28, 46], 5),
  pelvic: side(41, 0, 19, 32, 22, 7),
  pectoral: side(25, 7, 24, 24, 24, 8),
  tail: { rays: [27, 26, 23, 22, 23, 27, 31], spread: 31, count: 16 },
  sucker: true,
  flows: 0.35,
};
const ANCISTRUS = like(PLECO, { bristles: true });
const SAILFIN_PLECO = like(PLECO, {
  dorsal: fin(31, 64, [33, 35, 31, 25, 15], [12, 46], 14, 1),
  eye: [16, 8.8, 1.6],
});
const TALL_PLECO = like(PLECO, { depth: 1.14, eye: [18, 10, 1.9], rows: 5 });
const RUBBERNOSE = like(PLECO, {
  top: [-5, 1.6, 7.4, 11, 13, 14, 13.4, 11.6, 8.8, 6.8, 6.2],
  tail: cut(23, 27),
});
const OTO: Build = like(PLECO, {
  top: [-3.4, 1.4, 5.6, 9.2, 11.6, 12.6, 12, 10.2, 7.4, 5.2, 4.8],
  bottom: [3.4, 5, 6, 6.8, 7.4, 7.8, 7.8, 7, 5.6, 4.8, 4.8],
  eye: [12.6, 3.6, 2.7],
  gill: 25,
  rows: 4,
  adipose: undefined,
  dorsal: fin(39, 50, [18, 17, 10], [20, 50], 8, 1),
  tail: forked(23, 0.66, 28),
});
const WHIPTAIL: Build = {
  top: [-2.4, 0.6, 3, 5.4, 7.4, 8, 7.2, 4.8, 2.6, 1.5, 1.4],
  bottom: [2.4, 3.2, 3.6, 4, 4.4, 4.6, 4.2, 3, 1.9, 1.4, 1.4],
  eye: [13, 4.6, 1.3],
  gill: 20,
  mouth: [0, 0],
  skin: "plates",
  rows: 4,
  dorsal: fin(31, 40, [19, 17, 10], [18, 46], 8, 1),
  anal: fin(40, 46, [12, 11, 7], [28, 48], 6),
  pelvic: side(29, 0, 14, 34, 22, 6),
  pectoral: side(18, 3, 17, 24, 22, 7),
  tail: { rays: [34, 13, 10, 9, 10, 12, 15], spread: 24, count: 12 },
  sucker: true,
  flows: 0.4,
};
const STURISOMA = like(WHIPTAIL, {
  dorsal: fin(31, 40, [27, 24, 13], [10, 42], 8, 1),
  tail: { rays: [48, 17, 12, 10, 12, 17, 48], spread: 26, count: 14 },
  flows: 0.15,
});
const TWIG: Build = like(WHIPTAIL, {
  top: [0, 0.7, 1.1, 1.8, 3, 3.6, 3.6, 2.6, 1.6, 1, 1],
  bottom: [0, 0.7, 1.1, 1.6, 2.4, 2.8, 2.8, 2, 1.4, 1, 1],
  eye: [18, 1.8, 0.9],
  gill: 24,
  rows: 3,
  dorsal: fin(40, 47, [10, 9, 6], [22, 48], 7, 1),
  anal: fin(41, 47, [8, 7, 5], [28, 48], 6),
  pelvic: side(35, 0, 7, 34, 20, 6),
  pectoral: side(23, 1.6, 9, 24, 20, 6),
  tail: { rays: [16, 8, 6, 5, 6, 8, 14], spread: 26, count: 12 },
});

const CATFISH: Build = {
  top: [0, 3.4, 6.6, 10, 13.4, 15.6, 15, 12.4, 9, 6.4, 6],
  bottom: [0, 3.4, 6, 8.6, 11, 12.8, 13.2, 11.8, 8.6, 6, 6],
  eye: [13, 4.4, 2],
  gill: 28,
  mouth: [6, 1.4],
  skin: "bare",
  rows: 0,
  dorsal: fin(33, 44, [21, 19, 12, 7], [18, 48], 8, 1),
  adipose: [60, 24, 6],
  anal: fin(67, 80, [12, 12, 8], [22, 46], 12),
  pelvic: side(50, 0, 12, 48, 22, 6),
  pectoral: side(28, 7, 17, 26, 22, 9),
  tail: forked(28, 0.4, 32),
  barbels: [barbel(4, 1, 38, 150, 24), barbel(5, 4.4, 15, 96, 40), barbel(7, 5.4, 20, 116, 30)],
  line: 0,
};
const SYNODONTIS = like(CATFISH, {
  top: [-1, 4, 8.4, 13.6, 18.6, 21.6, 20.4, 16.4, 11.4, 7.8, 7.2],
  bottom: [1, 4, 6.8, 9.6, 12, 13.6, 13.8, 12.4, 9.4, 7.2, 7.2],
  eye: [14.6, 6, 2.9],
  dorsal: fin(33, 45, [27, 23, 14, 8], [20, 50], 8, 1),
  adipose: [56, 29, 7],
  barbels: [barbel(4, 2.6, 26, 120, 46), barbel(5.4, 4.6, 12, 92, 40)],
});
const BAGRID = like(CATFISH, { adipose: [52, 34, 6], barbels: CATFISH.barbels?.slice(0, 3) });
const PIM = like(CATFISH, {
  barbels: [barbel(3, 0, 74, 164, 16), barbel(5, 4, 26, 110, 50), barbel(7, 5, 34, 126, 34)],
});
const SHOVELNOSE: Build = like(CATFISH, {
  top: [0, 1.6, 2.8, 4.8, 7.6, 10.2, 10.6, 9.4, 7, 5, 4.6],
  bottom: [0, 1.8, 3, 4.4, 6.2, 7.8, 8.4, 8, 6.4, 4.8, 4.6],
  eye: [20, 4.6, 1.2],
  gill: 32,
  mouth: [12, 1],
  dorsal: fin(38, 47, [19, 16, 9], [20, 48], 8, 1),
  adipose: [68, 16, 5],
  barbels: [barbel(7, 0.6, 46, 158, 24), barbel(9, 3.4, 16, 106, 44), barbel(12, 4, 22, 124, 32)],
});
const BIG_CATFISH = like(CATFISH, {
  top: [-0.6, 3.6, 6.6, 9.6, 12.4, 14, 13.6, 11.6, 8.8, 6.6, 6.2],
  eye: [13.4, 4.6, 1.2],
  adipose: [72, 12, 6],
  barbels: [barbel(4, 1.4, 30, 140, 34), barbel(5, 4.6, 14, 92, 44), barbel(8, 5.8, 18, 112, 34)],
});
const SHARK_CATFISH = like(CATFISH, {
  top: [0, 3, 6, 9.4, 13, 15.4, 15.4, 13.4, 9.6, 6.4, 6],
  bottom: [0, 3.6, 7, 10.4, 13.2, 14.8, 14.8, 13, 9, 6, 6],
  eye: [9.6, -0.6, 2.2],
  adipose: [80, 5, 4],
  anal: fin(58, 86, [14, 12, 9, 6], [20, 42], 28),
  tail: forked(28, 0.36, 34),
  barbels: [barbel(3, 1.6, 12, 122, 34), barbel(5, 3, 7, 104, 34)],
  dorsal: fin(33, 42, [24, 20, 10], [20, 50], 7, 1),
});
const TALKING_CATFISH: Build = like(CATFISH, {
  top: [-1, 4.6, 8.6, 12.6, 15.6, 17, 16.2, 13.4, 10, 7.4, 6.8],
  bottom: [1, 5, 8, 10.8, 13, 14.2, 14, 12, 9, 7, 6.8],
  eye: [11.4, 5, 1.9],
  adipose: [76, 8, 5],
  tail: cut(23, 27),
  thorns: 24,
  barbels: [barbel(4, 2, 28, 132, 36), barbel(6, 5.6, 14, 98, 40)],
});
const WOODCAT = like(TALKING_CATFISH, {
  thorns: undefined,
  dorsal: fin(26, 34, [17, 15, 9], [18, 46], 7, 1),
  adipose: [80, 6, 4],
  tail: cut(23, 27),
});
const GLASS_CAT: Build = {
  top: [0, 3, 5.6, 7.6, 9, 9.4, 9, 7.8, 6, 4.4, 4],
  bottom: [0, 3.4, 6.8, 10, 12, 12.4, 11.6, 9.6, 6.8, 4.6, 4],
  eye: [9, 0.6, 2.8],
  gill: 21,
  mouth: [4, 1],
  skin: "bare",
  rows: 0,
  anal: fin(33, 94, [10, 10, 9, 8, 6], [22, 40], 48),
  dorsal: fin(24, 27, [9, 7], [20, 34], 2),
  pelvic: side(29, 0, 5, 60, 20, 4),
  pectoral: side(22, 2.4, 15, 16, 22, 10),
  tail: forked(23, 0.36, 32),
  barbels: [barbel(1, 0.4, 27, 12, -26), barbel(3, 3, 6, 100, 30)],
};
const ELECTRIC_CAT = like(CATFISH, {
  top: [-1, 6, 10, 13, 14.6, 15, 14.8, 13.8, 11.4, 9, 8.4],
  bottom: [1, 6, 9.4, 12, 13.6, 14.4, 14.4, 13.4, 11, 8.6, 8.4],
  eye: [10, 5, 1.1],
  dorsal: undefined,
  adipose: [72, 16, 6],
  tail: fan(20, 28),
  barbels: [barbel(3, 2.6, 17, 116, 40), barbel(5, 6, 12, 92, 44), barbel(7, 7, 14, 110, 36)],
});
const FROGMOUTH: Build = {
  top: [-2, 3.4, 6, 7.8, 8.8, 9.2, 8.8, 7.4, 5.4, 4, 3.6],
  bottom: [2, 4, 5.4, 6.4, 6.8, 6.8, 6.4, 5.6, 4.6, 3.8, 3.6],
  eye: [13, 6.4, 0.9],
  gill: 32,
  mouth: [15, 0.4],
  skin: "prickles",
  rows: 0,
  dorsal: fin(34, 42, [13, 13, 8], [18, 46], 6, 1),
  dorsal2: fin(62, 99, [7, 8, 8, 6], [22, 42], 18),
  anal: fin(64, 76, [9, 9, 6], [24, 44], 9),
  pelvic: side(45, 0, 11, 38, 22, 6),
  pectoral: side(30, 4.6, 13, 28, 24, 6),
  tail: point(20, 30, 14),
  barbels: [barbel(9, 0, 7, 128, 20)],
};
const BANJO = like(FROGMOUTH, {
  top: [-2, 1.6, 4.4, 7, 9, 9.4, 6.4, 3.8, 2.8, 2.2, 2],
  bottom: [2, 3, 4, 4.8, 5.4, 5.6, 4.4, 3, 2.4, 2.1, 2],
  eye: [9, 4, 0.8],
  gill: 24,
  mouth: [4, 0.4],
  dorsal2: undefined,
  anal: fin(58, 66, [8, 7, 5], [28, 46], 6),
  tail: fan(17, 22, 10),
  barbels: [barbel(3, 1, 14, 130, 30)],
});
const EEL_CAT: Build = like(CATFISH, {
  top: [-0.6, 3, 5, 6.6, 7.6, 8, 8, 7.4, 6, 4, 3],
  bottom: [0.6, 3.2, 5, 6.4, 7.4, 8, 8, 7.4, 6, 4, 3],
  eye: [8.4, 3.2, 1],
  gill: 22,
  dorsal: fin(29, 96, [5, 7, 7, 6.6, 5], [18, 42], 66),
  adipose: undefined,
  anal: fin(46, 96, [5, 6, 6, 5], [18, 42], 50),
  tail: fan(14, 24, 14),
  pelvic: side(42, 0, 7, 46, 22, 6),
  barbels: [barbel(2.4, 0, 22, 42, 46), barbel(3, 2.4, 17, 74, 40), barbel(4.6, 4, 13, 100, 34)],
});

const LOACH: Build = {
  top: [-4, 1.6, 6.4, 11, 14.6, 16.6, 16.6, 14, 10.6, 8.4, 8],
  bottom: [4, 5.8, 7.6, 9.4, 11, 12.2, 12.6, 11.6, 9.2, 7.8, 8],
  eye: [15, 4, 2.4],
  gill: 29,
  mouth: [3, 1.6],
  skin: "bare",
  rows: 0,
  dorsal: fin(45, 58, [19, 18, 13, 8], [14, 44], 11),
  anal: fin(74, 82, [13, 11, 7], [24, 44], 7),
  pelvic: side(50, 0, 13, 50, 22, 7),
  pectoral: side(29, 8, 15, 28, 24, 11),
  tail: forked(25, 0.46, 32),
  barbels: [barbel(0.4, 4, 5, 52, 30), barbel(1.6, 5, 5.4, 74, 30), barbel(4, 5.8, 5, 100, 28)],
  line: 0,
};
const STONE_LOACH: Build = {
  top: [-2, 2, 4.4, 6.6, 8, 8.8, 9, 8.6, 7.6, 6.8, 6.8],
  bottom: [2, 3.6, 5, 6.4, 7.4, 8, 8.2, 8, 7.2, 6.6, 6.8],
  eye: [11, 3.6, 2],
  gill: 23,
  mouth: [3, 1],
  skin: "bare",
  rows: 0,
  dorsal: fin(47, 57, [14, 14, 9], [16, 44], 9),
  anal: fin(73, 80, [11, 10, 7], [24, 44], 7),
  pelvic: side(50, 0, 12, 42, 24, 7),
  pectoral: side(23, 5, 15, 28, 28, 11),
  tail: cut(20, 25),
  barbels: [barbel(0.6, 2.4, 5, 40, 34), barbel(2, 3.4, 5.4, 66, 34), barbel(4, 4.2, 5, 96, 28)],
  line: 0,
};
const KUHLI: Build = {
  top: [-1, 1.8, 3.2, 4, 4.4, 4.6, 4.7, 4.7, 4.5, 4, 3.8],
  bottom: [1, 2.4, 3.4, 4, 4.4, 4.6, 4.7, 4.7, 4.5, 4, 3.8],
  eye: [5.4, 1.6, 0.9],
  gill: 13,
  mouth: [2, 0.6],
  skin: "bare",
  rows: 0,
  dorsal: fin(66, 73, [7, 7, 5], [22, 44], 7),
  anal: fin(76, 82, [6, 6, 4], [26, 44], 6),
  pelvic: side(55, 0, 6, 44, 24, 6),
  pectoral: side(14, 2.6, 7, 28, 26, 8),
  tail: fan(12, 26, 14),
  barbels: [
    barbel(0.4, 1, 4.4, 36, 40),
    barbel(1.2, 2, 4.4, 64, 34),
    barbel(2.4, 2.6, 3.8, 92, 28),
  ],
};
const WEATHER_LOACH = like(KUHLI, {
  top: [-1, 2.4, 4.4, 5.8, 6.6, 7, 7.2, 7, 6.4, 5.4, 5],
  bottom: [1, 3, 4.6, 5.8, 6.6, 7, 7.2, 7, 6.4, 5.2, 5],
  eye: [6.4, 2.6, 1.2],
  gill: 17,
  dorsal: fin(54, 62, [10, 10, 7], [20, 44], 8),
  pelvic: side(56, 0, 8, 44, 24, 6),
  pectoral: side(17, 4, 11, 26, 24, 9),
  tail: fan(16, 26, 14),
});
const HILLSTREAM: Build = {
  top: [-2.4, 2.6, 6, 8.6, 10, 10.6, 10.4, 9, 6.8, 5.2, 5],
  bottom: [2.4, 3.8, 4.6, 5, 5.2, 5.4, 5.4, 5.2, 4.8, 4.6, 5],
  eye: [13.4, 6.4, 2.3],
  gill: 22,
  mouth: [2, 0.6],
  skin: "scales",
  rows: 12,
  dorsal: fin(43, 55, [17, 16, 11], [16, 46], 9),
  anal: fin(76, 83, [9, 8, 5], [28, 46], 6),
  pelvic: side(42, 2, 30, 8, 30, 20),
  pectoral: side(17, 3, 32, 8, 34, 24),
  tail: forked(24, 0.62, 28),
  line: 0,
};

const GOBY: Build = {
  top: [-2, 3.4, 7, 9.6, 10.8, 11.2, 11, 10.2, 8.8, 7.6, 7.2],
  bottom: [2, 5, 7, 8.6, 9.6, 10.2, 10.2, 9.6, 8.4, 7.4, 7.2],
  eye: [11, 7, 2.8],
  gill: 28,
  mouth: [8, 2.4],
  skin: "scales",
  rows: 11,
  dorsal: fin(33, 47, [13, 14, 11, 6], [12, 40], 6, 6),
  dorsal2: fin(54, 80, [13, 12, 12, 11], [18, 48], 11, 1),
  anal: fin(56, 80, [11, 10, 10, 9], [20, 48], 11, 1),
  pelvic: side(29, 0, 14, 40, 20, 6),
  pectoral: side(29, 2, 18, 8, 40, 16),
  tail: fan(22, 27),
  flows: 0.7,
};
const GUDGEON = like(GOBY, {
  depth: 1.34,
  eye: [11.4, 6.4, 2.8],
  rows: 13,
  dorsal: fin(34, 50, [12, 14, 13, 8], [12, 40], 7, 7),
});
const STOUT_GOBY = like(GOBY, { depth: 1.22, eye: [10.4, 7.4, 3.2] });
const MUDSKIPPER = like(GOBY, {
  top: [-3, 5, 10, 11.6, 11.6, 11.2, 10.4, 9.2, 7.8, 6.6, 6.4],
  eye: [9.6, 13.2, 3.4],
  dorsal: fin(33, 52, [18, 17, 14, 10], [4, 40], 10, 10),
  pectoral: side(30, 5, 19, 50, 40, 13),
  mouth: [9, 0.6],
});
const VIOLET_GOBY = like(KUHLI, {
  top: [-1, 2.6, 4, 4.8, 5.2, 5.4, 5.4, 5.2, 4.6, 3.4, 2.6],
  bottom: [1, 3, 4.2, 5, 5.4, 5.6, 5.6, 5.2, 4.6, 3.4, 2.6],
  eye: [6, 2.8, 0.6],
  gill: 16,
  mouth: [6, 2],
  dorsal: fin(22, 98, [5, 6, 6, 6, 6], [18, 46], 34),
  anal: fin(34, 98, [5, 5.6, 6, 6], [18, 46], 26),
  pelvic: side(17, 0, 8, 40, 22, 6),
  pectoral: side(17, 2, 8, 12, 32, 12),
  tail: point(20, 16, 14),
  barbels: [],
  flows: 0,
});

const PUFFER: Build = {
  top: [0, 5.4, 9.6, 14, 17.6, 19.4, 19, 15.6, 10.4, 7.4, 7],
  bottom: [0, 5, 8.6, 13, 18, 22, 22.6, 17.6, 10, 7, 7],
  eye: [17, 8, 4.4],
  gill: 33,
  mouth: [3, 0.2],
  skin: "prickles",
  rows: 0,
  dorsal: fin(69, 79, [17, 16, 10], [26, 50], 10),
  anal: fin(70, 79, [14, 13, 8], [28, 50], 9),
  pectoral: side(35, 2, 17, 6, 38, 17),
  tail: fan(25, 26, 11),
  beak: true,
  flows: 0.4,
};

const KNIFEFISH: Build = {
  top: [0, 2.8, 5.2, 7.4, 8.8, 9.4, 9, 7.8, 5.6, 3, 1.6],
  bottom: [0, 3, 5.6, 7.8, 9.4, 10, 9.4, 7.6, 5, 2.6, 1.6],
  eye: [7.4, 1.8, 0.8],
  gill: 17,
  mouth: [4, 1.4],
  skin: "bare",
  rows: 0,
  anal: fin(18, 90, [7, 9, 10, 10, 8, 4], [10, 26], 140),
  pectoral: side(17, 2.6, 11, 24, 24, 13),
  tail: fan(6, 20, 8),
  line: 0,
  flows: 0,
};
const FEATHERBACK: Build = like(KNIFEFISH, {
  top: [-1, 2.4, 5.4, 9.6, 14.8, 17, 15.4, 12, 7.6, 3.6, 1.8],
  bottom: [1, 4, 7.4, 11, 13.4, 13.4, 11.6, 9, 6, 3.4, 1.8],
  eye: [8.4, 1.8, 1.6],
  gill: 21,
  mouth: [8, 2],
  rows: 24,
  skin: "scales",
  dorsal: fin(41, 45, [11, 11, 7], [14, 40], 8),
  anal: fin(25, 99, [8, 9.5, 9.5, 8, 6], [14, 36], 110),
  tail: point(7, 14, 10),
});
const GYMNARCHUS = like(KNIFEFISH, {
  top: [0, 2.4, 4.4, 6, 7, 7.4, 7.4, 6.8, 5, 2.6, 0.8],
  bottom: [0, 2.4, 4.4, 6, 7, 7.4, 7.4, 6.8, 5, 2.6, 0.8],
  dorsal: fin(15, 90, [5, 7, 7, 6, 3], [6, 26], 150),
  anal: undefined,
  tail: undefined,
});
const EEL: Build = {
  top: [0, 1.6, 2.6, 3.4, 3.9, 4.1, 4.2, 4.1, 3.8, 3, 1.6],
  bottom: [0, 1.6, 2.6, 3.4, 3.9, 4.2, 4.4, 4.2, 3.8, 3, 1.6],
  eye: [6, 1.4, 0.8],
  gill: 16,
  mouth: [4.4, 0.8],
  skin: "bare",
  rows: 0,
  dorsal: fin(60, 100, [2.6, 3.4, 3.8, 4], [24, 60], 70),
  anal: fin(62, 100, [2.6, 3.4, 3.8, 4], [24, 60], 60),
  tail: point(6.4, 26, 12),
  pectoral: side(17, 1, 5.4, 10, 34, 12),
  line: 0,
  flows: 0,
};
const SPINY_EEL = like(EEL, {
  top: [-1.4, -0.4, 1.2, 2.8, 3.8, 4.2, 4.3, 4.2, 3.9, 3, 1.6],
  bottom: [1.4, 1.8, 2.4, 3.4, 4.1, 4.4, 4.5, 4.3, 3.9, 3, 1.6],
  finlets: 24,
});
const MORAY = like(EEL, {
  top: [0, 2.4, 4.2, 5.6, 5.8, 5.4, 5.2, 4.8, 4.2, 3, 1.4],
  bottom: [0, 2, 3.4, 4.6, 5.2, 5.2, 5, 4.8, 4.2, 3, 1.4],
  eye: [5, 2.4, 0.8],
  mouth: [7, 1],
  dorsal: fin(18, 100, [2, 3, 3.4, 3.4, 3.4], [24, 60], 130),
  anal: fin(46, 100, [2, 2.6, 3, 3], [24, 60], 90),
  pectoral: undefined,
});
const ELECTRIC_EEL = like(EEL, {
  top: [0, 2.4, 3.8, 4.4, 4.7, 4.8, 4.7, 4.4, 3.6, 2.4, 1],
  bottom: [0, 2.4, 3.8, 4.6, 5, 5, 4.8, 4.4, 3.6, 2.4, 1],
  eye: [4, 2.2, 0.5],
  dorsal: undefined,
  anal: fin(18, 100, [3, 4, 4.4, 4.4, 3.6], [14, 42], 150),
  tail: point(4, 20, 8),
});
const LUNGFISH = like(EEL, {
  top: [0, 2.6, 4.6, 6.2, 7.2, 7.6, 7.6, 7.2, 6, 4, 1],
  bottom: [0, 2.6, 4.6, 6.2, 7.4, 8, 8, 7.4, 6, 4, 1],
  eye: [8, 2.4, 0.9],
  gill: 19,
  skin: "scales",
  rows: 15,
  mouth: [6, 1.4],
  dorsal: fin(42, 100, [2, 4, 5, 6, 6], [26, 62], 70),
  anal: fin(68, 100, [3, 4.6, 6, 6], [26, 62], 40),
  pectoral: side(20, 5, 24, 40, 3, 2, 8),
  pelvic: side(61, 0, 17, 44, 3, 2, 6),
  tail: point(9, 24, 12),
});
const BROAD_LUNGFISH = like(LUNGFISH, {
  depth: 1.24,
  rows: 9,
  pectoral: side(23, 6, 17, 34, 14, 12),
  pelvic: side(64, 0, 13, 40, 14, 12),
});
const REEDFISH: Build = like(EEL, {
  top: [0, 1.8, 2.8, 3.4, 3.7, 3.8, 3.8, 3.7, 3.4, 2.8, 2],
  bottom: [0, 1.8, 2.8, 3.4, 3.7, 3.8, 3.8, 3.7, 3.4, 2.8, 2],
  skin: "tiles",
  rows: 9,
  finlets: 11,
  dorsal: undefined,
  anal: fin(90, 97, [3.4, 3.4, 2.6], [40, 60], 7),
  tail: fan(7, 24, 10),
});
const BICHIR: Build = {
  top: [0, 3, 5.2, 7, 8, 8.4, 8.4, 8, 6.8, 5.2, 4.4],
  bottom: [0, 3, 5, 6.8, 7.8, 8.2, 8.2, 7.8, 6.8, 5.4, 4.4],
  eye: [9, 3.6, 1.2],
  gill: 21,
  mouth: [8, 1.4],
  skin: "tiles",
  rows: 13,
  finlets: 9,
  anal: fin(84, 92, [9, 9, 6], [36, 60], 10),
  pectoral: side(22, 3, 15, 24, 34, 20),
  pelvic: side(72, 0, 9, 40, 26, 10),
  tail: point(17, 34, 18),
  barbels: [barbel(1.4, -1.6, 3, 10, 20)],
};
const GAR: Build = {
  top: [0, 0.8, 1.3, 1.9, 4, 6.4, 7.2, 7.2, 6.2, 4.4, 4],
  bottom: [0, 0.8, 1.3, 1.9, 3.6, 6, 7, 7, 6, 4.4, 4],
  eye: [23, 2.8, 1.3],
  gill: 32,
  mouth: [20, 0.4],
  skin: "tiles",
  rows: 14,
  teeth: true,
  dorsal: fin(79, 87, [11, 11, 7], [30, 54], 9),
  anal: fin(77, 85, [11, 11, 7], [30, 54], 9),
  pelvic: side(55, 0, 7, 40, 24, 7),
  pectoral: side(33, 4, 10, 30, 26, 12),
  tail: { rays: [14, 17, 18, 18, 17, 15, 12], spread: 26, count: 14 },
};
const ALLIGATOR_GAR = like(GAR, {
  top: [0, 1.6, 2.4, 3.6, 6, 7.8, 8.4, 8.2, 6.8, 4.8, 4.4],
  bottom: [0, 1.6, 2.2, 3.2, 5.2, 7, 7.8, 7.8, 6.6, 4.8, 4.4],
  eye: [18, 3.4, 1.2],
  gill: 28,
  mouth: [15, 0.6],
});
const PIKE_CHARACIN = like(GAR, {
  top: [0, 1.4, 2.6, 4.2, 6.6, 8.6, 9.2, 8.8, 6.8, 5, 4.6],
  bottom: [0, 1.4, 2.4, 4, 6.2, 8, 8.8, 8.4, 6.6, 4.8, 4.6],
  eye: [15.5, 2.8, 2.1],
  gill: 28,
  mouth: [13, 1],
  skin: "scales",
  rows: 14,
  dorsal: fin(64, 73, [13, 12, 7], [22, 46], 10),
  anal: fin(72, 83, [12, 10, 6], [22, 46], 12),
  adipose: [87, 4, 3],
  tail: forked(21, 0.44, 32),
  line: 0,
});
const TIGERFISH = like(PIKE_CHARACIN, {
  top: [-1, 2.6, 5.4, 8.4, 11, 12.8, 13, 11.6, 8.6, 5.8, 5.2],
  bottom: [1, 3.4, 5.8, 8.4, 10.8, 12.4, 12.8, 11.4, 8.2, 5.6, 5.2],
  eye: [11.4, 3, 1.9],
  gill: 26,
  mouth: [10, 1.6],
  dorsal: fin(46, 56, [17, 15, 8], [16, 44], 10),
  rows: 12,
});
const WOLFFISH = like(PIKE_CHARACIN, {
  top: [0, 3.2, 5.8, 8.4, 10.4, 11.4, 11.4, 10.4, 8.6, 7.2, 7],
  bottom: [0, 3.2, 5.6, 8, 9.8, 10.8, 11, 10.2, 8.4, 7, 7],
  eye: [11.4, 4, 1.9],
  gill: 28,
  mouth: [11, 2],
  adipose: undefined,
  dorsal: fin(44, 60, [15, 17, 14, 10], [14, 40], 13),
  anal: fin(76, 84, [11, 11, 7], [24, 44], 10),
  tail: fan(20, 28),
});
const AROWANA: Build = {
  top: [5, 6, 7.2, 8.4, 9.4, 10, 10.2, 9.6, 7.4, 4.4, 3],
  bottom: [-5, 0.6, 5.4, 9.4, 12, 13.2, 13, 11.4, 8, 4.4, 3],
  eye: [8.4, 4.6, 2.2],
  gill: 23,
  mouth: [11, -7.4],
  skin: "scales",
  rows: 6,
  dorsal: fin(56, 95, [6, 7, 7.4, 7, 5], [22, 50], 42),
  anal: fin(47, 95, [7, 8, 8, 7.4, 5], [22, 50], 50),
  pelvic: side(38, 0, 13, 40, 14, 6, 8),
  pectoral: side(24, 7.4, 24, 26, 12, 7),
  tail: fan(10, 30, 14),
  barbels: [barbel(0.4, -4.4, 9, 6, -30), barbel(0.8, -4, 8, 14, -26)],
  flows: 0,
};
const ASIAN_AROWANA = like(AROWANA, {
  depth: 1.2,
  dorsal: fin(68, 91, [9, 11, 10, 7], [22, 50], 20),
  anal: fin(60, 91, [9, 11, 10, 7], [22, 50], 27),
  tail: fan(18, 30, 16),
});
const ARAPAIMA: Build = like(AROWANA, {
  pelvic: side(48, 0, 9, 40, 20, 7),
  pectoral: side(24, 7.4, 13, 28, 24, 10),
  top: [0, 2.6, 4.4, 6.4, 8.4, 9.6, 10, 9.4, 7.2, 5, 4],
  bottom: [0, 3.2, 5.2, 7.4, 9.4, 10.6, 11, 10, 7.4, 5, 4],
  eye: [9.4, 2.4, 1.3],
  mouth: [6, 0],
  rows: 9,
  dorsal: fin(70, 95, [5, 7, 8, 6], [24, 52], 32),
  anal: fin(72, 95, [5, 7, 8, 6], [24, 52], 28),
  tail: fan(10, 30, 14),
  barbels: [],
});
const SNAKEHEAD: Build = {
  top: [1, 3, 4.8, 6.6, 7.8, 8.2, 8.2, 8, 7.2, 6, 5.4],
  bottom: [-1, 2.8, 5, 6.8, 7.8, 8.2, 8.2, 7.8, 7, 5.8, 5.4],
  eye: [9.4, 3.2, 1.7],
  gill: 28,
  mouth: [9, 1.4],
  skin: "scales",
  rows: 11,
  dorsal: fin(31, 93, [6, 7.5, 8, 9, 11], [16, 48], 42),
  anal: fin(48, 92, [5.6, 7, 8, 9.4], [18, 48], 28),
  pelvic: side(33, 0, 7, 40, 20, 6),
  pectoral: side(28, 2.4, 14, 14, 34, 15),
  tail: fan(18, 27),
  line: -0.3,
  flows: 0.3,
};
const BOWFIN = like(SNAKEHEAD, {
  depth: 1.14,
  dorsal: fin(36, 90, [7, 8, 8, 8, 7], [18, 44], 48),
  anal: fin(66, 76, [8, 8, 6], [24, 44], 10),
  pelvic: side(48, 0, 9, 40, 20, 7),
});
const STURGEON: Build = {
  top: [-3.4, -1.8, 0.6, 5, 9, 10.4, 10.2, 8.6, 6, 4, 3.4],
  bottom: [3.4, 4, 4.8, 6, 7.4, 8, 8, 7.2, 5.2, 3.4, 2.2],
  eye: [13.4, 1.4, 1],
  gill: 25,
  mouth: [0, 0],
  skin: "bare",
  rows: 0,
  shields: true,
  dorsal: fin(74, 85, [12, 10, 6], [26, 48], 24),
  anal: fin(78, 85, [9, 8, 5], [30, 48], 14),
  pelvic: side(66, 0, 8, 44, 22, 12),
  pectoral: side(26, 5.4, 17, 22, 26, 18),
  tail: { rays: [34, 25, 13, 9, 10, 15, 17], spread: 32, count: 20 },
  barbels: [barbel(8, 5.4, 5, 84, 20), barbel(10, 5.6, 5, 90, 16)],
};
const ELEPHANTNOSE: Build = {
  top: [-1, 4, 8, 10.6, 12, 12.6, 12.4, 11.4, 8.4, 3.6, 2.8],
  bottom: [1, 3.6, 6.4, 8.6, 10.6, 12, 12.4, 11.4, 8, 3.4, 2.8],
  eye: [9.4, 3.4, 1.4],
  gill: 22,
  mouth: [1.6, 0.6],
  skin: "scales",
  rows: 16,
  dorsal: fin(58, 82, [13, 12, 9, 7], [20, 44], 22),
  anal: fin(54, 82, [13, 13, 10, 7], [20, 44], 26),
  pelvic: side(42, 0, 8, 46, 22, 6),
  pectoral: side(24, 1, 16, 10, 26, 11),
  tail: forked(20, 0.4, 36),
  barbels: [barbel(1.8, 3.4, 13, 42, 26)],
};
const WHALE = like(ELEPHANTNOSE, {
  barbels: [],
  top: [-2, 6, 10, 12, 13, 13.4, 13, 11.6, 8.4, 3.6, 2.8],
});
const WORMJAW = like(ELEPHANTNOSE, {
  top: [-10, -6, -1, 6, 11.4, 13.4, 13, 11.6, 8.4, 3.6, 2.8],
  bottom: [10, 10.6, 10.4, 10.6, 11.6, 12.6, 12.6, 11.4, 8, 3.4, 2.8],
  eye: [15.4, 5, 1.2],
  gill: 26,
  barbels: [],
});
const HIGH_FIN: Build = like(KOI, {
  depth: 1.36,
  top: [-3, 1, 6, 13, 22, 28, 26, 20, 12.6, 7.4, 6.6],
  dorsal: fin(28, 88, [52, 44, 24, 13, 9, 7], [18, 50], 50),
  anal: fin(74, 82, [13, 11, 7], [24, 46], 12),
  barbels: [],
  flows: 0,
});
const DISTICHODUS = like(HEADSTANDER, {
  depth: 1.66,
  rows: 18,
  adipose: [82, 6, 4],
  dorsal: fin(42, 63, [18, 18, 14, 9], [12, 42], 18),
});
const GIANT_BARB = like(BARB, {
  depth: 0.94,
  eye: [12, 1.4, 1.9],
  rows: 9,
  mouth: [7, 2],
  barbels: [],
});
const PIPEFISH: Build = {
  top: [0, 0.5, 0.7, 1.4, 1.9, 2.2, 2.1, 1.6, 1.2, 0.8, 0.6],
  bottom: [0, 0.5, 0.7, 1.4, 1.9, 2.3, 2.2, 1.6, 1.2, 0.8, 0.6],
  eye: [10, 0.5, 0.8],
  gill: 14,
  mouth: [1, 0.4],
  skin: "armour",
  rows: 44,
  dorsal: fin(43, 53, [3.4, 3.6, 3], [12, 30], 26),
  pectoral: side(15, 0.2, 2.6, 4, 40, 10),
  tail: fan(5.4, 24, 9),
  flows: 0,
};
const FLOUNDER: Build = like(DISCUS, {
  depth: 0.86,
  eye: [8, 6, 1.6],
  mouth: [4, 1.6],
  skin: "scales",
  rows: 30,
  dorsal: fin(6, 94, [4, 7, 9, 10, 8, 5], [-8, 48], 54),
  anal: fin(22, 94, [5, 8, 9, 8, 5], [4, 48], 40),
  pelvic: side(24, 0, 7, 70, 16, 4),
  pectoral: undefined,
  tail: fan(21, 24),
});

type Shape = Species["bodyShape"];

/** Builds by genus. Where only some of a genus differ, the words after the colon name them. */
const BY_GENUS: readonly [Build, string][] = [
  [
    DEEP_TETRA,
    "gymnocorymbus moenkhausia bario brachychalcinus poptella ctenobrycon pseudochalceus gnathocharax",
  ],
  [DARTER, "characidium hemiodus"],
  [PENCIL, "nannostomus copella poecilocharax"],
  [HATCHET, "carnegiella gasteropelecus thoracocharax"],
  [HEADSTANDER, "leporinus anostomus chilodus abramites"],
  [PROCHILODUS, "semaprochilodus myxocyprinus"],
  [DISC, "metynnis myloplus colossoma piaractus"],
  [PIRANHA, "pygocentrus serrasalmus"],
  [PIKE_CHARACIN, "ctenolucius hepsetus acestrorhynchus"],
  [TIGERFISH, "hydrocynus hydrolycus"],
  [WOLFFISH, "hoplias erythrinus"],
  [DISTICHODUS, "distichodus"],
  [DANIO, "danio opsarius esomus tanichthys danionella luciosoma neochela"],
  [DEEP_DANIO, "devario"],
  [MINNOW, "phoxinus pimephales hydrophlox cyprinella"],
  [BITTERLING, "rhodeus paratanakia"],
  [TINFOIL, "barbonymus hypsibarbus"],
  [TORPEDO, "balantiocheilos cyclocheilichthys leptobarbus"],
  [GIANT_BARB, "catlocarpio"],
  [SHARK, "epalzeorhynchos crossocheilus labeo ceratogarra"],
  [GARRA, "garra gyrinocheilus"],
  [TENCH, "tinca"],
  [ORFE, "leuciscus scardinius"],
  [KOI, "cyprinus"],
  [SPLITFIN, "ameca xenotoca zoogoneticus girardinichthys"],
  [HALFBEAK, "nomorhamphus dermogenys hemirhamphodon"],
  [NEEDLE, "xenentodon"],
  [RICEFISH, "oryzias"],
  [LAMPEYE, "aplocheilichthys poropanchax procatopus lamprichthys lucania"],
  [NOTHO, "nothobranchius cubanichthys"],
  [FLAGFISH, "jordanella"],
  [BETTA, "betta"],
  [LONG_FIN_GOURAMI, "trichogaster"],
  [GOURAMI, "trichopodus"],
  [PARADISE, "macropodus belontia pseudosphromenus"],
  [CROAKER, "trichopsis ctenops"],
  [LICORICE, "parosphromenus"],
  [CHOCOLATE, "sphaerichthys"],
  [CTENOPOMA, "ctenopoma microctenopoma"],
  [KISSING, "helostoma"],
  [GIANT_GOURAMI, "osphronemus"],
  [PIKEHEAD, "luciocephalus"],
  [
    DEEP_CICHLID,
    "heros uaru mesonauta hypselecara hoplarchus vieja maskaheros herichthys heterotilapia paretroplus etroplus pseudetroplus oreochromis cincelichthys",
  ],
  [BLUNT_CICHLID, "astronotus rocio kronoheros mayaheros nandopsis hypsophrys"],
  [HUMP_CICHLID, "amphilophus hybrid mesoheros"],
  [EARTHEATER, "geophagus satanoperca gymnogeophagus acarichthys biotodoma"],
  [PIKE_CICHLID, "lugubria saxatilia wallaciia"],
  [PEACOCK_BASS, "cichla petenia"],
  [RAM, "mikrogeophagus"],
  [KRIB, "pelvicachromis nanochromis rubricatochromis chromidotilapia"],
  [JULIE, "julidochromis chalinochromis telmatochromis"],
  [CALVUS, "altolamprologus"],
  [SARDINE_CICHLID, "cyprichromis paracyprichromis"],
  [SAND_CICHLID, "xenotilapia callochromis enantiopus gnathochromis"],
  [FEATHERFIN, "ophthalmotilapia cyathopharynx"],
  [GOBY_CICHLID, "eretmodus spathodus tanganicodus steatocranus"],
  [TROPHEUS, "tropheus petrochromis labeotropheus tropheops"],
  [FRONTOSA, "cyphotilapia"],
  [
    PREDATOR,
    "dimidiochromis rhamphochromis champsochromis exochochromis aristochromis lichnochromis buccochromis boulengerochromis lepidiolamprologus",
  ],
  [
    HAP,
    "aulonocara copadichromis protomelas placidochromis nimbochromis sciaenochromis otopharynx mylochromis lethrinops fossorochromis cyrtocara haplochromine haplochromis astatotilapia pundamilia",
  ],
  [ANGELFISH, "pterophyllum"],
  [DISCUS, "symphysodon"],
  [BLUE_EYE, "pseudomugil"],
  [THREADFIN, "iriatherina"],
  [CELEBES, "marosatherina"],
  [SLIM_RAINBOW, "bedotia craterocephalus"],
  [BADIS, "badis dario elassoma"],
  [LEAF_FISH, "nandus monocirrhus polycentropsis pristolepis"],
  [PERCH, "lepomis enneacanthus"],
  [TIGER_PERCH, "datnioides"],
  [SCAT, "scatophagus selenotoca"],
  [MONO, "monodactylus"],
  [ARCHER, "toxotes"],
  [GLASSFISH, "chanda parambassis"],
  [STICKLEBACK, "gasterosteus"],
  [FROGFISH, "antennarius"],
  [TOADFISH, "allenbatrachus"],
  [BUTTERFLY_FISH, "pantodon"],
  [FOUR_EYES, "anableps"],
  [HOPLO, "callichthys megalechis hoplosternum dianema"],
  [SLIM_CORY, "gastrodermus"],
  [ANCISTRUS, "ancistrus"],
  [SAILFIN_PLECO, "pterygoplichthys pseudacanthicus acanthicus isorineloricaria"],
  [TALL_PLECO, "panaque hypostomus"],
  [RUBBERNOSE, "chaetostoma"],
  [OTO, "otocinclus parotocinclus hisonotus hypoptopoma nannoptopoma"],
  [WHIPTAIL, "loricaria rineloricaria pseudohemiodon"],
  [STURISOMA, "sturisoma sturisomatichthys lamontichthys pterosturisoma"],
  [TWIG, "farlowella"],
  [SYNODONTIS, "synodontis microsynodontis mochokiella"],
  [BAGRID, "mystus hyalobagrus pseudomystus bagrichthys rama horabagrus notoglanidium"],
  [PIM, "pimelodus brachyrhamdia duopalatinus leiarius"],
  [SHOVELNOSE, "pseudoplatystoma brachyplatystoma sorubim platystomatichthys"],
  [BIG_CATFISH, "phractocephalus hemibagrus ictalurus auchenoglanis bagarius ariopsis oxydoras"],
  [SHARK_CATFISH, "pangasianodon pangasius pseudeutropius pareutropius ageneiosus"],
  [TALKING_CATFISH, "agamyxis acanthodoras amblydoras platydoras megalodoras"],
  [
    WOODCAT,
    "trachelyopterus tatia centromochlus duringlanis auchenipterichthys liosomadoras asterophysus tenellus",
  ],
  [GLASS_CAT, "kryptopterus parailia"],
  [
    ELECTRIC_CAT,
    "malapterurus batrochoglanis microglanis pseudopimelodus lophiobagrus phyllonemus",
  ],
  [FROGMOUTH, "chaca lophiosilurus"],
  [BANJO, "bunocephalus erethistes akysis platystacus"],
  [EEL_CAT, "clarias heteropneustes"],
  [
    STONE_LOACH,
    "schistura nemacheilus acanthocobitis paracanthocobitis physoschistura mesonoemacheilus pogonoschistura traccatichthys aborichthys kapuasia micronemacheilus niwaella cobitis acantopsis serpenticobitis homaloptera homalopteroides yaoshania amblyceps",
  ],
  [HILLSTREAM, "gastromyzon pseudogastromyzon beaufortia sewellia glyptothorax"],
  [WEATHER_LOACH, "misgurnus vaillantella"],
  [KUHLI, "pangio"],
  [GUDGEON, "mogurnda tateurndina hypseleotris dormitator oxyeleotris giuris butis"],
  [STOUT_GOBY, "brachygobius stigmatogobius chlamydogobius"],
  [MUDSKIPPER, "periophthalmus"],
  [VIOLET_GOBY, "gobioides"],
  [KNIFEFISH, "apteronotus eigenmannia gymnotus"],
  [FEATHERBACK, "chitala notopterus xenomystus"],
  [GYMNARCHUS, "gymnarchus"],
  [SPINY_EEL, "mastacembelus macrognathus pillaia"],
  [MORAY, "gymnothorax"],
  [ELECTRIC_EEL, "electrophorus"],
  [LUNGFISH, "protopterus lepidosiren"],
  [BROAD_LUNGFISH, "neoceratodus"],
  [REEDFISH, "erpetoichthys"],
  [BICHIR, "polypterus"],
  [GAR, "lepisosteus"],
  [ALLIGATOR_GAR, "atractosteus"],
  [AROWANA, "osteoglossum"],
  [ASIAN_AROWANA, "scleropages"],
  [ARAPAIMA, "arapaima heterotis"],
  [SNAKEHEAD, "channa"],
  [BOWFIN, "amia"],
  [STURGEON, "acipenser"],
  [ELEPHANTNOSE, "gnathonemus"],
  [WHALE, "brienomyrus"],
  [WORMJAW, "campylomormyrus"],
  [PIPEFISH, "enneacampus"],
  [FLOUNDER, "trinectes"],
];

/** Single animals that are built unlike the rest of their genus. */
const BY_ID: Record<string, Build> = {
  guppy: GUPPY,
  swordtail: SWORDTAIL,
  "sailfin-molly": SAILFIN,
  "giant-sailfin-molly": SAILFIN,
  "chinese-high-fin-banded-shark": HIGH_FIN,
  "denison-barb": TORPEDO,
  "cherry-barb": SLIM_BARB,
  "blood-parrot-cichlid": PARROT_CICHLID,
  "fantail-goldfish": FANCY,
  "oranda-goldfish": FANCY,
  "black-moor": TELESCOPE,
  "lionhead-goldfish": LIONHEAD,
  "celestial-eye-goldfish": BUBBLE,
  "lyretail-killifish": LYRETAIL,
  "striatum-killifish": LYRETAIL,
  betta: FLOWING_BETTA,
};

const BY_GROUP: Record<Species["group"], Build | Partial<Record<Shape, Build>>> = {
  tetra: { slender: SLIM_TETRA, standard: TETRA, deep: DEEP_TETRA },
  rasbora: { slender: RASBORA, standard: RASBORA, deep: DEEP_RASBORA },
  "danio-minnow": { slender: DANIO, standard: DANIO, deep: DEEP_DANIO },
  barb: { slender: SLIM_BARB, standard: like(BARB, { depth: 0.88 }), deep: BARB },
  livebearer: {
    slender: SLIM_LIVEBEARER,
    standard: LIVEBEARER,
    stocky: LIVEBEARER,
    deep: SPLITFIN,
  },
  betta: BETTA,
  gourami: GOURAMI,
  "dwarf-cichlid": {
    slender: like(DWARF_CICHLID, { depth: 0.88 }),
    standard: DWARF_CICHLID,
    stocky: KRIB,
  },
  "american-cichlid": {
    standard: CICHLID,
    deep: DEEP_CICHLID,
    stocky: BLUNT_CICHLID,
    slender: PIKE_CICHLID,
  },
  "malawi-cichlid": { standard: MBUNA, stocky: MBUNA, slender: SLIM_MBUNA, deep: HAP },
  "tanganyika-cichlid": {
    standard: LAMPROLOGUS,
    slender: LAMPROLOGUS,
    stocky: SHELLDWELLER,
    deep: CALVUS,
  },
  "other-african-cichlid": { standard: CICHLID, slender: LAMPROLOGUS, deep: DEEP_CICHLID },
  "asian-cichlid": DEEP_CICHLID,
  "angelfish-discus": DISCUS,
  corydoras: CORY,
  pleco: PLECO,
  loach: { stocky: LOACH, standard: LOACH, slender: STONE_LOACH, eel: KUHLI, flat: HILLSTREAM },
  "small-catfish": CATFISH,
  "large-catfish": BIG_CATFISH,
  "algae-eater": SHARK,
  rainbowfish: { deep: RAINBOW, standard: like(RAINBOW, { depth: 0.84 }), slender: SLIM_RAINBOW },
  killifish: KILLI,
  goby: { slender: GOBY, stocky: STOUT_GOBY, standard: GUDGEON, eel: VIOLET_GOBY },
  puffer: PUFFER,
  "goldfish-koi": { standard: GOLDFISH, deep: FANCY, stocky: LIONHEAD },
  "pencilfish-hatchetfish": { slender: PENCIL, deep: HATCHET },
  oddball: {
    deep: PERCH,
    standard: BADIS,
    eel: EEL,
    slender: PIKE_CHARACIN,
    stocky: FROGFISH,
    flat: LEAF_FISH,
  },
  "monster-fish": {
    deep: DISC,
    eel: EEL,
    slender: PIKE_CHARACIN,
    standard: ARAPAIMA,
    stocky: GIANT_BARB,
  },
  ray: PLECO,
  shrimp: TETRA,
  snail: TETRA,
  crab: TETRA,
  crayfish: TETRA,
  clam: TETRA,
  amphibian: TETRA,
  turtle: TETRA,
};

const genera = new Map(
  BY_GENUS.flatMap(([build, names]) => names.split(" ").map((name) => [name, build] as const)),
);
/** Tetras of one genus are built very differently, so there the shape in the data decides. */
const BY_SHAPE_FIRST: ReadonlySet<Species["group"]> = new Set(["tetra"]);

export type Subject = Pick<
  Species,
  "id" | "scientific" | "group" | "bodyShape" | "kind" | "look" | "sizeCm" | "name"
>;

/** The build of a fish: its own, that of its genus, or that of its group and shape. */
export function buildOf(species: Subject): Build {
  const own = BY_ID[species.id];
  if (own) return own;
  if (species.group === "corydoras" && /long-nosed|hog-nosed|longnose/i.test(species.name))
    return LONG_NOSE_CORY;
  const genus = genera.get(species.scientific.toLowerCase().split(/[^a-z]/)[0]);
  if (
    genus &&
    !(BY_SHAPE_FIRST.has(species.group) && species.bodyShape !== "deep" && genus === DEEP_TETRA)
  )
    return genus;
  const group = BY_GROUP[species.group];
  if ("eye" in group) return group;
  return group[species.bodyShape] ?? Object.values(group)[0] ?? TETRA;
}
