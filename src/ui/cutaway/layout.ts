import type { Species } from "../../data/schema";
import { clamp, hash, lerp, random } from "../figures/shapes";

/** Centimetres throughout. x runs from the inside of the left pane, y is height above the tank floor. */

export interface Shoal {
  /** Unique per shoal; also seeds the layout, so the same tank always looks the same. */
  key: string;
  count: number;
  lengthCm: number;
  heightCm: number;
  levels: readonly Species["levels"][number][];
  /** Sits on the bottom instead of swimming above it. */
  rests: boolean;
  /** Keeps together as a school. */
  schools: boolean;
  /** The animal, when several shoals may be of the same one: those that live here, and those being considered. */
  kind?: string;
}

export interface TankBox {
  lengthCm: number;
  /** Height of the water line above the floor. */
  waterCm: number;
  frontCm: number;
  backCm: number;
}

export interface Spot {
  shoal: string;
  index: number;
  /** Centre of the animal. */
  x: number;
  y: number;
  /** Faces right. Pictures face left. */
  flip: boolean;
  /** Degrees, nose up is positive. */
  tilt: number;
}

interface Body extends Spot {
  /** Already lives there, so it does not make room for newcomers. */
  fixed: boolean;
  a: number;
  b: number;
  low: number;
  high: number;
  left: number;
  right: number;
}

/** Share of the free water each level covers, measured from the bed up. */
const BAND = { bottom: [0, 0.36], mid: [0.3, 0.76], top: [0.66, 1] } as const;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** Shoal centres, largest shoal first, as a share of the tank length. Uneven on purpose. */
const CENTRES = [0.4, 0.7, 0.24, 0.56, 0.82, 0.33, 0.63];
const ROUNDS = 90;
const MAX_FIGURES = 260;

/** Fins are thin and may overlap a neighbour's a little; bodies may not. */
const CLEAR_LENGTH = 0.53;
const CLEAR_HEIGHT = 0.42;

/** Limits how many figures are drawn while keeping the mix of species. */
export function shownCounts(counts: readonly number[], limit = MAX_FIGURES): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  return total <= limit
    ? [...counts]
    : counts.map((n) => Math.max(1, Math.round((n * limit) / total)));
}

function place(shoal: Shoal, box: TankBox, order: number): Body[] {
  const seed = hash(shoal.key);
  const next = random(seed);
  const { count, lengthCm: long, heightCm: tall } = shoal;
  const [left, right] =
    long < box.lengthCm
      ? [long / 2, box.lengthCm - long / 2]
      : [box.lengthCm / 2, box.lengthCm / 2];

  const bed = shoal.rests ? box.frontCm : lerp(box.frontCm, box.backCm, 0.5);
  const free = Math.max(0, box.waterCm - bed);
  let low: number;
  let high: number;
  if (shoal.rests) {
    low = box.frontCm + tall / 2 - 0.3;
    // Farther back they would lie on the face of a stone.
    high = lerp(box.frontCm, box.backCm, 0.4) + tall / 2 - 0.3;
  } else {
    low = bed + free * Math.min(...shoal.levels.map((level) => BAND[level][0])) + tall / 2;
    high = bed + free * Math.max(...shoal.levels.map((level) => BAND[level][1])) - tall / 2 - 0.4;
  }
  // An animal taller than its share of the water takes the middle of what there is.
  if (low > high)
    low = high = clamp(
      (low + high) / 2,
      bed + tall / 2,
      Math.max(bed + tall / 2, box.waterCm - tall / 2),
    );

  // Loose spacing: about a third of a body length between neighbours.
  const room = count * long * 1.34 * tall * 0.98;
  const reach = (right - left) / 2;
  let ry = Math.min((high - low) / 2, Math.sqrt(room / (Math.PI * 2.4)));
  let rx = Math.min(reach, room / (Math.PI * Math.max(ry, tall * 0.4)));
  if (shoal.rests || !shoal.schools) {
    ry = (high - low) / 2;
    rx = Math.min(reach, Math.max(rx, box.lengthCm * 0.36));
  }
  const cx = clamp(
    box.lengthCm * CENTRES[order % CENTRES.length] + (next() - 0.5) * box.lengthCm * 0.06,
    left + rx,
    right - rx,
  );
  const cy = (low + high) / 2;
  const turn = next() * Math.PI * 2;
  const heading = seed % 2 === 0;

  return Array.from({ length: count }, (_, index): Body => {
    const r = count === 1 ? 0 : Math.sqrt((index + 0.5) / count);
    const angle = index * GOLDEN + turn;
    const strays = next() < (shoal.schools ? 0.09 : 0.45);
    return {
      shoal: shoal.key,
      index,
      x: clamp(cx + rx * r * Math.cos(angle) + (next() - 0.5) * long * 0.7, left, right),
      y: clamp(cy + ry * r * Math.sin(angle) + (next() - 0.5) * tall * 0.7, low, high),
      flip: strays ? !heading : heading,
      tilt: shoal.rests ? 0 : (next() - 0.5) * 9,
      fixed: false,
      a: long * CLEAR_LENGTH,
      b: tall * CLEAR_HEIGHT,
      low,
      high,
      left,
      right,
    };
  });
}

