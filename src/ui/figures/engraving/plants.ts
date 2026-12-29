import type { Plant } from "../../../data/schema";
import { clamp, hash, lerp, random } from "../shapes";
import type { Point } from "../shapes";
import { css, curve, Ink, INK, mix, PAPER, ramp, rgbOf, swell, tail, trace } from "./burin";
import type { Rgb } from "./burin";
import { Bench, blob, boxOf, sleeve, soften } from "./parts";
import type { Plate } from "./plate";

/** Plants from the side, leaf by leaf. The longer side of a plant is one unit, it stands on y = 0, up is negative. */

export type PlantSubject = Pick<
  Plant,
  "id" | "name" | "scientific" | "form" | "colour" | "heightCm" | "widthCm"
>;

/** What a plant looks like from the side. `ribbon` covers grass-like leaves, `lily` pads on stalks. */
export type PlantHabit = Exclude<Plant["form"], "bulb"> | "ribbon" | "lily";

/** Rosettes that grow much taller than wide have ribbon leaves; most bulbs do too. */
export function habitOf(
  plant: Pick<PlantSubject, "form" | "heightCm" | "widthCm" | "name" | "scientific">,
): PlantHabit {
  if (/nymph|lotus|lily|banana|barclaya/i.test(`${plant.name} ${plant.scientific}`)) return "lily";
  if (/eriocaulon|blyxa japonica/i.test(plant.scientific)) return "rosette";
  if (plant.form === "rosette" && plant.heightCm[1] > plant.widthCm[1] * 1.8) return "ribbon";
  return plant.form === "bulb" ? "ribbon" : plant.form;
}

interface Blade {
  /** Width of the leaf as a share of its length. */
  wide: number;
  /** Where it is widest, 0 at the stalk to 1 at the tip. */
  at: number;
  /** Share of the length that is bare stalk. */
  stalk: number;
  /** How much its edge waves. */
  wave: number;
  /** 0.6 round to 1.5 drawn out to a point. */
  point: number;
  veins: "along" | "across" | "none";
  /** Cut into lobes: how many on each side, and how deep. */
  lobes?: readonly [number, number];
  /** Two ears at the stalk. */
  heart?: boolean;
  /** Length in relation to what is usual for the habit. */
  size?: number;
  /** Leaves around one point of a stem. */
  whorl?: number;
  /** A leaf of threads: how many. */
  threads?: number;
  /** Winds like a corkscrew. */
  coil?: boolean;
}

const SWORD: Blade = { wide: 0.24, at: 0.46, stalk: 0.36, wave: 0.02, point: 1.15, veins: "along" };
const CRYPT: Blade = { wide: 0.26, at: 0.36, stalk: 0.38, wave: 0.1, point: 1.2, veins: "across" };
const RIBBON: Blade = { wide: 0.034, at: 0.4, stalk: 0, wave: 0.0, point: 0.5, veins: "along" };
const OVAL: Blade = { wide: 0.46, at: 0.45, stalk: 0.04, wave: 0.02, point: 0.95, veins: "across" };
const LANCE: Blade = { wide: 0.2, at: 0.4, stalk: 0.03, wave: 0.03, point: 1.2, veins: "across" };
const NEEDLE: Blade = {
  wide: 0.05,
  at: 0.4,
  stalk: 0,
  wave: 0,
  point: 1.1,
  veins: "none",
  whorl: 7,
};
const ANUBIAS: Blade = {
  wide: 0.5,
  at: 0.4,
  stalk: 0.36,
  wave: 0.02,
  point: 1.05,
  veins: "across",
};

