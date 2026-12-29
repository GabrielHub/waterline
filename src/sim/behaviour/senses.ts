import { Mode } from "./herd.ts";
import { Mood } from "./moods.ts";
import type { Scene } from "./scene.ts";
import { LAZY } from "./scene.ts";
import type { Traits } from "./traits.ts";
import type { Food } from "./types.ts";
import { length2, length3 } from "./maths.ts";

/** What one animal notices about its neighbours in this step. Reused, never allocated while running. */
export interface Percept {
  /** Push away from anyone too close. */
  sx: number;
  sy: number;
  sz: number;
  /** Contact correction between actual bodies, in metres. */
  contactX: number;
  contactY: number;
  contactZ: number;
  /** Mean heading of schoolmates. */
  ax: number;
  ay: number;
  az: number;
  /** Mean offset to schoolmates. */
  cx: number;
  cy: number;
  cz: number;
  mates: number;
  /** Closest animal of the same kind, or -1. */
  nearest: number;
  /** A frightened neighbour, or -1. */
  alarmed: number;
  /** Neighbours that are eating. */
  eaters: number;
}

export const percept: Percept = {
  sx: 0,
  sy: 0,
  sz: 0,
  contactX: 0,
  contactY: 0,
  contactZ: 0,
  ax: 0,
  ay: 0,
  az: 0,
  cx: 0,
  cy: 0,
  cz: 0,
  mates: 0,
  nearest: -1,
  alarmed: -1,
  eaters: 0,
};

export function perceive(sc: Scene, i: number, t: Traits): Percept {
  const { herd: h, grid } = sc;
  const k = i * 3;
  const L = h.size[i];
  const px = h.position[k];
  const py = h.position[k + 1];
  const pz = h.position[k + 2];
  const fx = h.forward[k];
  const fy = h.forward[k + 1];
  const fz = h.forward[k + 2];
  const kind = h.stockIndex[i];
  const schools = t.cohesion > 0;
  const social = schools ? Math.min(0.22, 0.03 + 5 * L * t.spacing) : 0;
  const reach = Math.min(0.4, Math.max(social, 0.5 * (L + sc.longest) + 0.02));
  const p = percept;
  p.sx = p.sy = p.sz = p.ax = p.ay = p.az = p.cx = p.cy = p.cz = 0;
  p.contactX = p.contactY = p.contactZ = 0;
  p.mates = p.eaters = 0;
  p.nearest = p.alarmed = -1;
  let nearest = Infinity;
  let weight = 0;

  const x1 = grid.x(px + reach);
  const y1 = grid.y(py + reach);
  const z1 = grid.z(pz + reach);
  const x0 = grid.x(px - reach);
  const y0 = grid.y(py - reach);
  for (let cz = grid.z(pz - reach); cz <= z1; cz++) {
    for (let cy = y0; cy <= y1; cy++) {
      const row = (cz * grid.ny + cy) * grid.nx;
      // Cells along x are contiguous, so one run of items covers the whole row.
      const end = grid.start[row + x1 + 1];
      for (let q = grid.start[row + x0]; q < end; q++) {
        const j = grid.items[q];
        if (j === i || h.wait[j] > 0) continue;
        const dx = h.position[j * 3] - px;
        const dy = h.position[j * 3 + 1] - py;
        const dz = h.position[j * 3 + 2] - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > reach * reach) continue;
        const d = Math.sqrt(d2) || 1e-5;
        const other = h.size[j];
        const same = h.stockIndex[j] === kind;
        const mood = h.mood[j];
        if (!t.footed && h.lift[i] === 0 && h.lift[j] === 0 && d < 0.6 * (L + other))
          separate(sc, i, j, dx, dy, dz);

        let room = 0.5 * (L + other) * (same ? t.spacing * 0.95 : 1);
        if (!same) {
          if (sc.traits[h.stockIndex[j]].predator && other > 2.5 * L) room += 0.8 * other;
          else if (L > 2.5 * other) room *= 0.5;
          if (h.mode[j] === Mode.cling) room *= 0.4;
        }
        if (d < room) {
          const w = (1 - d / room) / d;
          p.sx -= dx * w;
          p.sy -= dy * w;
          p.sz -= dz * w;
        }
        if (mood === Mood.startled && d < 0.05 + 5 * Math.max(L, other)) p.alarmed = j;
        if (!same) continue;
        if (mood === Mood.feeding) p.eaters++;
        if (d < nearest) {
          nearest = d;
          p.nearest = j;
        }
        if (d < social && mood === Mood.schooling) {
          // Fish follow the ones they can see ahead more than the ones behind.
          const w = 1 + 0.6 * ((dx * fx + dy * fy + dz * fz) / d);
          weight += w;
          p.ax += h.forward[j * 3] * w;
          p.ay += h.forward[j * 3 + 1] * w;
          p.az += h.forward[j * 3 + 2] * w;
          p.cx += dx * w;
          p.cy += dy * w;
          p.cz += dz * w;
          p.mates++;
        }
      }
    }
  }
  if (weight > 0) {
    const m = 1 / weight;
    p.ax *= m;
    p.ay *= m;
    p.az *= m;
    p.cx *= m;
    p.cy *= m;
    p.cz *= m;
  }
  return p;
}

