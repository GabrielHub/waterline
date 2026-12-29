import { Matrix4 } from "three";
import { describe, expect, it } from "vite-plus/test";
import type { PlacedItem } from "../../domain/types";
import {
  advance,
  besides,
  bodyOf,
  BUDGET,
  CASCADE,
  cascade,
  detourOf,
  grasp,
  HOLD,
  isAway,
  letGo,
  release,
  shift,
  takeOut,
  type Body,
  type Journey,
} from "./falling";

const thing = (
  kind: PlacedItem["kind"],
  asset: string,
  category: string,
  size: [number, number, number],
  scale = 1,
): Body => bodyOf({ kind, asset, scale }, { category, size });

const granite = thing("hardscape", "river-boulder", "rock", [0.23, 0.15, 0.17]);
const pebble = thing("hardscape", "seiryu-c", "rock", [0.23, 0.15, 0.17], 0.4);
const dragon = thing("hardscape", "dragon-b", "rock", [0.24, 0.13, 0.12]);
const vase = thing("decor", "celadon-vase", "vessels", [0.09, 0.16, 0.09]);
const driftwood = thing("hardscape", "malaysian-driftwood-a", "wood", [0.32, 0.22, 0.17]);
const leaves = thing("hardscape", "almond-leaves", "botanical", [0.3, 0.04, 0.2]);
const sword = bodyOf(
  { kind: "plant", asset: "amazon-sword", scale: 1 },
  { kind: "rosette", height: 0.25, spread: 0.48 },
);
const frogbit = bodyOf(
  { kind: "plant", asset: "frogbit", scale: 1 },
  { kind: "floating", height: 0.015, spread: 0.17 },
);
const heater = thing("equipment", "heater-rod", "heater", [0.03, 0.3, 0.045]);
const all = { granite, pebble, dragon, vase, driftwood, leaves, sword, frogbit, heater };

/** The bed lies 36 cm under the surface. Floating plants belong at the surface itself. */
const drop = (b: Body, seed = 3) => letGo(b, b === frogbit ? 0 : -0.36, seed);

/** Seconds until it is still, in steps of `dt`. */
const settle = (j: Journey, dt: number): number => {
  let t = 0;
  while (j.phase !== "done" && t < 60) {
    advance(j, dt);
    t += dt;
  }
  return t;
};

describe("what water does to a falling thing", () => {
  it("lets stone fall fastest and leaves slowest", () => {
    const speeds = [granite, dragon, vase, sword, driftwood, leaves].map((b) => b.terminal);
    expect(speeds).toEqual(speeds.toSorted((a, b) => b - a));
    expect(granite.terminal).toBeGreaterThan(2 * driftwood.terminal);
  });

  it("lets a large stone fall faster than a small one of the same kind", () => {
    expect(pebble.terminal).toBeLessThan(granite.terminal * 0.75);
  });

  it("slows a fall down to the speed at which the water carries it", () => {
    const j = letGo(driftwood, -5, 1);
    let entry = 0;
    advance(j, 1.5, { enter: (v) => (entry = v) });
    expect(entry).toBeGreaterThan(2 * driftwood.terminal);
    expect(-j.v).toBeCloseTo(driftwood.terminal, 3);
  });

  it("tells once when it meets the surface and once when it meets the bed", () => {
    for (const [name, body] of Object.entries(all)) {
      const seen: string[] = [],
        j = drop(body);
      while (j.phase !== "done")
        advance(j, 1 / 60, { enter: () => seen.push("water"), touch: () => seen.push("bed") });
      expect(seen, name).toEqual(["water", "bed"]);
    }
  });
});

describe("the end of a fall", () => {
  const place = new Matrix4()
    .makeRotationY(1.1)
    .scale({ x: 0.8, y: 0.8, z: 0.8 } as never)
    .setPosition(0.12, 0.06, -0.08);

  it("is exactly the place in the design, whatever the frames were like", () => {
    for (const [name, body] of Object.entries(all))
      for (const dt of [1 / 144, 1 / 60, 0.05, 0.25, 3, 1e6]) {
        const j = drop(body);
        settle(j, dt);
        expect(j.phase, name).toBe("done");
        expect(shift(place.clone(), j).elements, name).toEqual(place.elements);
      }
  });

  it("is reached without a jump", () => {
    for (const [name, body] of Object.entries(all)) {
      const j = drop(body);
      let last = shift(place.clone(), { ...j, phase: "air" }).elements;
      while (j.phase !== "done") {
        advance(j, 1 / 120);
        const now = shift(place.clone(), j).elements;
        for (let k = 0; k < 16; k++)
          expect(Math.abs(now[k] - last[k]), `${name} ${k} ${j.phase}`).toBeLessThan(0.03);
        last = now;
      }
    }
  });

  it("takes about as long at any frame rate", () => {
    for (const body of [granite, sword, driftwood])
      expect(Math.abs(settle(drop(body), 1 / 30) - settle(drop(body), 1 / 240))).toBeLessThan(0.08);
  });

  it("stays finite and never goes through the bed when a tab wakes up", () => {
    for (const [name, body] of Object.entries(all))
      for (const dt of [0, -1, 1e-12, 0.7, 40, Infinity, Number.NaN]) {
        const j = drop(body);
        for (let n = 0; n < 5; n++) {
          advance(j, dt);
          expect(Number.isFinite(j.y + j.v + j.sway + j.swing), name).toBe(true);
          if (body !== frogbit) expect(j.y).toBeGreaterThanOrEqual(0);
        }
      }
  });

  it("comes soon: nobody waits for a stone, and even leaves are down in a few seconds", () => {
    expect(settle(drop(granite), 1 / 60)).toBeLessThan(1.8);
    expect(settle(drop(driftwood), 1 / 60)).toBeLessThan(4);
    expect(settle(drop(leaves), 1 / 60)).toBeLessThan(8);
  });
});