/** Leaf shapes by the start of the scientific name or by id. The first that fits is taken. */
const BLADES: readonly [string, Partial<Blade>][] = [
  [
    "cryptocoryne-spiralis cryptocoryne-retrospiralis cryptocoryne-aponogetifolia cryptocoryne-balansae cryptocoryne-usteriana",
    { ...CRYPT, wide: 0.075, stalk: 0.05, wave: 0.2 },
  ],
  [
    "cryptocoryne-lucens cryptocoryne-willisii cryptocoryne-albida cryptocoryne-parva",
    { ...CRYPT, wide: 0.15, wave: 0.02 },
  ],
  [
    "cryptocoryne-cordata cryptocoryne-nurii cryptocoryne-pontederiifolia lagenandra-meeboldii-red",
    { ...CRYPT, wide: 0.38, wave: 0.03 },
  ],
  ["Cryptocoryne", CRYPT],
  ["Echinodorus", SWORD],
  ["ruffled-sword aflame-sword", { ...SWORD, wave: 0.16 }],
  ["Helanthium", { ...SWORD, wide: 0.1, stalk: 0.2 }],
  ["vallisneria-corkscrew", { ...RIBBON, coil: true }],
  ["crinum-calamistratum", { ...RIBBON, wide: 0.022, wave: 0.55 }],
  ["Crinum", { ...RIBBON, wide: 0.04, wave: 0.1 }],
  ["madagascar-lace-plant", { ...SWORD, wide: 0.24, stalk: 0.3, lobes: [0, 0], wave: 0.02 }],
  ["Aponogeton", { ...SWORD, wide: 0.13, stalk: 0.24, wave: 0.3 }],
  ["Eriocaulon Blyxa", { ...RIBBON, wide: 0.05, point: 1.1, size: 0.9 }],
  ["Nymphoides", { ...ANUBIAS, heart: true, wide: 0.7 }],
  ["Barclaya", { ...SWORD, wide: 0.2, heart: true, wave: 0.12 }],
  [
    "anubias-gracilis anubias-hastifolia anubias-heterophylla",
    { ...ANUBIAS, heart: true, wide: 0.42, stalk: 0.46 },
  ],
  ["anubias-afzelii anubias-angustifolia anubias-glabra", { ...ANUBIAS, wide: 0.24 }],
  ["Anubias", ANUBIAS],
  ["Bucephalandra", { ...ANUBIAS, wide: 0.26, stalk: 0.24, wave: 0.12 }],
  ["Bolbitis", { ...LANCE, wide: 0.42, stalk: 0.24, lobes: [9, 0.82] }],
  ["Ceratopteris", { ...LANCE, wide: 0.62, stalk: 0.22, lobes: [8, 0.86] }],
  ["java-fern-trident", { ...LANCE, wide: 0.4, stalk: 0.12, lobes: [3, 0.8] }],
  ["java-fern-windelov", { ...LANCE, wide: 0.2, stalk: 0.12, lobes: [5, 0.6], at: 0.7 }],
  ["java-fern-narrow java-fern-needle-leaf", { ...LANCE, wide: 0.1, stalk: 0.1 }],
  ["Microsorum", { ...LANCE, wide: 0.19, stalk: 0.14, wave: 0.07 }],
  ["Lomariopsis", { ...OVAL, wide: 0.6, size: 0.5 }],
  [
    "hygrophila-pinnatifida mexican-oak-leaf",
    { ...LANCE, wide: 0.44, lobes: [6, 0.62], size: 1.35 },
  ],
  ["water-wisteria", { ...LANCE, wide: 0.6, lobes: [6, 0.84], size: 1.6 }],
  ["hygrophila-angustifolia", { ...LANCE, wide: 0.09, size: 1.9 }],
  ["Hygrophila Gymnocoronis Persicaria", { ...LANCE, wide: 0.32, size: 1.35 }],
  ["Alternanthera Ammannia", { ...LANCE, wide: 0.26, size: 1.2, wave: 0.07 }],
  ["Bacopa Lysimachia Micranthemum", { ...OVAL, wide: 0.72, size: 0.62, point: 0.7 }],
  ["ludwigia-arcuata", { ...LANCE, wide: 0.09, size: 0.95 }],
  ["ludwigia-inclinata-cuba", { ...LANCE, wide: 0.12, size: 1.2, whorl: 6 }],
  ["Ludwigia Lobelia Cardamine", { ...OVAL, wide: 0.42 }],
  ["rotala-macrandra", { ...OVAL, wide: 0.56, wave: 0.08, size: 0.95 }],
  ["rotala-wallichii rotala-nanjenshan", { ...NEEDLE, size: 0.5, whorl: 8 }],
  ["Rotala Didiplis", { ...LANCE, wide: 0.2, size: 0.62, veins: "none" }],
  ["Cabomba Limnophila", { ...NEEDLE, threads: 9, size: 0.95, whorl: 4 }],
  ["limnophila-aromatica limnophila-hippuridoides", { ...LANCE, wide: 0.13, whorl: 5, size: 0.95 }],
  [
    "Myriophyllum Hottonia Ceratophyllum Proserpinaca",
    { ...NEEDLE, threads: 13, size: 0.72, whorl: 5 },
  ],
  ["Egeria Elodea Lagarosiphon", { ...LANCE, wide: 0.17, size: 0.5, whorl: 5, veins: "none" }],
  ["Mayaca Najas Paepalanthus", { ...NEEDLE, size: 0.46, whorl: 8 }],
  ["Pogostemon", { ...LANCE, wide: 0.09, whorl: 7, size: 0.95, veins: "none" }],
  ["Heteranthera Murdannia Potamogeton", { ...LANCE, wide: 0.09, size: 1.35, veins: "along" }],
  ["eichhornia-diversifolia", { ...LANCE, wide: 0.12, size: 1.35, veins: "along" }],
  [
    "brazilian-pennywort hydrocotyle-japan",
    { ...OVAL, wide: 1.0, at: 0.5, stalk: 0.4, wave: 0.1, point: 0.55, size: 1.05 },
  ],
  [
    "glossostigma monte-carlo hc-cuba pearl-weed waterwort",
    { ...OVAL, wide: 0.62, point: 0.6, stalk: 0.1, veins: "none" },
  ],
  ["Staurogyne", { ...LANCE, wide: 0.34 }],
  ["marsilea-hirsuta marsilea-minuta", { ...OVAL, wide: 0.66, stalk: 0, point: 0.55 }],
];

const bladeOf = (plant: PlantSubject, usual: Blade): Blade => {
  const genus = plant.scientific.split(" ")[0];
  const named =
    BLADES.find(([names]) => names.split(" ").includes(plant.id)) ??
    BLADES.find(([names]) => names.split(" ").includes(genus));
  return { ...usual, ...named?.[1] };
};

