import type { Feet } from "./items";
import type { Body } from "./falling";

/**
 * The shallow hollow and the raised rim that a thing leaves in loose gravel. Both follow from where things stand now, so
 * they are worked out anew and never saved with the shape that somebody gave the bed by hand.
 */

const SIDES = 24;

/** Where one thing presses on the bed. */
export interface Print {
  x: number;
  z: number;
  /** Distance of its foot from the middle in every direction, m. */
  outline: Float32Array;
  /** The farthest of them. */
  reach: number;
  /** Hollow under the foot and rim around it, m. */
  depth: number;
  rim: number;
  /** Half the width of the rim, m. */
  wide: number;
}

export interface Ground {
  /** Size of one grain, m. */
  grain: number;
  /** 1 for loose soil, less for what packs together. */
  loose: number;
}

/** How the beds behave. Fine sand packs, soil gives way, large gravel hardly moves but shows every grain. */
export const groundOf = (asset: string): Ground =>
  /gravel/.test(asset)
    ? { grain: 0.0032, loose: 0.85 }
    : /soil/.test(asset)
      ? { grain: 0.00155, loose: 1.15 }
      : /aragonite/.test(asset)
        ? { grain: 0.00155, loose: 0.95 }
        : { grain: 0.0008, loose: 0.9 };

/** The outline of a foot, turned and scaled, as a distance for each direction. */
export function outlineOf(
  points: Feet["points"],
  rotY: number,
  scale: number,
  least: number,
): Float32Array {
  const out = new Float32Array(SIDES).fill(-1),
    cos = Math.cos(rotY) * scale,
    sin = Math.sin(rotY) * scale;
  for (const [x, z] of points) {
    const wx = x * cos + z * sin,
      wz = z * cos - x * sin,
      k = Math.round(((Math.atan2(wz, wx) / (2 * Math.PI) + 1) % 1) * SIDES) % SIDES;
    out[k] = Math.max(out[k], Math.hypot(wx, wz));
  }
  // Directions without a foot of their own lie between their neighbours.
  const known = [...out.keys()].filter((k) => out[k] >= 0);
  if (!known.length) return out.fill(least);
  for (let k = 0; k < SIDES; k++) {
    if (out[k] >= 0) continue;
    const after = known.find((n) => n > k) ?? known[0] + SIDES,
      before = known.findLast((n) => n < k) ?? known.at(-1)! - SIDES,
      t = (k - before) / (after - before);
    out[k] = out[(before + SIDES) % SIDES] * (1 - t) + out[after % SIDES] * t;
  }
  return out.map((v) => Math.max(least, v));
}

/** What a thing of this weight does to the bed under it. `cell` is the finest shape the bed can show, m. */
export function printOf(
  body: Body,
  at: { x: number; z: number; rotY: number; scale: number },
  feet: Feet | undefined,
  ground: Ground,
  cell: number,
): Print {
  const plant = body.stuff === "plant",
    points = feet?.points ?? [],
    least = plant ? 0.004 : Math.min(0.012, body.radius),
    outline = outlineOf(points, at.rotY, at.scale, least),
    wide = Math.max(
      cell * 1.5,
      plant ? 0.012 : 0.007 + Math.min(0.008, body.radius * 0.1),
      ground.grain * 3,
    ),
    // Weight in water on the area it stands on, kg/m².
    pressure = (body.mass * Math.max(0.06, 1 - 1000 / body.density)) / (Math.PI * body.radius ** 2),
    depth = plant
      ? 0
      : Math.min(0.009, Math.max(ground.grain * 0.6, 0.00042 * Math.sqrt(Math.max(0, pressure)))) *
        ground.loose;
  return {
    x: at.x,
    z: at.z,
    outline,
    reach: Math.max(...outline),
    depth,
    rim: plant ? Math.min(0.0045, 0.002 + body.height * 0.012) * ground.loose : depth * 0.62,
    wide,
  };
}

/** How far around its middle a print changes the bed, m. */
export const spanOf = (p: Print) => p.reach + p.wide * 3.2;

/** What one print does to the height of the bed at a point, m. */
export function dentAt(p: Print, x: number, z: number): number {
  const dx = x - p.x,
    dz = z - p.z,
    d = Math.hypot(dx, dz);
  if (d > spanOf(p)) return 0;
  const turn = ((Math.atan2(dz, dx) / (2 * Math.PI) + 1) % 1) * SIDES,
    k = Math.floor(turn) % SIDES,
    t = turn - Math.floor(turn),
    edge = p.outline[k] * (1 - t) + p.outline[(k + 1) % SIDES] * t,
    // Outside the foot, in rim widths.
    out = (d - edge) / p.wide;
  if (p.depth === 0) return p.rim * Math.exp(-(Math.max(0, out) ** 2));
  const inside = 1 / (1 + Math.exp((out + 0.25) * 6)),
    q = (out - 0.95) / 0.75;
  return -p.depth * inside + p.rim * Math.exp(-q * q) * (1 - inside);
}

/** Seconds in which the bed gives way under a weight, and in which grains roll back into a hollow. */
const YIELD = 0.07;
const REFILL = 1.7;

/** Moves the bed towards the shape that the prints ask for. Returns 0 once it is there, 1 while grains roll back, 2 while it gives way. */
export function relax(
  now: Float32Array,
  to: Float32Array,
  dt: number,
  from = 0,
  until = now.length,
): 0 | 1 | 2 {
  const fast = 1 - Math.exp(-dt / YIELD),
    slow = 1 - Math.exp(-dt / REFILL);
  let busy: 0 | 1 | 2 = 0;
  for (let i = from; i < until; i++) {
    const gap = to[i] - now[i];
    if (gap === 0) continue;
    if (Math.abs(gap) < 6e-5) {
      now[i] = to[i];
      continue;
    }
    // Whatever goes back towards level ground does so slowly.
    const gives = Math.abs(to[i]) > Math.abs(now[i]) || to[i] * now[i] < 0;
    now[i] += gap * (gives ? fast : slow);
    if (gives) busy = 2;
    else busy ||= 1;
  }
  return busy;
}