/** Pushes overlapping animals apart until they clear each other or run out of water. */
function settle(bodies: Body[]): void {
  const moving = bodies.filter((body) => !body.fixed);
  const others = [...moving, ...bodies.filter((body) => body.fixed)];
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false;
    for (let i = 0; i < moving.length; i++) {
      const p = moving[i];
      for (let j = i + 1; j < others.length; j++) {
        const q = others[j];
        const w = p.a + q.a;
        const h = p.b + q.b;
        const u = (q.x - p.x) / w;
        const v = (q.y - p.y) / h;
        if (u >= 1 || u <= -1 || v >= 1 || v <= -1) continue;
        const d = Math.hypot(u, v);
        if (d >= 1) continue;
        moved = true;
        // Two animals on the very same spot part sideways.
        const nu = d > 1e-4 ? u / d : i % 2 ? 1 : -1;
        const nv = d > 1e-4 ? v / d : 0;
        const push = (1 - d) * (q.fixed ? 0.64 : 0.32);
        p.x = clamp(p.x - nu * push * w, p.left, p.right);
        p.y = clamp(p.y - nv * push * h, p.low, p.high);
        if (q.fixed) continue;
        q.x = clamp(q.x + nu * push * w, q.left, q.right);
        q.y = clamp(q.y + nv * push * h, q.low, q.high);
      }
    }
    if (!moved) return;
  }
}

/**
 * Finds a place for every animal at its own level. Shoals stay together and nobody overlaps while
 * there is room. In an overstocked tank they do overlap, which is the point of drawing it to scale.
 * Animals with a place in `kept` stay there, and only the others look for one.
 */
export function arrange(
  shoals: readonly Shoal[],
  box: TankBox,
  kept: readonly Spot[] = [],
): Spot[] {
  const swimming = shoals
    .filter((s) => !s.rests)
    .sort(
      (a, b) =>
        b.count * b.lengthCm * b.heightCm - a.count * a.lengthCm * a.heightCm ||
        (a.key < b.key ? -1 : 1),
    );
  const resting = shoals.filter((s) => s.rests);
  const places = new Map(kept.map((spot) => [`${spot.shoal} ${spot.index}`, spot]));
  const bodies = [...swimming, ...resting].flatMap((shoal) =>
    place(shoal, box, shoal.rests ? resting.indexOf(shoal) + 1 : swimming.indexOf(shoal)).map(
      (body): Body => {
        const old = places.get(`${body.shoal} ${body.index}`);
        return old ? { ...body, ...old, fixed: true } : body;
      },
    ),
  );
  settle(bodies);
  return bodies.map(({ shoal, index, x, y, flip, tilt }) => ({ shoal, index, x, y, flip, tilt }));
}

/**
 * The places that stay when the stock changes from `before` to `after`: everybody who is still there keeps his own,
 * and animals that were only considered keep theirs when they are added.
 */
export function placesKept(
  spots: readonly Spot[],
  before: readonly Shoal[],
  after: readonly Shoal[],
): Spot[] {
  const was = new Map(before.map((shoal) => [shoal.key, shoal]));
  const count = new Map(after.map((shoal) => [shoal.key, shoal.count]));
  /** Of the same animal, and no longer wanted where they were. */
  const free = (kind: string | undefined) =>
    spots.filter(
      (spot) =>
        kind !== undefined &&
        was.get(spot.shoal)?.kind === kind &&
        spot.index >= (count.get(spot.shoal) ?? 0),
    );
  return after.flatMap((shoal) => {
    const old = was.get(shoal.key);
    const same = old?.lengthCm === shoal.lengthCm && old.heightCm === shoal.heightCm;
    const own = same ? spots.filter((s) => s.shoal === shoal.key && s.index < shoal.count) : [];
    const joining = free(shoal.kind)
      .filter((spot) => spot.shoal !== shoal.key)
      .slice(0, shoal.count - own.length)
      .map((spot, i): Spot => ({ ...spot, shoal: shoal.key, index: own.length + i }));
    return [...own, ...joining];
  });
}

const BED_COLUMNS = 32;
const BED_ROWS = 16;

/** Height of the bed at a point of the floor plan: u from left to right, v from back to front, 0..1. Matches the 3D bed. */
export function bedHeight(
  bed: { frontCm: number; backCm: number; sculpt: readonly number[] },
  u: number,
  v: number,
): number {
  const back = 1 - clamp(v, 0, 1);
  const s = clamp((back - 0.1) / 0.85, 0, 1);
  const slope =
    bed.frontCm + (bed.backCm - bed.frontCm) * (back * 0.55 + 0.45 * s * s * (3 - 2 * s));
  if (bed.sculpt.length < BED_COLUMNS * BED_ROWS) return Math.max(0, slope);
  const column = Math.round(clamp(u, 0, 1) * (BED_COLUMNS - 1));
  const row = Math.round(clamp(v, 0, 1) * (BED_ROWS - 1));
  return Math.max(0, slope + bed.sculpt[row * BED_COLUMNS + column]);
}

/** Tick distances for a ruler: at least `minPx` between labels. Both in the unit on screen. */
export function rulerSteps(
  pxPerUnit: number,
  inches: boolean,
  minPx = 44,
): { label: number; tick: number } {
  const options = inches
    ? [
        { label: 2, tick: 1 },
        { label: 6, tick: 1 },
        { label: 12, tick: 2 },
        { label: 24, tick: 6 },
      ]
    : [
        { label: 5, tick: 1 },
        { label: 10, tick: 2 },
        { label: 20, tick: 5 },
        { label: 50, tick: 10 },
      ];
  return options.find((option) => option.label * pxPerUnit >= minPx) ?? options[options.length - 1];
}
