import { describe, expect, it } from "vite-plus/test";
import { tankOf } from "../copy/stocking";
import { fixtureKb, makeSpecies } from "../data/fixtures";
import { defaultDesign } from "./defaults";
import {
  adultMassG,
  bandFor,
  bioloadLitres,
  capacityLitres,
  headroom,
  litresEach,
  mostKept,
  stocking,
  tankFit,
} from "./stocking";
import type { Livestock, TankDesign } from "./types";
import { fixtureTank } from "./testing";

const kb = fixtureKb();
const plan = (
  lengthCm: number,
  widthCm: number,
  heightCm: number,
  livestock: Livestock[],
): TankDesign => fixtureTank({ tank: { lengthCm, widthCm, heightCm }, livestock });

/** Plans that most keepers would agree on, and where they would put them on a 0-100 scale. */
const CALIBRATION: { name: string; design: TankDesign; low: number; high: number }[] = [
  {
    name: "10 neon tetras and 6 corydoras in 75 L",
    design: plan(60, 30, 42, [
      { speciesId: "neon-tetra", count: 10 },
      { speciesId: "bronze-corydoras", count: 6 },
    ]),
    low: 70,
    high: 85,
  },
  {
    name: "1 betta in 20 L",
    design: plan(35, 23, 25, [{ speciesId: "betta", count: 1 }]),
    low: 35,
    high: 50,
  },
  {
    name: "6 tiger barbs in 75 L",
    design: plan(60, 30, 42, [{ speciesId: "tiger-barb", count: 6 }]),
    low: 30,
    high: 45,
  },
  {
    name: "1 common goldfish in 75 L",
    design: plan(60, 30, 42, [{ speciesId: "common-goldfish", count: 1 }]),
    low: 90,
    high: 110,
  },
  {
    name: "1 oscar in 280 L",
    design: plan(120, 45, 52, [{ speciesId: "oscar", count: 1 }]),
    low: 65,
    high: 85,
  },
  {
    name: "20 cherry shrimp in 20 L",
    design: plan(35, 23, 25, [{ speciesId: "cherry-shrimp", count: 20 }]),
    low: 5,
    high: 25,
  },
];

describe("bioload calibration", () => {
  it.each(CALIBRATION)("$name", ({ design, low, high }) => {
    const { percent } = stocking(design, kb);
    expect(percent).toBeGreaterThanOrEqual(low);
    expect(percent).toBeLessThanOrEqual(high);
  });

  it("gives believable adult weights", () => {
    const mass = (id: string) => adultMassG(kb.speciesById.get(id)!);
    expect(mass("neon-tetra")).toBeGreaterThan(0.2);
    expect(mass("neon-tetra")).toBeLessThan(0.7);
    expect(mass("oscar")).toBeGreaterThan(450);
    expect(mass("oscar")).toBeLessThan(1100);
    expect(mass("cherry-shrimp")).toBeLessThan(0.4);
  });

  it("rises with size, activity and waste, and more slowly than weight", () => {
    const base = makeSpecies({ id: "a", name: "A", sizeCm: 10 });
    const litres = (patch: Partial<typeof base>) => bioloadLitres({ ...base, ...patch });
    expect(litres({ sizeCm: 12 })).toBeGreaterThan(litres({}));
    expect(litres({ activity: 5 })).toBeGreaterThan(litres({}));
    expect(litres({ wasteFactor: 2 })).toBeGreaterThan(litres({}));
    expect(litres({ minGroup: 8 })).toBeLessThan(litres({}));
    expect(litres({ sizeCm: 20 }) / litres({})).toBeLessThan(8);
  });
});

