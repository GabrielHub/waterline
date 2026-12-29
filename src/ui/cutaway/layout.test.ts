import { describe, expect, it } from "vite-plus/test";
import { arrange, bedHeight, placesKept, rulerSteps, shownCounts } from "./layout";
import type { Shoal, Spot, TankBox } from "./layout";

const box: TankBox = { lengthCm: 90, waterCm: 42, frontCm: 3, backCm: 8 };
const neons: Shoal = {
  key: "neon-tetra",
  count: 30,
  lengthCm: 3.5,
  heightCm: 1.6,
  levels: ["mid"],
  rests: false,
  schools: true,
};
const oscar: Shoal = {
  key: "oscar",
  count: 1,
  lengthCm: 33,
  heightCm: 22,
  levels: ["mid"],
  rests: false,
  schools: false,
};
const corys: Shoal = {
  key: "cory",
  count: 6,
  lengthCm: 6.5,
  heightCm: 3.6,
  levels: ["bottom"],
  rests: true,
  schools: true,
};

/** Pairs whose bodies (the picture without its fins) overlap. */
function overlaps(spots: Spot[], shoals: Shoal[]): number {
  const size = new Map(shoals.map((s) => [s.key, s]));
  let count = 0;
  spots.forEach((p, i) => {
    for (const q of spots.slice(i + 1)) {
      const [a, b] = [size.get(p.shoal), size.get(q.shoal)];
      if (!a || !b) throw new Error("unknown shoal");
      const u = (q.x - p.x) / ((a.lengthCm + b.lengthCm) * 0.5);
      const v = (q.y - p.y) / ((a.heightCm + b.heightCm) * 0.4);
      if (Math.hypot(u, v) < 0.98) count++;
    }
  });
  return count;
}

describe("arrange", () => {
  it("gives every animal a place, and the same place every time", () => {
    const first = arrange([neons, corys], box);
    expect(first).toHaveLength(36);
    expect(arrange([neons, corys], box)).toEqual(first);
  });

  it("does not depend on the order of the stock list", () => {
    const byKey = (spots: Spot[]) => new Map(spots.map((s) => [`${s.shoal}:${s.index}`, s.x]));
    const a = byKey(arrange([neons, oscar], box));
    const b = byKey(arrange([oscar, neons], box));
    expect(b).toEqual(a);
  });

  it("keeps a normal stock from overlapping", () => {
    expect(overlaps(arrange([neons, corys], box), [neons, corys])).toBe(0);
  });

  it("keeps animals inside the glass and under the surface", () => {
    for (const spot of arrange([neons], box)) {
      expect(spot.x).toBeGreaterThanOrEqual(neons.lengthCm / 2);
      expect(spot.x).toBeLessThanOrEqual(box.lengthCm - neons.lengthCm / 2);
      expect(spot.y + neons.heightCm / 2).toBeLessThanOrEqual(box.waterCm);
      expect(spot.y - neons.heightCm / 2).toBeGreaterThanOrEqual(box.frontCm);
    }
  });

  it("lets animals overlap when there are too many", () => {
    const small: TankBox = { lengthCm: 30, waterCm: 26, frontCm: 3, backCm: 5 };
    const many: Shoal = { ...neons, count: 200 };
    expect(overlaps(arrange([many], small), [many])).toBeGreaterThan(50);
  });

  it("centres an animal that is longer than the tank", () => {
    const [spot] = arrange([oscar], { lengthCm: 25, waterCm: 22, frontCm: 2, backCm: 4 });
    expect(spot.x).toBe(12.5);
  });

  it("puts bottom dwellers on the bed and surface fish near the top", () => {
    const hatchets: Shoal = { ...neons, key: "hatchet", levels: ["top"] };
    const spots = arrange([corys, hatchets], box);
    const lowest = Math.max(...spots.filter((s) => s.shoal === "cory").map((s) => s.y));
    const highest = Math.min(...spots.filter((s) => s.shoal === "hatchet").map((s) => s.y));
    expect(lowest).toBeLessThan(box.backCm + corys.heightCm);
    expect(highest).toBeGreaterThan(box.waterCm * 0.6);
  });

  it("copes with an empty tank", () => {
    expect(arrange([], box)).toEqual([]);
  });
});

describe("shownCounts", () => {
  it("leaves small numbers alone and scales large ones without losing a species", () => {
    expect(shownCounts([18, 1])).toEqual([18, 1]);
    const shown = shownCounts([900, 1, 99], 200);
    expect(shown[1]).toBe(1);
    expect(shown.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(202);
  });
});

describe("bedHeight", () => {
  const flat = { frontCm: 3, backCm: 8, sculpt: [] };
  it("rises from the front glass to the back", () => {
    expect(bedHeight(flat, 0.5, 1)).toBeCloseTo(3);
    expect(bedHeight(flat, 0.5, 0)).toBeCloseTo(8);
  });
  it("adds sculpted hills, with the first row at the back", () => {
    const sculpt = Array.from({ length: 32 * 16 }, (_, i) => (i < 32 ? 4 : 0));
    expect(bedHeight({ ...flat, sculpt }, 0.5, 0)).toBeCloseTo(12);
    expect(bedHeight({ ...flat, sculpt }, 0.5, 1)).toBeCloseTo(3);
  });
});

describe("rulerSteps", () => {
  it("labels more rarely when the tank is drawn small", () => {
    expect(rulerSteps(10, false).label).toBe(5);
    expect(rulerSteps(3.4, false).label).toBe(20);
    expect(rulerSteps(1, false).label).toBe(50);
  });

  it("keeps labels at least 44 px apart in both units", () => {
    for (const [px, inches] of [
      [10, false],
      [5, false],
      [3.4, false],
      [24, true],
      [20, true],
      [9, true],
    ] as const) {
      expect(rulerSteps(px, inches).label * px).toBeGreaterThanOrEqual(44);
    }
  });
});

describe("places", () => {
  const placeOf = (spots: Spot[], shoal: string) =>
    spots.filter((s) => s.shoal === shoal).map(({ index, x, y }) => ({ index, x, y }));

  it("leaves everybody where they are when others are added", () => {
    const before = arrange([neons, corys], box);
    const now = [neons, corys, oscar];
    const after = arrange(now, box, placesKept(before, [neons, corys], now));
    expect(after).toHaveLength(37);
    expect(placeOf(after, "neon-tetra")).toEqual(placeOf(before, "neon-tetra"));
    expect(placeOf(after, "cory")).toEqual(placeOf(before, "cory"));
  });

  it("gives added animals the places in which they were considered", () => {
    const guests = { ...corys, key: "new:cory", kind: "cory", considered: true };
    const real = { ...corys, kind: "cory" };
    const before = arrange([neons, guests], box);
    const after = arrange([neons, real], box, placesKept(before, [neons, guests], [neons, real]));
    expect(placeOf(after, "cory")).toEqual(placeOf(before, "new:cory"));
  });
});