/** Shade and light of the leaves for each colour the library uses. */
const LEAF: Record<Plant["colour"], readonly [Rgb, Rgb]> = {
  green: [rgbOf("#3b6b3c"), rgbOf("#86ad5c")],
  red: [rgbOf("#7d2c2b"), rgbOf("#cf6a50")],
  bronze: [rgbOf("#64502f"), rgbOf("#b3924f")],
  purple: [rgbOf("#5d3355"), rgbOf("#ab729a")],
  variegated: [rgbOf("#4b7d4d"), rgbOf("#b9cb93")],
};

interface Leaf {
  kind: "leaf";
  depth: number;
  /** Along the middle from the stalk to the tip. */
  line: Point[];
  outline: Point[];
  blade: Blade;
  tone: Rgb;
}
interface Stalk {
  kind: "stalk";
  depth: number;
  points: Point[];
  width: number;
  tone: Rgb;
}
/** Many fine lines of one colour: roots, needles, the twigs of moss. */
interface Spray {
  kind: "spray";
  depth: number;
  lines: Point[][];
  width: number;
  tone: Rgb;
}
type Part = Leaf | Stalk | Spray;

const heading = (angle: number): Point => [Math.sin(angle), -Math.cos(angle)];

/** A line that starts at an angle, 0 straight up, and turns by `bend` on its way. */
function sprout([x, y]: Point, angle: number, length: number, bend: number, steps = 12): Point[] {
  const out: Point[] = [[x, y]];
  for (let i = 1; i <= steps; i++) {
    const [dx, dy] = heading(angle + bend * (i / steps) ** 1.4);
    x += (dx * length) / steps;
    y += (dy * length) / steps;
    out.push([x, y]);
  }
  return out;
}

function leafOf(
  line: Point[],
  length: number,
  blade: Blade,
  depth: number,
  tone: Rgb,
  turn: number,
): Leaf {
  const k = Math.log(0.5) / Math.log(blade.at);
  const half = (blade.wide * length) / 2;
  const [count, deep] = blade.lobes ?? [0, 0];
  const fine = count ? count * 8 : 22;
  const middle = Array.from({ length: fine + 1 }, (_, i): Point => {
    const j = (i / fine) * (line.length - 1);
    const n = Math.min(line.length - 2, Math.floor(j));
    return [lerp(line[n][0], line[n + 1][0], j - n), lerp(line[n][1], line[n + 1][1], j - n)];
  });
  const outline = sleeve(middle, (t) => {
    const full = blade.heart
      ? Math.sin(Math.PI * (0.32 + 0.68 * t)) ** blade.point
      : Math.sin(Math.PI * clamp(t, 0, 1) ** k) ** blade.point;
    const cut = count
      ? 1 - deep * (0.5 - 0.5 * Math.cos(t * count * Math.PI * 2 + 0.6)) * ramp(1, 0.9, t)
      : 1;
    const wave = (side: number) => 1 + blade.wave * Math.sin(t * 21 + side * 2 + turn * 9);
    const w = Math.max(0.0008, half * full * cut);
    return [w * wave(0), w * wave(1)];
  });
  if (blade.heart) {
    const [a, b] = [outline[0], outline[outline.length - 1]];
    const [dx, dy] = [middle[1][0] - middle[0][0], middle[1][1] - middle[0][1]];
    const l = Math.hypot(dx, dy) || 1;
    const back = (p: Point, s: number): Point => [
      lerp(p[0], middle[0][0], 0.3) - (dx / l) * half * s,
      lerp(p[1], middle[0][1], 0.3) - (dy / l) * half * s,
    ];
    return {
      kind: "leaf",
      depth,
      line: middle,
      outline: soften([middle[0], back(a, 0.75), ...outline, back(b, 0.75)], 2),
      blade,
      tone,
    };
  }
  return { kind: "leaf", depth, line: middle, outline, blade, tone };
}