describe("a hand in the tank", () => {
  it("catches something that is still falling and sets it down again", () => {
    const j = drop(driftwood);
    advance(j, 0.5);
    expect(isAway(j)).toBe(true);
    grasp(driftwood, -0.36, 3, j);
    advance(j, 0.4);
    advance(j, 0.4);
    expect(j.y).toBeCloseTo(HOLD, 3);
    release(j);
    let hit = -1;
    while (j.phase !== "done") advance(j, 1 / 60, { touch: (v) => (hit = v) });
    expect(hit).toBeGreaterThanOrEqual(0);
  });

  it("takes things out quickly, through the surface", () => {
    for (const [name, body] of Object.entries(all)) {
      const j = takeOut(body, body === frogbit ? 0 : -0.36, 1);
      let left = 0;
      const t = (() => {
        let s = 0;
        while (j.phase !== "done" && s < 9) {
          advance(j, 1 / 60, { leave: () => left++ });
          s += 1 / 60;
        }
        return s;
      })();
      expect(t, name).toBeLessThan(0.85);
      expect(left, name).toBe(1);
    }
  });
});

describe("a grip on what stands", () => {
  it("is held by the bed for a moment and comes free once", () => {
    for (const body of [granite, sword]) {
      const j = takeOut(body, -0.36, 1);
      let free = 0;
      advance(j, 0.05, { free: () => free++ });
      expect(j.y).toBeLessThan(0.005);
      expect(free).toBe(0);
      advance(j, 0.2, { free: () => free++ });
      expect(j.y).toBeGreaterThan(0.01);
      expect(free).toBe(1);
    }
  });

  it("has nothing to hold on to while it is still falling", () => {
    const j = letGo(granite, -0.36, 1);
    advance(j, 0.3);
    expect(takeOut(granite, -0.36, 1, j).grip).toBe(0);
  });
});

describe("many things at once", () => {
  const heap = Array.from({ length: 42 }, (_, n) => [granite, driftwood, sword, pebble][n % 4]);

  it("lets go of the heavy ones first and of the last after a second and a half", () => {
    const plan = cascade(heap),
      order = [...heap.keys()].toSorted((a, b) => plan[a].wait - plan[b].wait);
    for (let k = 1; k < order.length; k++)
      expect(heap[order[k]].mass).toBeLessThanOrEqual(heap[order[k - 1]].mass);
    expect(Math.min(...plan.map((p) => p.wait))).toBe(0);
    expect(Math.max(...plan.map((p) => p.wait))).toBeCloseTo(CASCADE);
  });

  it("shares the splashes out, so that forty make no more than a few", () => {
    const sum = (n: number) => cascade(heap.slice(0, n)).reduce((s, p) => s + p.share, 0);
    expect(sum(42)).toBeLessThanOrEqual(BUDGET + 1e-9);
    expect(cascade([granite])).toEqual([{ wait: 0, share: 1 }]);
    expect(sum(2)).toBe(2);
  });
});

describe("somebody in the water", () => {
  const eye = { x: 0, y: 0.17, z: 0.17 },
    ahead = { x: 0, z: -1 },
    half = [0.45, 0.225] as const,
    need = Math.max(...granite.half) * 0.9;

  it("leaves things alone that come down far away, or when the eye is below them", () => {
    expect(detourOf(granite, { x: 0.3, y: 0.05, z: 0 }, eye, ahead, half)).toBeNull();
    expect(detourOf(granite, { x: 0, y: 0.3, z: 0.17 }, eye, ahead, half)).toBeNull();
  });

  it("lets a stone pass the eye with water in between and still land where it belongs", () => {
    for (const [x, z] of [
      [0, 0.12],
      [0.05, 0.17],
      [-0.04, 0.05],
    ]) {
      const at = { x, y: 0.05, z },
        d = detourOf(granite, at, eye, ahead, half)!;
      expect(d).not.toBeNull();
      const j = drop(granite);
      j.detour = d;
      j.y = eye.y - at.y;
      const [dx, dz] = besides(j);
      expect(Math.hypot(x + dx - eye.x, z + dz - eye.z)).toBeGreaterThan(need);
      expect(Math.abs(x + dx)).toBeLessThanOrEqual(half[0]);
      expect(Math.abs(z + dz)).toBeLessThanOrEqual(half[1]);
      j.y = 0;
      expect(besides(j)).toEqual([0, 0]);
    }
  });
});