/** Closest approach of the two body axes. Use a wider berth vertically for
 * deep-bodied fish. The smaller swimmer yields more, and neither changes heading abruptly. */
function separate(sc: Scene, i: number, j: number, x: number, y: number, z: number) {
  const h = sc.herd;
  const left = sc.traits[h.stockIndex[i]],
    right = sc.traits[h.stockIndex[j]];
  const attached = h.mode[i] === Mode.cling;
  if (right.footed || (attached && h.mode[j] !== Mode.cling)) return;
  const f = h.forward,
    a = 3 * i,
    b = 3 * j;
  const L = h.size[i],
    M = h.size[j];
  const parallel = f[a] * f[b] + f[a + 1] * f[b + 1] + f[a + 2] * f[b + 2];
  const da = f[a] * x + f[a + 1] * y + f[a + 2] * z;
  const db = f[b] * x + f[b + 1] * y + f[b + 2] * z;
  // Solve the closest pair on the infinite lines, then clamp to the trunks.
  const s = Math.max(
    -0.37 * L,
    Math.min(0.37 * L, (da - parallel * db) / Math.max(1e-6, 1 - parallel * parallel)),
  );
  const t = Math.max(-0.37 * M, Math.min(0.37 * M, s * parallel - db));
  const u = Math.max(-0.37 * L, Math.min(0.37 * L, t * parallel + da));
  let nx = u * f[a] - t * f[b] - x,
    ny = u * f[a + 1] - t * f[b + 1] - y,
    nz = u * f[a + 2] - t * f[b + 2] - z;
  if (h.mode[i] === Mode.ground && h.mode[j] === Mode.ground) ny = 0;
  const up = h.up;
  // Two attached grazers slide apart along the rock or pane, keeping their grip.
  if (attached) {
    const normal = nx * up[a] + ny * up[a + 1] + nz * up[a + 2];
    nx -= normal * up[a];
    ny -= normal * up[a + 1];
    nz -= normal * up[a + 2];
  }
  const gap = length3(nx, ny, nz);
  if (gap < 1e-6) {
    // Use a common frame even when the swimmers face opposite ways.
    const base = Math.min(a, b),
      sign = i < j ? 1 : -1;
    nx = sign * (f[base + 1] * up[base + 2] - f[base + 2] * up[base + 1]);
    ny = sign * (f[base + 2] * up[base] - f[base] * up[base + 2]);
    nz = sign * (f[base] * up[base + 1] - f[base + 1] * up[base]);
  } else {
    nx /= gap;
    ny /= gap;
    nz /= gap;
  }
  const va = Math.abs(up[a] * nx + up[a + 1] * ny + up[a + 2] * nz);
  const vb = Math.abs(up[b] * nx + up[b + 1] * ny + up[b + 2] * nz);
  const overlap =
    L * Math.max(0.11, left.side, left.top * va) +
    M * Math.max(0.11, right.side, right.top * vb) -
    gap;
  if (overlap <= 0) return;
  const push = overlap * (!attached && h.mode[j] === Mode.cling ? 1 : M / (L + M));
  percept.contactX += nx * push;
  percept.contactY += ny * push;
  percept.contactZ += nz * push;
}

/** Can this animal get at a piece of food where it is now? */
function reachable(sc: Scene, i: number, t: Traits, y: number, floor: number): boolean {
  const L = sc.herd.size[i];
  const height = y - floor;
  if (t.grounded || t.style === "snail") return height < 0.02 + 0.5 * L;
  if (t.style === "clinger" || t.style === "shrimp") return height < 0.015 + L;
  const share = height / Math.max(0.02, sc.field.waterY - floor);
  // Surface feeders will not go to the bottom; everyone else will go most places for a meal.
  return t.low > 0.6 ? share > 0.45 : t.high < 0.4 ? share < 0.6 : true;
}

/** Too close to the body to be reached by turning towards it. */
export function underBelly(sc: Scene, i: number, it: Food, distance: number): boolean {
  const { size, position, forward } = sc.herd;
  if (distance > 0.75 * size[i]) return false;
  const k = i * 3;
  const ahead =
    (it.x - position[k]) * forward[k] +
    (it.y - position[k + 1]) * forward[k + 1] +
    (it.z - position[k + 2]) * forward[k + 2];
  return ahead < 0.7 * distance;
}

