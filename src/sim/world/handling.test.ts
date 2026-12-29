import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vite-plus/test";
import type { PlacedItem } from "../../domain/types";
import type { Impact } from "../api";
import { groundOf, type Print } from "./dents";
import { CASCADE, shift, type Journey } from "./falling";
import { Handling, type Tank } from "./handling";
import type { ObjectEntry } from "./library";

const WATER = 0.36;
const BED = 0.05;
let made = 0;
const item = (asset: string, more: Partial<PlacedItem> = {}): PlacedItem => ({
  id: `i${++made}`,
  kind: "hardscape",
  asset,
  x: 0,
  y: 0,
  z: 0,
  rotY: 0.4,
  tiltX: 0,
  tiltZ: 0,
  scale: 1,
  seed: made,
  ...more,
});
const ENTRY = {
  category: "rock",
  size: [0.16, 0.1, 0.12],
} as unknown as ObjectEntry;

/** A tank that only counts what is done to it. */
function tank() {
  const heard: Omit<Impact, "pan">[] = [];
  const count = { drops: 0, silt: 0, grit: 0, bubbles: 0, rings: 0, pushes: 0, most: 0 };
  let prints: ReadonlySet<Print> = new Set();
  let atOnce = false;
  const items = {
    items: [] as PlacedItem[],
    get real() {
      return this.items;
    },
    leaving: [] as { item: PlacedItem; from: Matrix4 }[],
    journeys: new Map<string, Journey>(),
    selected: null as string | null,
    entry: () => ENTRY,
    matrixOf: (i: PlacedItem, out = new Matrix4()) => out.makeTranslation(i.x, BED + i.y, i.z),
    footOf: () => undefined,
    layout() {},
    pose() {},
  };
  const bed = {
    ground: groundOf("aqua-soil"),
    cell: 0.005,
    stirred: { amount: 1, lasts: 4, tint: [0.1, 0.1, 0.1] },
    height: () => BED,
    seen: () => BED,
    press(now: ReadonlySet<Print>, quick: boolean) {
      prints = now;
      atOnce = quick;
    },
    settle() {},
    grit: { spawn: () => count.grit++, update() {}, clear() {} },
  };
  const stub = {
    dims: { L: 0.9, W: 0.45, H: 0.42, water: WATER },
    items,
    bed,
    life: null,
    waves: { splat: () => count.rings++ },
    flow: { push: () => count.pushes++, stir: () => {} },
    bubbles: { spawn: () => count.bubbles++ },
    drops: { limit: 160, spawn: () => count.drops++, update() {} },
    silt: { puff: () => count.silt++, clear() {} },
    eye: null,
    refresh() {},
    sources() {},
    hear: (i: Omit<Impact, "pan">) => heard.push(i),
  };
  const hands = new Handling(stub as unknown as Tank);
  const run = (seconds: number, dt = 1 / 60) => {
    for (let t = 0; t < seconds; t += dt) {
      const before = count.pushes;
      hands.step(dt);
      count.most = Math.max(count.most, count.pushes - before);
    }
  };
  return {
    hands,
    items,
    count,
    heard,
    run,
    pressed: () => prints.size,
    quick: () => atOnce,
  };
}

const heightOf = (t: ReturnType<typeof tank>, i: PlacedItem) =>
  new Vector3().setFromMatrixPosition(shift(t.items.matrixOf(i), t.items.journeys.get(i.id))).y;

describe("a hand in the tank", () => {
  it("drops a stone through the surface onto the bed and leaves it where the design has it", () => {
    const t = tank(),
      stone = item("river-boulder");
    t.items.items = [stone];
    t.hands.drop([stone]);
    t.run(0.02);
    expect(heightOf(t, stone)).toBeGreaterThan(WATER);
    t.run(6);
    expect(t.items.journeys.size).toBe(0);
    expect(heightOf(t, stone)).toBeCloseTo(BED, 6);
    expect(t.heard.map((h) => h.where)).toEqual(["surface", "bed"]);
    expect(t.count.drops).toBeGreaterThan(10);
    expect(t.count.grit).toBeGreaterThan(10);
    expect(t.count.silt).toBeGreaterThan(5);
    expect(t.pressed()).toBe(1);
  });

  it("follows edits, and forgets what is taken away, while something is still falling", () => {
    const t = tank(),
      stone = item("river-boulder"),
      other = item("river-boulder");
    t.items.items = [stone, other];
    t.hands.drop([stone, other]);
    t.run(0.3);
    const moved = { ...stone, x: 0.2, y: 0.06 };
    t.items.items = [moved];
    t.run(6);
    expect(t.items.journeys.size).toBe(0);
    expect(heightOf(t, moved)).toBeCloseTo(BED + 0.06, 6);
  });

  it("lifts things out and leaves nothing of them behind", () => {
    const t = tank(),
      stone = item("river-boulder");
    t.items.items = [stone];
    t.run(0.1);
    expect(t.quick()).toBe(true);
    const before = t.hands.standing();
    t.items.items = [];
    t.hands.arrange(before);
    expect(t.items.leaving).toHaveLength(1);
    t.run(3);
    expect(t.items.leaving).toHaveLength(0);
    expect(t.items.journeys.size).toBe(0);
    expect(t.pressed()).toBe(0);
  });

  it("keeps a large layout within its budget", () => {
    const t = tank(),
      many = Array.from({ length: 40 }, (_, n) =>
        item("river-boulder", { x: (n % 8) * 0.08 - 0.3, z: Math.floor(n / 8) * 0.07 - 0.14 }),
      );
    t.items.items = many;
    t.hands.arrange([]);
    t.run(CASCADE + 0.1);
    expect([...t.items.journeys.values()].some((j) => j.phase === "wait")).toBe(false);
    t.run(5);
    expect(t.items.journeys.size).toBe(0);
    expect(t.count.most).toBeLessThanOrEqual(6);
    expect(t.count.drops).toBeLessThan(1200);
    expect(t.heard.length).toBeLessThan(60);
  });

  it("shows no fall at first sight, nor to those who ask for less motion", () => {
    const t = tank(),
      stone = item("river-boulder"),
      next = item("river-boulder");
    t.items.items = [stone];
    t.hands.settled();
    t.run(0.1);
    expect(t.count.grit + t.count.drops + t.count.silt + t.heard.length).toBe(0);
    expect(t.pressed()).toBe(1);

    t.hands.still = true;
    t.items.items = [stone, next];
    t.hands.drop([next]);
    expect(heightOf(t, next)).toBeCloseTo(BED, 6);
    t.run(1);
    expect(t.count.grit + t.count.drops + t.count.silt).toBe(0);
    expect(t.count.rings).toBe(1);
  });
});