function grow(plant: PlantSubject, w: number, h: number): Part[] {
  const next = random(hash(plant.id));
  const jitter = (spread: number) => 1 + (next() - 0.5) * 2 * spread;
  const [dark, light] = LEAF[plant.colour];
  const tone = (depth: number, more = 0) =>
    mix(dark, light, clamp(depth * 0.85 + next() * 0.2 + more, 0, 1));
  const parts: Part[] = [];
  const stalk = (points: Point[], width: number, depth: number, colour = mix(dark, light, 0.55)) =>
    parts.push({ kind: "stalk", points, width, depth, tone: colour });
  /** A leaf on its stalk. */
  const leaf = (
    at: Point,
    angle: number,
    length: number,
    bend: number,
    blade: Blade,
    depth: number,
    more = 0,
  ) => {
    const line = sprout(at, angle, length, bend, 14);
    const from = Math.round(blade.stalk * 14);
    if (from) stalk(line.slice(0, from + 1), clamp(length * 0.02, 0.0045, 0.011), depth);
    if (blade.veins === "none" && blade.wide <= 0.05 && !blade.threads) {
      // Needles are too fine for an outline.
      parts.push({
        kind: "spray",
        lines: [line],
        width: Math.max(0.0046, length * blade.wide * 1.3),
        depth,
        tone: tone(depth, more),
      });
      return;
    }
    if (blade.threads) {
      // Threads that fork like a small tree.
      const tip = line[line.length - 1];
      const lines: Point[][] = [line];
      for (let i = 0; i < blade.threads; i++) {
        const t = i / (blade.threads - 1);
        const root = line[Math.round(lerp(1, 9, t))];
        const side = i % 2 ? 1 : -1;
        const long = length * lerp(0.55, 0.28, t);
        const heads = Math.atan2(tip[0] - at[0], -(tip[1] - at[1]));
        lines.push(sprout(root, heads + side * 0.62, long, -side * 0.4, 4));
      }
      parts.push({ kind: "spray", lines, width: 0.0042, depth, tone: tone(depth, more) });
      return;
    }
    parts.push(
      leafOf(line.slice(from), length * (1 - blade.stalk), blade, depth, tone(depth, more), next()),
    );
  };
  const spread = (count: number, each: (t: number, depth: number, i: number) => void) => {
    const order = Array.from({ length: count }, (_, i) => ({
      t: count > 1 ? (i / (count - 1)) * 2 - 1 : 0,
      depth: next(),
      i,
    }));
    for (const { t, depth, i } of order.toSorted((a, b) => a.depth - b.depth)) each(t, depth, i);
  };

  switch (habitOf(plant)) {
    case "rosette": {
      const blade = bladeOf(plant, SWORD);
      const narrow = blade.wide < 0.12;
      spread(narrow ? 24 : 15, (t, depth) => {
        const outer = Math.abs(t);
        const length =
          Math.hypot(h * (1 - outer * 0.5), w * 0.44 * outer) *
          jitter(0.12) *
          (blade.size ?? 1) *
          lerp(1.02, 0.78, depth);
        leaf(
          [t * w * 0.05, 0],
          t * 0.85 + (next() - 0.5) * 0.2,
          length,
          t * (narrow ? 1.1 : 0.75) + (next() - 0.5) * 0.25,
          blade,
          depth,
        );
      });
      break;
    }
    case "ribbon": {
      const blade = bladeOf(plant, RIBBON);
      const slim = blade.wide < 0.09;
      spread(slim ? 19 : 12, (t, depth) => {
        const length = h * lerp(1.06, 0.72, Math.abs(t)) * jitter(0.12);
        // Long leaves are carried by the current and lie over at the top.
        const drift = t * 0.35 + 0.28 + (next() - 0.5) * 0.5;
        const at: Point = [t * w * (slim ? 0.2 : 0.08), 0];
        if (!blade.coil) return leaf(at, t * (slim ? 0.14 : 0.5), length, drift, blade, depth);
        const line = sprout(at, t * 0.14, length, drift * 0.5, 60).map(([x, y], i): Point => [
          x + Math.sin(i * 0.62 + t * 5) * 0.012,
          y,
        ]);
        parts.push(leafOf(line, length, blade, depth, tone(depth), 0));
      });
      break;
    }
    case "lily": {
      const blade = bladeOf(plant, { ...OVAL, wave: 0.05, heart: true });
      const long = plant.scientific.startsWith("Barclaya");
      spread(long ? 11 : 10, (t, depth) => {
        if (long)
          return leaf(
            [0, 0],
            t * 0.8,
            h * jitter(0.15) * lerp(1, 0.75, Math.abs(t)),
            t * 0.7,
            { ...blade, stalk: 0.32 },
            depth,
          );
        const top: Point = [
          t * w * 0.36,
          -h * lerp(0.88, 0.36, Math.abs(t)) * jitter(0.14) * lerp(1, 0.72, depth),
        ];
        stalk(curve([[t * 0.02, 0], [top[0] * 0.3, top[1] * 0.55], top], 8), 0.009, depth * 0.5);
        const r = w * 0.17 * jitter(0.2);
        const tilt = t * 0.55 + (next() - 0.5) * 0.5;
        const [ca, sa] = [Math.cos(tilt), Math.sin(tilt)];
        // A pad seen at a slant, with the cleft where the stalk meets it.
        const pad = blob(
          Array.from({ length: 15 }, (_, k): Point => {
            const a = Math.PI * (0.62 + (k / 14) * 1.76);
            const rim = r * (1 + blade.wave * Math.sin(k * 2.3 + t * 7));
            const [px, py] = [Math.cos(a) * rim, Math.sin(a) * rim * 0.6];
            return [top[0] + px * ca - py * sa, top[1] + px * sa + py * ca];
          }).concat([[top[0], top[1]]]),
          4,
        );
        parts.push({
          kind: "leaf",
          depth,
          line: [top, [top[0], top[1] - r * 0.5]],
          outline: pad,
          blade: { ...blade, veins: "none" },
          tone: tone(depth),
        });
        const veins = Array.from({ length: 9 }, (_, k) => {
          const p = pad[Math.round(((k + 0.7) / 9.6) * (pad.length - 8)) + 2];
          return [top, [lerp(top[0], p[0], 0.86), lerp(top[1], p[1], 0.86)]] as Point[];
        });
        parts.push({ kind: "spray", depth, lines: veins, width: 0.0014, tone: INK });
      });
      break;
    }
    case "stem": {
      const blade = bladeOf(plant, LANCE);
      const whorl = blade.whorl ?? 2;
      const count = clamp(Math.round(w / 0.095), 3, 6);
      spread(count, (t, depth) => {
        const height =
          h * lerp(0.98, 0.68, Math.abs(t) ** 1.3) * jitter(0.14) * lerp(1.04, 0.82, depth);
        const line = sprout(
          [(t * 0.27 + (next() - 0.5) * 0.09) * w, 0],
          t * 0.12 + (next() - 0.5) * 0.12,
          height,
          t * 0.3 + (next() - 0.5) * 0.62,
          40,
        );
        stalk(line, blade.threads ? 0.0062 : 0.0085, depth, mix(dark, light, 0.35));
        const size = Math.min(w * 0.21, h * 0.105) * (blade.size ?? 1);
        const nodes = clamp(Math.round(height / (size * (whorl > 2 ? 0.52 : 0.62))), 7, 26);
        for (let k = 1; k <= nodes; k++) {
          const u = k / nodes;
          const at = line[Math.round(u * 40)];
          const long = size * lerp(1, 0.62, u ** 3) * jitter(0.12);
          // Leaves stand out below and close up at the crown.
          const open = lerp(1.5, 0.55, u ** 2.4);
          const fresh = 0.34 * ramp(0.6, 1, u);
          for (let i = 0; i < whorl; i++) {
            const side = whorl > 1 ? (i / (whorl - 1)) * 2 - 1 : 0;
            const near = 1 - Math.abs(side);
            leaf(
              at,
              side * open + (next() - 0.5) * 0.16,
              long * lerp(1, 0.6, near),
              side * 0.45,
              blade,
              depth,
              fresh,
            );
          }
          // Every other pair of leaves points towards the eye.
          if (whorl === 2 && k % 2)
            leaf(
              at,
              (next() - 0.5) * 0.9,
              long * 0.5,
              0.3,
              { ...blade, wide: blade.wide * 1.5 },
              depth,
              fresh,
            );
        }
      });
      break;
    }
    case "carpet": {
      const round = bladeOf(plant, { ...RIBBON, wide: 0.05, point: 1 });
      const grass = round.wide < 0.12;
      const clover = plant.scientific.startsWith("Marsilea");
      const rosette = plant.id === "downoi" || plant.scientific.startsWith("Helanthium");
      if (grass || rosette)
        spread(rosette ? 34 : 74, (t, depth) => {
          const height = h * lerp(0.96, 0.62, t * t) * jitter(0.22) * lerp(1, 0.7, depth);
          leaf(
            [(t * w) / 2.15 + (next() - 0.5) * 0.02, 0],
            (next() - 0.5) * 0.55,
            height,
            (next() - 0.5) * 0.9,
            { ...round, wide: rosette ? 0.12 : round.wide },
            depth,
          );
        });
      else
        spread(clover ? 24 : 46, (t, depth) => {
          const height = h * lerp(0.86, 0.5, t * t) * jitter(0.25) * lerp(1, 0.42, depth);
          const line = sprout(
            [(t * w) / 2.2, 0],
            (next() - 0.5) * 0.4,
            height,
            (next() - 0.5) * 0.5,
            8,
          );
          stalk(line, 0.0055, depth);
          const top = line[line.length - 1];
          const size = clamp(h * 0.34, 0.03, 0.075) * (round.size ?? 1);
          if (clover)
            for (let k = 0; k < 4; k++)
              leaf(top, -1.35 + k * 0.9 + (next() - 0.5) * 0.2, size * 1.1, 0.1, round, depth);
          else if (round.wide > 0.9)
            leaf(top, (next() - 0.5) * 0.7, size * 1.5, 0, { ...round, stalk: 0 }, depth);
          else
            for (const at of [line[5], top])
              for (const side of [-1, 1])
                leaf(at, side * lerp(1.3, 0.7, next()), size, side * 0.2, round, depth);
        });
      break;
    }
    case "epiphyte": {
      const blade = bladeOf(plant, ANUBIAS);
      const roots = Array.from({ length: 7 }, (_, i) =>
        sprout(
          [lerp(-0.3, 0.3, i / 6) * w, -h * 0.04],
          Math.PI + (next() - 0.5) * 1.2,
          h * 0.1 * jitter(0.4),
          0.6,
          6,
        ),
      );
      parts.push({ kind: "spray", lines: roots, width: 0.006, depth: 0, tone: rgbOf("#8d7a55") });
      stalk(
        curve(
          [
            [-w * 0.34, -h * 0.045],
            [-w * 0.1, -h * 0.06],
            [w * 0.14, -h * 0.045],
            [w * 0.34, -h * 0.07],
          ],
          6,
        ),
        h * 0.045,
        0.1,
        mix(dark, rgbOf("#8d7a55"), 0.45),
      );
      spread(blade.wide < 0.3 ? 17 : 13, (t, depth) => {
        const length =
          Math.hypot(h * lerp(0.94, 0.55, Math.abs(t)), w * 0.2 * Math.abs(t)) *
          jitter(0.14) *
          lerp(1, 0.72, depth);
        leaf(
          [t * w * 0.26, -h * 0.05],
          t * 0.75 + (next() - 0.5) * 0.36,
          length,
          t * 0.7 + (next() - 0.5) * 0.4,
          blade,
          depth,
        );
      });
      break;
    }
    case "fern": {
      const blade = bladeOf(plant, { ...LANCE, stalk: 0.14 });
      if (plant.scientific.startsWith("Lomariopsis")) {
        cushion(26);
        break;
      }
      spread(blade.lobes && blade.wide > 0.3 ? 11 : 17, (t, depth) => {
        const length =
          Math.hypot(h * lerp(1, 0.55, Math.abs(t)), w * 0.36 * Math.abs(t)) *
          jitter(0.12) *
          lerp(1.02, 0.76, depth);
        leaf(
          [t * w * 0.1, 0],
          t * 0.72 + (next() - 0.5) * 0.2,
          length,
          t * 0.55 + (next() - 0.5) * 0.3,
          blade,
          depth,
        );
      });
      break;
    }
    case "moss":
      cushion(74);
      break;
    case "algae-ball": {
      const r = w / 2;
      const ring = Array.from({ length: 26 }, (_, i): Point => {
        const a = (i / 26) * Math.PI * 2;
        const k = r * jitter(0.025) * 0.94;
        return [Math.cos(a) * k, -r + Math.sin(a) * k];
      });
      parts.push({
        kind: "leaf",
        depth: 0.4,
        line: [
          [0, -r],
          [0, -r * 1.4],
        ],
        outline: blob(ring, 3),
        blade: { ...OVAL, veins: "none" },
        tone: mix(dark, light, 0.42),
      });
      for (const depth of [0.15, 0.75])
        parts.push({
          kind: "spray",
          depth,
          width: 0.0062,
          tone: mix(dark, light, depth),
          lines: Array.from({ length: 420 }, () => {
            const a = next() * Math.PI * 2;
            const far = r * Math.sqrt(next()) * 0.97;
            const at: Point = [Math.cos(a) * far, -r + Math.sin(a) * far];
            return sprout(
              at,
              a + Math.PI / 2 + (next() - 0.5) * 1.1,
              r * 0.13 * jitter(0.4),
              0.5,
              3,
            );
          }),
        });
      break;
    }
    case "floating":
      drift();
      break;
  }
  return parts;

  /** Mosses: twigs that rise from a cushion, each branched the way its kind branches. */
  function cushion(count: number): void {
    const { id } = plant;
    const feather = /fissidens|phoenix/.test(id);
    const flame = /flame|erect|spiky|stringy|willow/.test(id);
    const flat = /pellia|subwassertang/.test(id);
    const weeping = id === "weeping-moss" ? 1.1 : 0;
    spread(count, (t, depth) => {
      const rise = Math.sqrt(Math.max(0, 1 - t * t));
      const x = (t * w) / 2.3;
      const root: Point = [x * 0.8, -h * 0.06 * next()];
      const height = h * lerp(0.35, 0.98, rise) * jitter(0.18) * lerp(1, 0.45, depth);
      const angle = t * (flame ? 0.4 : 0.95) + (next() - 0.5) * 0.5;
      const line = sprout(
        root,
        angle,
        height,
        flame ? (next() - 0.5) * 0.9 : t * 0.7 + Math.sign(t || 1) * weeping,
        12,
      );
      const colour = tone(depth);
      if (flat) {
        for (let k = 3; k <= 12; k += 3)
          for (const side of [-1, 1])
            leaf(
              line[k],
              angle + side * 0.7,
              clamp(h * 0.2, 0.03, 0.085),
              side * 0.4,
              { ...OVAL, wide: 0.5, point: 0.6, veins: "none" },
              depth,
            );
        return;
      }
      const lines: Point[][] = [line];
      const twigs = feather ? 24 : flame ? 12 : 16;
      for (let k = 1; k < twigs; k++) {
        const u = k / twigs;
        const at = line[Math.min(11, Math.floor(u * 12))];
        const side = k % 2 ? 1 : -1;
        const long =
          clamp(height * (feather ? 0.2 : 0.36), 0.02, 0.09) *
          (flame ? 0.55 : Math.sin(Math.PI * (0.12 + 0.82 * u)) + 0.2);
        lines.push(
          sprout(
            at,
            angle + side * (flame ? 0.35 : 0.95),
            long,
            side * (flame ? -0.3 : 0.25 + weeping * 0.6),
            4,
          ),
        );
      }
      parts.push({ kind: "spray", lines, width: feather ? 0.0058 : 0.0066, depth, tone: colour });
    });
  }

  /** Floating plants lie on y = 0, the water line, with their roots below. */
  function drift(): void {
    const { scientific, id } = plant;
    const roots = (x: number, y: number, count: number, long: number, colour: Rgb, wide = 0.0042) =>
      parts.push({
        kind: "spray",
        depth: 0,
        width: wide,
        tone: colour,
        lines: Array.from({ length: count }, (_, i) =>
          sprout(
            [x + (i / Math.max(1, count - 1) - 0.5) * 0.05, y],
            Math.PI + (next() - 0.5) * 0.7,
            long * jitter(0.3),
            (next() - 0.5) * 0.9,
            8,
          ),
        ),
      });
    const pale = rgbOf("#b9b48f");
    if (/Pistia|Pontederia/.test(scientific)) {
      const hyacinth = scientific.startsWith("Pontederia");
      roots(0, 0, 30, h * 0.75, hyacinth ? rgbOf("#6b5a72") : pale, 0.005);
      spread(hyacinth ? 11 : 15, (t, depth) => {
        const length =
          Math.hypot(h * lerp(0.62, 0.2, Math.abs(t)), w * 0.42 * Math.abs(t)) *
          lerp(1.05, 0.72, depth);
        const blade: Blade = hyacinth
          ? { ...OVAL, wide: 0.92, stalk: 0.5, point: 0.55, veins: "along" }
          : { ...OVAL, wide: 0.56, at: 0.72, stalk: 0, point: 0.62, veins: "along", wave: 0.04 };
        leaf(
          [t * w * 0.07, -0.01],
          t * 1.15 + (next() - 0.5) * 0.2,
          length,
          t * 0.35,
          blade,
          depth,
        );
      });
      return;
    }
    if (
      /Riccia|Azolla/.test(scientific) ||
      id === "star-duckweed" ||
      id === "floating-antler-fern"
    ) {
      if (id === "floating-antler-fern") roots(0, 0, 24, h * 0.8, pale);
      spread(id === "floating-antler-fern" ? 13 : 30, (t, depth) => {
        if (id === "floating-antler-fern")
          return leaf(
            [t * w * 0.1, 0],
            t * 1.35,
            w * 0.46 * jitter(0.15),
            t * 0.3,
            { ...LANCE, wide: 0.62, stalk: 0.12, lobes: [6, 0.7] },
            depth,
          );
        const at: Point = [(t * w) / 2.2, h * (next() - 0.5) * 0.4];
        for (let k = 0; k < 5; k++)
          leaf(
            at,
            (k - 2) * 0.62 + (next() - 0.5) * 0.4,
            clamp(h * 0.42, 0.045, 0.1),
            0.3,
            {
              ...OVAL,
              wide: scientific.startsWith("Riccia") ? 0.16 : 0.42,
              point: 0.6,
              veins: "none",
            },
            depth,
          );
      });
      return;
    }
    // Pads: seen almost from the side, in small groups.
    const red = id === "red-root-floater";
    const tiny = /Lemna|Landoltia|Spirodela|Wolffia/.test(scientific);
    const pads = tiny ? 9 : scientific.startsWith("Salvinia") ? 8 : 7;
    const r = w / pads / 1.5;
    spread(pads, (t, depth, i) => {
      const x = t * (w / 2 - r);
      const y = (depth - 0.5) * r * 0.5;
      if (!scientific.startsWith("Wolffia"))
        roots(
          x,
          y,
          tiny ? 1 : 7,
          Math.max(h * 0.8, r) * (tiny ? 1 : 0.9),
          red ? rgbOf("#a83a34") : pale,
          tiny ? 0.0055 : 0.0042,
        );
      const cupped = id === "salvinia-cucullata" ? 1.5 : 1;
      const pad = blob(
        Array.from({ length: 10 }, (_, k): Point => {
          const a = (k / 10) * Math.PI * 2;
          return [
            x + Math.cos(a) * r * 1.12,
            y - r * 0.12 + Math.sin(a) * r * (Math.sin(a) < 0 ? 0.5 * cupped : 0.24),
          ];
        }),
        4,
      );
      parts.push({
        kind: "leaf",
        depth,
        line: [
          [x - r, y - r * 0.12],
          [x + r, y - r * 0.12],
        ],
        outline: pad,
        blade: { ...OVAL, veins: scientific.startsWith("Salvinia") ? "across" : "along" },
        tone: tone(depth, i % 2 ? 0.1 : 0),
      });
    });
  }
}