describe("stocking", () => {
  it("adds the filter and plant allowances to capacity", () => {
    const d = plan(60, 30, 42, []);
    const bare = capacityLitres(d);
    const helped = capacityLitres({
      ...d,
      plantLevel: "heavy",
      equipment: { ...d.equipment, filterStrength: "very-heavy" },
    });
    expect(helped / bare).toBeCloseTo(1.33, 5);
  });

  it("puts band edges in the lower band, by the whole number that people see", () => {
    expect([70, 70.4, 90, 100, 175, 175.6].map(bandFor)).toEqual([
      "comfortable",
      "comfortable",
      "moderate",
      "full",
      "high",
      "severe",
    ]);
  });

  it("uses the length rules when asked", () => {
    const neon = kb.speciesById.get("neon-tetra")!;
    expect(litresEach(neon, "inch-per-gallon")).toBeCloseTo((3.5 / 2.54) * 3.785, 2);
    expect(litresEach(neon, "cm-per-litre")).toBeCloseTo(3.5);
    const d = {
      ...plan(60, 30, 42, [{ speciesId: "neon-tetra", count: 10 }]),
      stockingMethod: "cm-per-litre" as const,
    };
    const r = stocking(d, kb);
    expect(r.method).toBe("cm-per-litre");
    expect(r.usedL).toBeCloseTo(35);
  });

  it("splits the load by species and ignores animals it does not know", () => {
    const d = plan(60, 30, 42, [
      { speciesId: "neon-tetra", count: 10 },
      { speciesId: "bronze-corydoras", count: 6 },
      { speciesId: "retired-id", count: 4 },
    ]);
    const { perSpecies, percent } = stocking(d, kb);
    expect(perSpecies.map((p) => p.speciesId)).toEqual(["bronze-corydoras", "neon-tetra"]);
    expect(perSpecies.reduce((n, p) => n + p.share, 0)).toBeCloseTo(1);
    expect(perSpecies.reduce((n, p) => n + p.percent, 0)).toBeCloseTo(percent);
  });

  it("adds up repeated entries of one species", () => {
    const twice = plan(60, 30, 42, [
      { speciesId: "guppy", count: 3, variety: "Cobra" },
      { speciesId: "guppy", count: 2 },
    ]);
    expect(stocking(twice, kb).perSpecies).toMatchObject([{ speciesId: "guppy", count: 5 }]);
  });

  it("puts the right article before a tank size", () => {
    const sizes = ["182 L", "80 L", "11.4 gal", "110 L", "18 L", "8 gal", "1,100 L"];
    expect(sizes.map((size) => tankOf(size).split(" ")[0])).toEqual([
      "a",
      "an",
      "an",
      "a",
      "an",
      "an",
      "a",
    ]);
  });

  it("says why a tank is too small, in the reader's units", () => {
    const d = plan(60, 30, 42, [{ speciesId: "oscar", count: 1 }]);
    const [metric] = stocking(d, kb).perSpecies;
    expect(metric.fits).toBe(false);
    expect(metric.reason).toBe(
      "Oscars need a tank of at least 280 L that is at least 120 cm long. Yours is a 76 L tank, 60 cm long.",
    );
    const [us] = stocking(d, kb, {
      volume: "gal",
      length: "in",
      temp: "F",
      currency: "USD",
    }).perSpecies;
    expect(us.reason).toContain("74 gal");
  });

  it("accepts a tank that is a rounding error below the minimum", () => {
    const d = plan(60, 30, 40, [{ speciesId: "bronze-corydoras", count: 6 }]);
    expect(stocking(d, kb).perSpecies[0].reason).toBeNull();
  });

  it("counts how many more fit, and none when the tank is too short", () => {
    const d = plan(60, 30, 42, [{ speciesId: "neon-tetra", count: 10 }]);
    const neon = kb.speciesById.get("neon-tetra")!;
    const more = headroom(d, kb, neon);
    const withCount = (count: number) =>
      stocking({ ...d, livestock: [{ speciesId: "neon-tetra", count }] }, kb).percent;
    expect(withCount(10 + more)).toBeLessThanOrEqual(100);
    expect(withCount(11 + more)).toBeGreaterThan(100);
    expect(headroom(d, kb, kb.speciesById.get("oscar")!)).toBe(0);
  });

  it("handles an empty tank and the sample tank", () => {
    expect(stocking(plan(60, 30, 42, []), kb)).toMatchObject({
      percent: 0,
      usedL: 0,
      band: "comfortable",
      perSpecies: [],
    });
    expect(stocking(defaultDesign(), kb).percent).toBeGreaterThan(20);
  });
});

describe("tank size", () => {
  const fish = (over: Partial<Parameters<typeof makeSpecies>[0]>) =>
    makeSpecies({ id: "near", name: "Near", minTankL: 100, minTankLengthCm: 100, ...over });

  it("tells a little small from too small", () => {
    const active = fish({ activity: 4 });
    const shortfall = (lengthCm: number) => tankFit(plan(lengthCm, 50, 50, []), active).shortfall;
    expect(shortfall(100)).toBeNull();
    expect(shortfall(96)).toBeNull();
    expect(shortfall(85)).toBe("note");
    expect(shortfall(70)).toBe("stop");
  });

  it("lets a wide floor make up for some length, for calm fish only", () => {
    const cube = plan(80, 70, 40, []);
    expect(tankFit(cube, fish({ activity: 2 })).shortfall).toBeNull();
    expect(tankFit(cube, fish({ activity: 4 })).shortfall).toBe("note");
    expect(tankFit(plan(80, 40, 40, []), fish({ activity: 2 })).shortfall).toBe("note");
  });

  it("has a step between the two for a group of small, peaceful fish, when only water is missing", () => {
    // 68 litres of 100, in a tank that is long enough, a little short, and too short.
    const tank = (lengthCm: number) => plan(lengthCm, 30, (68 * 1000) / (lengthCm * 30), []);
    const small = { sizeCm: 4, minGroup: 8, activity: 3 } as const;
    expect(tankFit(tank(100), fish(small))).toMatchObject({ shortfall: "warn", workable: false });
    expect(tankFit(tank(82), fish(small)).shortfall).toBe("warn");
    expect(tankFit(tank(75), fish(small)).shortfall).toBe("stop");
    for (const other of [
      { sizeCm: 7 },
      { temperament: "semi-aggressive" },
      { difficulty: "advanced" },
      { kind: "shrimp" },
      { minTankL: 110 },
    ] as const)
      expect(tankFit(tank(100), fish({ ...small, ...other })).shortfall).toBe("stop");
  });

  it("leaves room for one group where the tank is small for it, however low the level", () => {
    const tank = plan(100, 30, 22.7, []);
    const near = fish({ sizeCm: 3, minGroup: 8, activity: 3 });
    const own = { ...kb, speciesById: new Map([[near.id, near]]) };
    expect(mostKept(tank, near)).toBe(8);
    expect(headroom(tank, own, near)).toBe(8);
    const kept = { ...tank, livestock: [{ speciesId: near.id, count: 8 }] };
    expect(headroom(kept, own, near)).toBe(0);
    expect(stocking(kept, own).perSpecies[0]).toMatchObject({ fits: true, headroom: 0 });
    expect(stocking(kept, own).percent).toBeLessThan(60);
  });

  it("counts room in a tank that is a little small", () => {
    const near = fish({ activity: 4 });
    expect(headroom(plan(85, 50, 50, []), kb, near)).toBeGreaterThan(0);
    expect(headroom(plan(70, 50, 50, []), kb, near)).toBe(0);
  });
});