/**
 * Look and smell for food. Clear water is seen through from end to end, but what is near and in view is noticed first;
 * smell reaches everybody and takes a while. Neighbours that are already eating give it away.
 */
export function senseFood(sc: Scene, i: number, t: Traits, dt: number, eaters: number): void {
  const { herd: h, food } = sc;
  const k = i * 3;
  const x = h.position[k];
  const y = h.position[k + 1];
  const z = h.position[k + 2];
  let best = -1;
  let bestCost = Infinity;
  let bestDistance = 0;
  for (let j = 0; j < food.length && j < sc.claims.length; j++) {
    const it = food[j];
    if (!it.alive) continue;
    const floor = sc.field.floor(it.x, it.z);
    if (!reachable(sc, i, t, it.y, floor)) continue;
    const d = Math.sqrt((it.x - x) ** 2 + (it.y - y) ** 2 + (it.z - z) ** 2);
    // Prefer pieces nobody else is on and stick with a choice. What lies under the own belly is out of
    // reach of the mouth until the animal has swum on and come round.
    let cost = d * (1 + 0.3 * Math.min(4, sc.claims[j])) + 0.01 * sc.claims[j];
    if (j === h.meal[i]) cost *= 0.6;
    if (underBelly(sc, i, it, d)) cost += 3 * h.size[i];
    if (cost < bestCost) {
      bestCost = cost;
      best = j;
      bestDistance = d;
    }
  }
  if (best < 0) {
    h.noticed[i] = 0;
    h.meal[i] = -1;
    return;
  }
  const it = food[best];
  const facing =
    ((it.x - x) * h.forward[k] + (it.y - y) * h.forward[k + 1] + (it.z - z) * h.forward[k + 2]) /
    (bestDistance || 1);
  const inView = facing > -0.35 ? 1 : 0.25;
  const sight = t.style === "snail" ? 0 : (1.8 * inView) / (0.3 + (bestDistance / 0.34) ** 2);
  const smell = t.style === "snail" ? 0.05 : t.grounded || t.style === "shrimp" ? 0.22 : 0.12;
  h.noticed[i] += (sight + smell + 0.35 * Math.min(3, eaters)) * (0.4 + h.hunger[i]) * dt * LAZY;
  h.meal[i] = h.noticed[i] > 0.7 ? best : -1;
}

/**
 * Taps on the glass, a hand or a quick pointer, and the lamp being switched. The fright fades with
 * distance, and each one teaches the animal that nothing bad happened.
 */
export function alarm(
  sc: Scene,
  x: number,
  y: number,
  z: number,
  force: number,
  wholeTank: boolean,
): void {
  const { herd: h, rng } = sc;
  for (let i = 0; i < h.count; i++) {
    if (h.react[i] > 0 || h.mood[i] === Mood.startled) continue;
    const t = sc.traits[h.stockIndex[i]];
    const k = i * 3;
    const d = length3(h.position[k] - x, h.position[k + 1] - y, h.position[k + 2] - z);
    const felt =
      force * (wholeTank ? 1 : 0.25 + 0.75 * Math.exp(-((d / 0.22) ** 2))) * (1 - 0.5 * sc.calm);
    const effect = felt * (1 - 0.9 * h.habit[i]) * (0.5 + 0.9 * t.shy);
    h.habit[i] = Math.min(1, h.habit[i] + 0.22 * felt);
    if (effect * rng.range(0.7, 1.3) < 0.34) continue;
    h.react[i] = 0.03 + 0.25 * d + rng.range(0, 0.1);
    h.fright[k] = x;
    h.fright[k + 1] = y;
    h.fright[k + 2] = z;
  }
}

/** How near something may come to a fish, and from how far above it is seen, m. */
const BERTH = 0.03;
const AHEAD = 0.16;

/** Something as wide as `radius` goes through the water with its foot at y. Whoever is in its way slips aside. */
export function makeWay(
  sc: Scene,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
): void {
  const { herd: h, rng } = sc;
  for (let i = 0; i < h.count; i++) {
    const k = i * 3;
    const at = h.position[k + 1];
    if (at < y - AHEAD || at > y + height || h.react[i] > 0 || h.mood[i] === Mood.startled)
      continue;
    if (length2(h.position[k] - x, h.position[k + 2] - z) > radius + 0.4 * h.size[i] + BERTH)
      continue;
    h.react[i] = rng.range(0.01, 0.07);
    h.fright[k] = x;
    h.fright[k + 1] = at;
    h.fright[k + 2] = z;
  }
}