/** A plate that knows how large the drawn plant is at full growth, for showing plants to scale. */
export interface PlantPlate extends Plate {
  widthCm: number;
  heightCm: number;
}

const REST = 0.42;
/** Duckweeds are measured by the leaf. This many side by side make the patch on the plate. */
const LEAVES = 6;

/** The plate of a plant, and its size in the tank. Extreme carpets and ribbons are eased towards a square. */
export function plantPlate(plant: PlantSubject): PlantPlate {
  const [wide, tall] = [Math.max(plant.widthCm[1], 0.5), Math.max(plant.heightCm[1], 0.5)];
  const ratio = clamp(wide / tall, REST, 3);
  const [w, h] = ratio > 1 ? [1, 1 / ratio] : [ratio, 1];
  const parts = grow(plant, w, h);
  const ends = parts.flatMap((p) =>
    p.kind === "leaf" ? p.outline : p.kind === "stalk" ? p.points : p.lines.flat(),
  );
  const box = boxOf(ends, 0.006);
  const spots = /tiger|ozelot|leopard/i.test(plant.name);
  const streaks = plant.colour === "variegated";
  const lace = plant.id === "madagascar-lace-plant";
  const oneLeaf = /Lemna minor|Landoltia|Spirodela|Wolffia/.test(plant.scientific);
  const cm = oneLeaf ? (plant.widthCm[1] * LEAVES) / w : tall / h;

  return {
    box,
    widthCm: (box[2] - box[0]) * cm,
    heightCm: (box[3] - box[1]) * cm,
    print(c, scale) {
      const b = new Bench(c, scale, hash(plant.id));
      const { cut, noise } = b;
      for (const part of parts) {
        const colour = mix(part.tone, INK, 0.16 * (1 - part.depth));
        if (part.kind === "stalk")
          b.limb(part.points, (t) => part.width * (1 - t * 0.35), colour, 0.8);
        else if (part.kind === "spray") {
          const under = new Ink(0);
          const lines = new Ink(0);
          const width = Math.max(part.width, cut.px * 0.95);
          for (const line of part.lines) {
            if (width * scale > 2.6) under.line(line, (t) => width * (1 - t * 0.5) + cut.line);
            lines.line(line, (t) => width * (1 - t * 0.55));
          }
          under.print(c, css(INK, 0.6));
          lines.print(
            c,
            css(part.tone === INK ? INK : mix(colour, PAPER, 0.12), part.tone === INK ? 0.8 : 1),
          );
        } else leaf(part, colour);
      }

      function leaf({ line, outline, blade }: Leaf, colour: Rgb): void {
        const path = trace(new Path2D(), outline);
        const [a, z] = [line[0], line[line.length - 1]];
        const long = Math.hypot(z[0] - a[0], z[1] - a[1]) * scale;
        const across = long * blade.wide;
        c.fillStyle = css(PAPER);
        c.fill(path);
        const flow = c.createLinearGradient(a[0], a[1], z[0], z[1]);
        const seed = noise(a[0] * 40, z[1] * 40);
        flow.addColorStop(0, css(mix(colour, INK, 0.1), 0.95));
        flow.addColorStop(0.45 + 0.2 * seed, css(colour, 0.82));
        flow.addColorStop(1, css(mix(colour, PAPER, 0.12), 0.92));
        c.fillStyle = flow;
        c.fill(path);
        const ink = new Ink(cut.px * 0.16);
        const half = outline.length / 2;
        if (across > 3.2 && blade.veins !== "none") {
          // The half that turns away from the light.
          const lower = [...line, ...outline.slice(Math.ceil(half))];
          c.fillStyle = css(INK, 0.13);
          c.fill(trace(new Path2D(), lower));
        }
        if (long > 34 && (streaks || spots)) {
          c.save();
          c.clip(path);
          const marks = new Ink(0);
          const count = Math.round(clamp(long / 6, 5, 40));
          for (let i = 0; i < count; i++) {
            const p = line[Math.floor(noise(i * 5.3, seed * 90) * line.length) % line.length];
            const off = (noise(i * 2.9, seed * 70 + 5) - 0.5) * across * 1.1 * cut.px;
            marks.dot(
              p[0] + off,
              p[1] + off * 0.4,
              across * cut.px * (spots ? 0.045 : 0.1) * (0.6 + noise(i, 3)),
            );
          }
          marks.print(c, spots ? css(mix(INK, [120, 40, 30], 0.45), 0.62) : css(PAPER, 0.72));
          c.restore();
        }
        if (across > 2.4)
          ink.line(line, (t) => (cut.hair + across * cut.px * 0.02) * (1.15 - t * 0.8));
        if (across > 8 && blade.veins === "along") {
          for (const q of [-0.62, -0.32, 0.32, 0.62])
            ink.line(
              line.map((p, i): Point => {
                const edge =
                  q < 0
                    ? outline[Math.round((i / (line.length - 1)) * (half - 1))]
                    : outline[
                        outline.length - 1 - Math.round((i / (line.length - 1)) * (half - 1))
                      ];
                return [lerp(p[0], edge[0], Math.abs(q)), lerp(p[1], edge[1], Math.abs(q))];
              }),
              swell(cut.hair * 0.9),
            );
        }
        if (across > 7 && (blade.veins === "across" || lace)) {
          const count = Math.round(clamp(long / (lace ? 5 : 8), 4, 22));
          for (let i = 1; i < count; i++) {
            const t = i / count;
            const n = Math.floor(t * (line.length - 2));
            const root = line[n];
            const reach = Math.min(
              half - 1,
              Math.round(
                (n + line.length * (lace ? 0.02 : 0.13)) * ((half - 1) / (line.length - 1)),
              ),
            );
            for (const side of [0, 1]) {
              const edge = side ? outline[outline.length - 1 - reach] : outline[reach];
              if (edge)
                ink.line(
                  [
                    root,
                    [lerp(root[0], edge[0], 0.5), lerp(root[1], edge[1], 0.46)],
                    [lerp(root[0], edge[0], 0.93), lerp(root[1], edge[1], 0.93)],
                  ],
                  tail(cut.hair * (side ? 1.15 : 0.9)),
                );
            }
          }
          if (lace) {
            // Nothing but veins: water shows between them.
            c.save();
            c.clip(path);
            c.globalCompositeOperation = "destination-out";
            const holes = new Ink(0);
            for (let i = 1; i < count; i++)
              for (const q of [-0.7, -0.38, 0.38, 0.7]) {
                const n = Math.floor(((i - 0.5) / count) * (half - 1));
                const p =
                  line[
                    Math.min(line.length - 1, Math.floor(((i - 0.5) / count) * (line.length - 1)))
                  ];
                const edge = q < 0 ? outline[n] : outline[outline.length - 1 - n];
                holes.dot(
                  lerp(p[0], edge[0], Math.abs(q)),
                  lerp(p[1], edge[1], Math.abs(q)),
                  Math.min(across * 0.085, 2.4 * (long / count / 5)) * cut.px,
                );
              }
            holes.print(c, "#000");
            c.restore();
          }
        }
        ink.line([...outline, outline[0]], cut.line * clamp(0.45 + across / 26, 0.5, 1.15));
        ink.print(c, css(INK, 0.86));
      }
    },
  };
}
