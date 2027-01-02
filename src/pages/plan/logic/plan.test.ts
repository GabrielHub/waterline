import { describe, expect, it } from "vite-plus/test";
import { planCopy } from "../../../copy/plan";
import type { BudgetSwap } from "../../../domain/budget";
import { waterChangeFor, whatIf } from "../../../domain/chemistry";
import { nitrateTarget } from "../../../domain/limits";
import type { ChemistryPoint } from "../../../domain/chemistry";
import { checkTank, withAdditions } from "../../../domain/compatibility";
import { checkFlow } from "../../../domain/flow";
import {
  fixtureKb,
  material,
  PARAMETERS,
  plant,
  runningTank,
} from "../../../domain/planning.fixtures";
import { countName } from "../../../domain/names";
import { animalsInside } from "../../../domain/readings";
import type { Measure } from "../../../domain/readings";
import { daysSince } from "../../../domain/days";
import { toFix, sortIssues } from "../../../domain/toFix";
import { METRIC } from "../../../domain/units";
import type { Issue, Preferences, TankDesign, WaterTest } from "../../../domain/types";
import { withTest } from "../../../domain/water";
import { toFile } from "../../../domain/tankFile";
import { fromFile } from "../../../domain/readTankFile";
import { assetFor, bedAmount, floorLoad, hardeningBed, stones } from "./ground";
import { partOf } from "./conflicts";
import { nextSteps } from "./next";
import { plantingPlan } from "./planting";
import { checkEquipment, heaterSize } from "./sizing";
import { byGravity, formatMeasure, partOfWater, readings, withNewTest } from "./water";
import { swapLabel } from "./swaps";
import { applyTrial, isTrying, NO_TRIAL, outlook } from "./whatIf";
import type { Start, Trial } from "./whatIf";

const kb = fixtureKb(PARAMETERS);
const NOW = new Date("2026-05-20T12:00:00Z");
const US: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };
const say = planCopy.water.meaning;

const test = (over: Partial<WaterTest>): WaterTest => ({
  id: over.at ?? "t",
  at: "2026-05-19T10:00:00.000Z",
  ...over,
});
const tested = (over: Partial<WaterTest>, design = runningTank()): TankDesign => ({
  ...design,
  tests: [test(over)],
});
const reading = (design: TankDesign, measure: Measure, prefs = METRIC) => {
  const row = readings(design, kb, prefs).find((r) => r.measure === measure);
  if (!row) throw new Error(`No ${measure}`);
  return row;
};
const withEquipment = (over: Partial<TankDesign["equipment"]>): TankDesign => {
  const design = runningTank();
  return { ...design, equipment: { ...design.equipment, ...over } };
};

describe("water readings", () => {
  it("knows the difference between no reading and a clean one", () => {
    expect(reading(runningTank(), "ammonia")).toMatchObject({ value: null, health: null });
    expect(reading(tested({ ammonia: 0 }), "ammonia")).toMatchObject({ value: 0, health: "good" });
  });

  it("judges ammonia by its toxic share", () => {
    const design = runningTank();
    const acid = reading(tested({ ammonia: 0.4, ph: 6.4 }), "ammonia");
    const alkaline = reading(tested({ ammonia: 0.4, ph: 9 }), "ammonia");
    expect(acid.action).toBe(
      say.ammoniaDo(partOfWater(design, 25, METRIC), { sure: true, stopFeeding: false }),
    );
    expect(alkaline.action).toBe(
      say.ammoniaDo(partOfWater(design, 50, METRIC), { sure: true, stopFeeding: true }),
    );
  });

  it("asks for a quarter of the water, less food and another test when a trace shows", () => {
    const quarter = partOfWater(runningTank(), 25, METRIC);
    const calm = { sure: true, stopFeeding: false };
    // With animals in the water, any of it is as serious as the Tank page says.
    expect(reading(tested({ ammonia: 0.1 }), "ammonia")).toMatchObject({
      health: "stop",
      action: say.ammoniaDo(quarter, calm),
    });
    // Little ammonia in all, but alkaline water makes enough of it toxic to matter.
    expect(reading(tested({ ammonia: 0.2, ph: 8.4 }), "ammonia")).toMatchObject({
      health: "stop",
      action: say.ammoniaDo(quarter, calm),
    });
    expect(reading(tested({ ammonia: 0 }), "ammonia")).toMatchObject({
      health: "good",
      action: null,
    });
  });

  it("changes half the water from 0.5 ppm, whatever the pH", () => {
    const design = runningTank();
    const share = (nitrite: number) => reading(tested({ nitrite }), "nitrite").action;
    const change = (percent: number, stopFeeding: boolean) =>
      say.nitriteDo(partOfWater(design, percent, METRIC), { sure: true, stopFeeding });
    expect(share(0.25)).toBe(change(25, false));
    expect(share(0.5)).toBe(change(50, true));
    expect(reading(tested({ ammonia: 0.5, ph: 6.4 }), "ammonia").action).toBe(
      say.ammoniaDo(partOfWater(design, 50, METRIC), { sure: true, stopFeeding: true }),
    );
  });

  it("asks for one water change when ammonia and nitrite differ", () => {
    const design = tested({ ammonia: 0.25, nitrite: 2, ph: 6.8 });
    const half = partOfWater(design, 50, METRIC);
    expect(reading(design, "ammonia").action).toBe(
      say.ammoniaDo(half, { sure: true, stopFeeding: true }),
    );
    expect(reading(design, "nitrite").action).toBe(
      say.nitriteDo(half, { sure: true, stopFeeding: true }),
    );
  });

  it("avoids a large change while acidic water holds a lot of ammonia", () => {
    const design = tested({ ammonia: 8, nitrite: 1, nitrate: 90, kh: 0, ph: 6 });
    const bind = say.trappedDo(partOfWater(design, 10, METRIC), true);
    expect(reading(design, "ammonia")).toMatchObject({
      health: "stop",
      action: bind,
      meaning: say.trapped,
    });
    expect(reading(design, "nitrite").action).toBe(bind);
    expect(reading(design, "nitrate").action).toBe(say.ammoniaFirst);
    expect(reading(design, "kh").action).toBe(say.ammoniaFirst);
  });

  it("says when the toxic share rests on an estimated pH, and never calls it zero", () => {
    const least = say.lessThan(planCopy.water.ppm("0.01"));
    expect(reading(tested({ ammonia: 0.25, ph: 6 }), "ammonia").meaning).toBe(
      say.ammonia(least, true),
    );
    const guessed = { ...runningTank(), water: { ...runningTank().water, ph: 6 } };
    expect(reading(tested({ ammonia: 0.25 }, guessed), "ammonia").meaning).toBe(
      say.ammonia(least, false),
    );
  });

  it("gives volumes in the reader's units", () => {
    const design = tested({ ammonia: 1 });
    expect(partOfWater(design, 50, US)).not.toBe(partOfWater(design, 50, METRIC));
    expect(reading(design, "ammonia", US).action).toBe(
      say.ammoniaDo(partOfWater(design, 50, US), { sure: true, stopFeeding: true }),
    );
  });

  it("puts what to do before why only when ammonia or nitrite can do harm", () => {
    expect(reading(tested({ ammonia: 1 }), "ammonia").urgent).toBe(true);
    expect(reading(tested({ ammonia: 0 }), "ammonia").urgent).toBe(false);
    expect(reading(tested({ nitrate: 90 }), "nitrate").urgent).toBe(false);
  });

  describe("while the filter is starting up", () => {
    const cycling = (over: Partial<TankDesign> = {}): TankDesign => ({
      ...tested({ ammonia: 2, nitrite: 3 }),
      status: "cycling",
      ...over,
    });

    it("does not alarm anybody without animals in the plan", () => {
      for (const measure of ["ammonia", "nitrite"] as const)
        expect(reading(cycling({ livestock: [] }), measure)).toMatchObject({
          health: "note",
          headline: null,
          urgent: false,
        });
    });

    it("protects animals that may already be in the tank", () => {
      const design = cycling();
      const half = partOfWater(design, 50, METRIC);
      expect(animalsInside(design)).toBe("unsure");
      expect(reading(design, "ammonia")).toMatchObject({
        health: "warn",
        headline: planCopy.water.headline.unsure(planCopy.water.measures.ammonia),
        action: say.ammoniaDo(half, { sure: false, stopFeeding: true }),
        meaning: say.cyclingAmmonia,
        urgent: true,
      });
      expect(reading(design, "nitrite").action).toBe(
        say.nitriteDo(half, { sure: false, stopFeeding: true }),
      );
    });

    it("treats the readings as dangerous once animals are known to be in", () => {
      const done = cycling({ tasksDone: { "setup-animals-1": "2026-05-10T10:00:00.000Z" } });
      const dated = cycling({
        livestock: [{ speciesId: "cardinal-tetra", count: 6, addedAt: "2026-05-10" }],
      });
      for (const design of [done, dated]) {
        expect(animalsInside(design)).toBe("yes");
        expect(reading(design, "ammonia").health).toBe("stop");
        expect(reading(design, "nitrite").meaning).toBe(say.nitrite);
      }
    });
  });

  it("says how much water to change for nitrate", () => {
    const design = runningTank();
    const target = nitrateTarget(design, kb);
    expect(reading(tested({ nitrate: target }), "nitrate").health).toBe("good");
    const action = (nitrate: number, tapNitrate: number) =>
      reading(tested({ nitrate }, { ...design, water: { ...design.water, tapNitrate } }), "nitrate")
        .action;
    expect(action(target * 1.6, 0)).toBe(say.nitrateOnce(partOfWater(design, 40, METRIC)));
    expect(action(target * 2, target / 2)).toBe(
      say.nitrateSteps(partOfWater(design, 45, METRIC), 1),
    );
    // Animals that have lived in old water get smaller steps.
    const { steps, everyDays } = waterChangeFor(target, { nitrate: 200, tapNitrate: 0 });
    const [step] = steps;
    expect(step).toBeLessThanOrEqual(30);
    expect(action(200, 0)).toBe(say.nitrateSteps(partOfWater(design, step, METRIC), everyDays));
  });

  it("names one amount of water for today, whatever else is wrong", () => {
    const design = runningTank();
    for (const nitrite of [0.25, 1]) {
      const bad = tested({ nitrite, nitrate: nitrateTarget(design, kb) * 2, kh: 0.5 });
      const amounts = (["nitrite", "nitrate", "kh"] as const).flatMap(
        (key) => reading(bad, key).action?.match(/\d+%/g) ?? [],
      );
      expect(new Set(amounts), String(nitrite)).toEqual(new Set([nitrite < 0.5 ? "25%" : "50%"]));
    }
  });

  it("does not promise a nitrate level that the tap water already reaches", () => {
    const design = runningTank();
    const target = nitrateTarget(design, kb);
    for (const tapNitrate of [target, target + 10]) {
      const tap = { ...design, water: { ...design.water, tapNitrate } };
      expect(reading(tested({ nitrate: target * 2 }, tap), "nitrate").action).toBe(
        say.nitrateTap(formatMeasure("nitrate", tapNitrate, METRIC)),
      );
    }
  });

  it("asks for less nitrate when shrimp live in the tank", () => {
    const fish = runningTank({ livestock: [{ speciesId: "cardinal-tetra", count: 10 }] });
    const shrimp = runningTank({ livestock: [{ speciesId: "cherry-shrimp", count: 10 }] });
    expect(nitrateTarget(shrimp, kb)).toBeLessThan(nitrateTarget(fish, kb));
  });

  it("warns when nothing holds the pH", () => {
    expect(reading(tested({ kh: 0.5 }), "kh").health).toBe("warn");
    expect(reading(tested({ kh: 2 }), "kh").health).toBe("note");
    expect(reading(tested({ kh: 5 }), "kh").health).toBe("good");
  });

  it("compares temperature with the range the animals share", () => {
    expect(reading(tested({ tempC: 25 }), "tempC").health).toBe("good");
    expect(reading(tested({ tempC: 17 }), "tempC")).toMatchObject({
      health: "warn",
      action: say.tempLowDo("1 °C", true),
    });
    expect(reading(tested({ tempC: 33 }), "tempC").action).toBe(say.tempHighDo("1 °C", true));
    // 1.8 °F, rounded down because it is a limit.
    expect(reading(tested({ tempC: 17 }), "tempC", US).action).toBe(say.tempLowDo("1 °F", true));
    const unheated = withEquipment({ heater: false });
    expect(reading(tested({ tempC: 17 }, unheated), "tempC").action).toBe(
      say.tempLowDo("1 °C", false),
    );
  });

  it("says who a value harms when the animals share no range", () => {
    const design = {
      ...runningTank(),
      plants: [],
      livestock: [
        { speciesId: "white-cloud-minnow", count: 8 },
        { speciesId: "cardinal-tetra", count: 8 },
      ],
    };
    const at = (tempC: number) => reading(tested({ tempC }, design), "tempC");
    // The minnows need 15 to 22 °C and the tetras 23 to 28 °C.
    expect(at(40)).toMatchObject({
      health: "warn",
      meaning: say.clash("Too warm for white cloud minnows"),
      action: say.tempHighDo("1 °C", true),
    });
    expect(at(10)).toMatchObject({
      health: "warn",
      meaning: say.clash("Too cold for cardinal tetras"),
      action: say.tempLowDo("1 °C", true),
    });
    // Warmer is worse for one, cooler for the other.
    expect(at(22.5)).toMatchObject({
      health: "note",
      meaning: say.clash("Too cold for cardinal tetras and too warm for white cloud minnows"),
      action: null,
    });
  });

  it("puts the most serious reading first", () => {
    const rows = readings(tested({ ammonia: 2, ph: 8.2, nitrate: 90, kh: 5 }), kb, METRIC);
    expect(byGravity(rows)[0]?.measure).toBe("ammonia");
    expect(byGravity(readings(runningTank(), kb, METRIC))).toEqual([]);
  });

  it("uses a measured pH in the plan but leaves the heater alone", () => {
    const design = runningTank();
    const patch = withTest(design, test({ ph: 7.4, tempC: 22 }));
    expect(patch.water).toMatchObject({
      ph: 7.4,
      measured: ["ph"],
      tempC: design.water.tempC,
    });
    expect(withTest(design, test({ nitrate: 10 })).water).toBeUndefined();
  });

  it("saves a corrected test over the old one, and its values over those it brought", () => {
    const before = runningTank();
    const typo = { ...before, ...withNewTest(before, test({ id: "a", ammonia: 4, ph: 4.7 })) };
    expect(typo.water.ph).toBe(4.7);
    const right = { ...typo, ...withNewTest(typo, test({ id: "a", ammonia: 0.4, ph: 7.4 })) };
    expect(right.tests).toHaveLength(1);
    expect(right.tests[0]).toMatchObject({ id: "a", ammonia: 0.4, ph: 7.4 });
    expect(right.water.ph).toBe(7.4);
    // Without a pH in it, the plan goes back to its own.
    const without = { ...typo, ...withNewTest(typo, test({ id: "a", ammonia: 0.4 })) };
    expect(without.water.ph).toBe(before.water.ph);
    // Moved back before another test, it no longer says what the pH is.
    const two = { ...right, ...withNewTest(right, test({ id: "b", ph: 7 })) };
    const moved = {
      ...two,
      ...withNewTest(two, test({ id: "b", ph: 7, at: "2026-04-01T12:00:00Z" })),
    };
    expect(moved.tests.map((t) => t.id)).toEqual(["b", "a"]);
    expect(moved.water.ph).toBe(7.4);
  });

  it("does not let an older test replace a newer value", () => {
    const design = tested({ ph: 7.4 });
    const patch = withTest(design, test({ at: "2026-01-01T10:00:00.000Z", ph: 6 }));
    expect(patch.water?.ph).toBe(7.4);
    expect(patch.tests?.map((t) => t.ph)).toEqual([6, 7.4]);
  });

  it("formats amounts the way a kit shows them", () => {
    expect(formatMeasure("ammonia", 0.25, METRIC)).toBe("0.25 ppm");
    expect(formatMeasure("nitrate", 12.4, METRIC)).toBe("12 ppm");
    expect(formatMeasure("tempC", 25, METRIC)).toContain("25");
  });

  it("counts calendar days", () => {
    expect(daysSince("2026-05-18T12:00:00Z", NOW)).toBe(2);
    expect(daysSince("2026-05-22T12:00:00Z", NOW)).toBe(-2);
  });
});

describe("what if", () => {
  const start: Start = { method: "fishless", seeded: false };
  const run = (trial: Trial, design = runningTank(), over: Partial<Start> = {}) =>
    outlook(design, kb, trial, {
      days: 42,
      start: { ...start, ...over },
      nitrateTarget: 40,
      prefs: METRIC,
    });

  it("shows only the plan until something is tried", () => {
    const result = run(NO_TRIAL);
    expect(isTrying(NO_TRIAL)).toBe(false);
    expect(result.changed).toBeNull();
    expect(result.lines).toEqual([]);
    expect(result.planned).toHaveLength(43);
  });

  it("starts both lines from the same water", () => {
    const { planned, changed } = run({ animals: [], feeding: 1 });
    expect(changed?.[0].nitrate).toBeCloseTo(planned[0].nitrate, 1);
    expect(changed?.[0].ammonia).toBeCloseTo(planned[0].ammonia, 1);
    expect(changed?.at(-1)?.nitrate ?? 0).toBeCloseTo(planned.at(-1)?.nitrate ?? 1, -1);
  });

  it("shows more nitrate with fewer water changes and more food", () => {
    const last = (trial: Trial): number => run(trial).changed?.at(-2)?.nitrate ?? 0;
    const plan = run(NO_TRIAL).planned.at(-2)?.nitrate ?? 0;
    expect(last({ animals: [], waterChange: { percent: 10, everyDays: 30 } })).toBeGreaterThan(
      plan,
    );
    expect(last({ animals: [], feeding: 2 })).toBeGreaterThan(plan);
  });

  it("agrees with the model's own comparison when many animals arrive at once", () => {
    const peak = (points: readonly ChemistryPoint[]): number =>
      Math.max(...points.map((p) => p.ammonia));
    for (const plantLevel of ["heavy", "none"] as const) {
      const design = { ...runningTank(), plantLevel };
      const animals = [{ speciesId: "cardinal-tetra", count: 150 }];
      const { planned, changed } = run({ animals }, design);
      const own = whatIf(design, withAdditions(design, animals), kb, { days: 42 });
      expect(peak(changed ?? [])).toBeGreaterThan(peak(planned) * 2);
      expect(peak(changed ?? []) / peak(own.after.points)).toBeGreaterThan(0.9);
      expect(peak(changed ?? []) / peak(own.after.points)).toBeLessThan(1.1);
    }
  });

  it("shows the danger of switching the filter off", () => {
    const { lines } = run({ animals: [], filter: "none" });
    expect(["warn", "stop"]).toContain(lines[0].tone);
  });

  it("gets a new tank ready sooner with media from an old one", () => {
    const design = { ...runningTank(), status: "planning" as const, startedAt: null };
    const ready = (seeded: boolean): number =>
      outlook(design, kb, NO_TRIAL, {
        days: 120,
        start: { method: "fishless", seeded },
        nitrateTarget: 40,
        prefs: METRIC,
      }).planned.find((p) => p.phase !== "cycling")?.day ?? Infinity;
    expect(ready(true)).toBeLessThan(ready(false));
  });

  it("keeps habits out of the saved plan", () => {
    const design = runningTank();
    const next = applyTrial(design, {
      animals: [{ speciesId: "ember-tetra", count: 8 }],
      plantLevel: "light",
      filter: "very-heavy",
      feeding: 2,
    });
    expect(next.livestock.find((l) => l.speciesId === "ember-tetra")?.count).toBe(8);
    expect(next.plantLevel).toBe("light");
    expect(next.equipment.filterStrength).toBe("very-heavy");
    expect(next.equipment.filterType).toBe(design.equipment.filterType);
  });
});

describe("equipment", () => {
  it("rounds the heater up to a size that shops sell", () => {
    const size = heaterSize(runningTank(), 18);
    expect(size).not.toBeNull();
    expect([25, 50, 75, 100, 150, 200, 250, 300]).toContain(size?.each);
    expect(size?.each ?? 0).toBeGreaterThan(size?.average ?? Infinity);
    expect(heaterSize(runningTank(), 30)).toBeNull();
  });

  it("splits the work between several heaters in a large tank", () => {
    const design = runningTank();
    const large = {
      ...design,
      tank: { ...design.tank, lengthCm: 200, widthCm: 70, heightCm: 70, lid: false },
    };
    expect(heaterSize(large, 14)?.count).toBeGreaterThan(1);
  });

  it("compares the heater in the tank with the one it needs", () => {
    const health = (heaterWatts?: number) =>
      checkEquipment(withEquipment({ heater: true, heaterWatts }), kb, METRIC).heater.health;
    expect(health()).toBe("good");
    expect(health(10)).toBe("warn");
    expect(health(heaterSize(runningTank(), 18)?.each)).toBe("good");
    expect(health(1200)).toBe("note");
  });

  it("asks for a heater when the room is colder than the animals like", () => {
    expect(checkEquipment(withEquipment({ heater: false }), kb, METRIC).heater.health).toBe("warn");
  });

  it("checks the flow against the animals", () => {
    const { low, high } = checkFlow(runningTank(), kb);
    const health = (turnover: number) =>
      checkEquipment(withEquipment({ turnover }), kb, METRIC).filter.health;
    expect(health(low - 1)).toBe("warn");
    expect(health((low + high) / 2)).toBe("good");
    expect(health(high + 5)).toBe("warn");
    expect(checkEquipment(withEquipment({ filterType: "none" }), kb, METRIC).filter.text).toBe(
      planCopy.equipment.flow.none,
    );
  });

  it("checks light and carbon dioxide against the plants", () => {
    const thirsty = plant("thirsty-plant", { light: "high", co2: "required" });
    const rich = { ...kb, plantsById: new Map([...kb.plantsById, [thirsty.id, thirsty]]) };
    const design = {
      ...withEquipment({ lightLevel: "low", co2: "none" }),
      plants: [{ plantId: thirsty.id, count: 3 }],
    };
    const checks = checkEquipment(design, rich, METRIC);
    expect(checks.light.text).toContain("thirsty plant");
    expect(checks.co2.health).toBe("warn");
    const bare = checkEquipment({ ...design, plants: [] }, rich, METRIC);
    expect(bare.light.health).toBe("good");
    expect(bare.co2.health).toBe("good");
  });
});

describe("soil and stone", () => {
  it("turns a depth into bags", () => {
    const design = runningTank();
    const bed = bedAmount(design, kb, METRIC);
    expect(bed.litres).toBeGreaterThan(0);
    expect(bed.kg).toBeCloseTo(bed.litres * (bed.material?.densityKgPerL ?? 0));
    const { count, bagSize, bagUnit } = bed.layers[0].bags;
    expect(count * bagSize).toBeGreaterThanOrEqual(bagUnit === "l" ? bed.litres : bed.kg);
    const { scene } = design;
    const bare = {
      ...design,
      scene: { ...scene, substrate: { ...scene.substrate, frontCm: 0, backCm: 0 } },
    };
    expect(bedAmount(bare, kb, METRIC).layers[0].bags.count).toBe(0);
  });

  it("still gives an amount for a substrate it does not know", () => {
    const bed = bedAmount({ ...runningTank(), substrateId: "moon-dust-xyz" }, kb, METRIC);
    expect(bed.price).toBeNull();
    expect(bed.kg).toBeGreaterThan(0);
  });

  it("warns when a limy bed meets animals from soft water", () => {
    const sand = material("coral-sand", { hardness: "raises" });
    const withSand = { ...kb, materialsById: new Map([...kb.materialsById, [sand.id, sand]]) };
    const soft = [...kb.speciesById.values()].find((s) => s.gh[1] <= 10);
    const hard = [...kb.speciesById.values()].find((s) => s.gh[1] >= 20);
    if (!soft || !hard) throw new Error("The fixtures need both kinds");
    const on = (substrateId: string, speciesId: string): TankDesign => ({
      ...runningTank(),
      substrateId,
      livestock: [{ speciesId, count: 6 }],
    });
    expect(hardeningBed(on(sand.id, soft.id), withSand)?.speciesIds).toEqual([soft.id]);
    expect(hardeningBed(on(sand.id, hard.id), withSand)).toBeNull();
    expect(hardeningBed(on("natural-sand", soft.id), withSand)).toBeNull();
  });

  it("chooses how a substrate looks in the tank", () => {
    expect(assetFor(material("a", { nutrientRich: true }))).toBe("aqua-soil");
    expect(assetFor(material("b", { hardness: "raises" }))).toBe("white-aragonite");
    expect(assetFor(material("c", { grainMm: [2, 6] }))).toBe("river-gravel");
    expect(assetFor(material("black-sand-x", { grainMm: [0.5, 1] }))).toBe("black-sand");
    expect(assetFor(material("d", { grainMm: [0.5, 1] }))).toBe("natural-sand");
  });

  it("counts shapes of one stone together", () => {
    const design = runningTank();
    const piece = (id: string, asset: string) => ({
      id,
      kind: "hardscape" as const,
      asset,
      x: 0,
      y: 0,
      z: 0,
      rotY: 0,
      tiltX: 0,
      tiltZ: 0,
      scale: 1,
      seed: 1,
    });
    const found = stones(
      {
        ...design,
        scene: {
          ...design.scene,
          items: [piece("1", "seiryu-a"), piece("2", "seiryu-b"), piece("3", "spider-wood-a")],
        },
      },
      kb,
    );
    expect(found.map((s) => [s.key, s.count])).toEqual([
      ["seiryu", 2],
      ["spider-wood", 1],
    ]);
  });

  it("asks more of the floor as the tank grows", () => {
    const design = runningTank();
    const sized = (lengthCm: number, widthCm: number, heightCm: number) =>
      floorLoad({ ...design, tank: { ...design.tank, lengthCm, widthCm, heightCm } }, kb).floor;
    const { weight } = floorLoad(design, kb);
    expect(weight.totalKg).toBeGreaterThan(weight.filledKg);
    expect(sized(40, 25, 25)).toBe("fine");
    expect(sized(120, 50, 50)).toBe("place-well");
    expect(sized(250, 80, 75)).toBe("get-advice");
  });
});

describe("planting", () => {
  it("sorts plants by place and estimates how much they cover", () => {
    const carpet = plant("carpet", { form: "carpet", widthCm: [5, 5], heightCm: [2, 5] });
    const tall = plant("tall", {
      form: "stem",
      placement: ["background"],
      heightCm: [30, 60],
      widthCm: [10, 10],
    });
    const local = {
      ...kb,
      plantsById: new Map([
        [carpet.id, carpet],
        [tall.id, tall],
      ]),
    };
    const design = runningTank({
      plants: [
        { plantId: carpet.id, count: 10 },
        { plantId: tall.id, count: 4 },
        { plantId: "gone", count: 3 },
      ],
    });
    const plan = plantingPlan(design, local, METRIC);
    expect(plan.rows.map((r) => r.zone)).toEqual(["back", "front"]);
    expect(plan.total).toBe(14);
    expect(plan.cover).toBeGreaterThan(5);
    const more = plantingPlan(
      { ...design, plants: [{ plantId: tall.id, count: 60 }] },
      local,
      METRIC,
    );
    expect(more.level).toBe("heavy");
    expect(plantingPlan({ ...design, plants: [] }, local, METRIC).level).toBe("none");
  });

  it("warns only about what is also a step to take", () => {
    const needy = plant("needy", { light: "high", co2: "required", richSubstrate: true });
    const local = { ...kb, plantsById: new Map([[needy.id, needy]]) };
    const base = runningTank({ plants: [{ plantId: needy.id, count: 3 }] });
    const design = {
      ...base,
      substrateId: kb.materials.find((m) => m.type === "substrate" && !m.nutrientRich)?.id ?? "",
      equipment: { ...base.equipment, lightLevel: "low" as const, co2: "none" as const },
    };
    const [{ remarks }] = plantingPlan(design, local, METRIC).rows;
    const words = planCopy.plants.warnings;
    expect(remarks.filter((r) => r.health === "warn").map((r) => r.text)).toEqual([
      words.light,
      words.co2,
    ]);
    const checks = checkEquipment(design, local, METRIC);
    expect([checks.light.health, checks.co2.health]).toEqual(["warn", "warn"]);
    expect(remarks).toContainEqual({ health: "note", text: words.soil });
  });
});

describe("what to do next", () => {
  const steps = (design: TankDesign, over = 0, found: readonly Issue[] = [], own = true) =>
    nextSteps(
      design,
      {
        issues: sortIssues(found, design.watching).items,
        rows: readings(design, kb, METRIC),
        checks: checkEquipment(design, kb, METRIC),
        inUse: own && design.status !== "planning",
        setup: { over, limit: 300 },
        buying:
          own && design.status === "planning"
            ? { price: { low: 400, high: 680 }, tank: true }
            : null,
      },
      NOW,
    );
  const issue = (id: string, over: Partial<Issue> = {}): Issue => ({
    id: `${id}:tetra`,
    severity: "warn",
    title: id,
    detail: "Why",
    speciesIds: [],
    topic: "aggression",
    ...over,
  });
  /** A tank whose equipment and water ask for nothing. */
  const calm = tested({ ammonia: 0, nitrite: 0, nitrate: 5, ph: 7, gh: 6, kh: 4, tempC: 25 });

  it("puts danger first and links to the section that explains it", () => {
    const [first] = steps(tested({ nitrite: 2 }));
    expect(first).toMatchObject({ id: "nitrite", health: "stop", place: "water" });
  });

  it("brings ammonia to the top while animals may be in a tank that is starting up", () => {
    const design = tested({ ammonia: 2, tempC: 17 }, { ...runningTank(), status: "cycling" });
    expect(steps(design)[0]).toMatchObject({
      id: "ammonia",
      title: planCopy.water.headline.unsure(planCopy.water.measures.ammonia),
      detail: say.ammoniaDo(partOfWater(design, 50, METRIC), { sure: false, stopFeeding: true }),
    });
  });

  it("says once what several readings call for", () => {
    const details = steps(tested({ ammonia: 8, nitrite: 1, nitrate: 90, kh: 0, ph: 6 })).map(
      (s) => s.detail,
    );
    expect(new Set(details).size).toBe(details.length);
  });

  it("asks for a test when there is none, or when it is old", () => {
    expect(steps(runningTank()).some((s) => s.id === "no-test")).toBe(true);
    const old = tested({ at: "2026-03-01T10:00:00.000Z", ph: 7 });
    expect(steps(old).some((s) => s.id === "old-test")).toBe(true);
    expect(steps(tested({ ph: 7 })).some((s) => s.id.endsWith("-test"))).toBe(false);
  });

  it("does not ask for tests before the tank is filled", () => {
    const ids = steps({ ...runningTank(), status: "planning" }).map((s) => s.id);
    expect(ids).not.toContain("no-test");
  });

  it("leads from a plan without problems to a tank that is ready for animals", () => {
    const plan: TankDesign = { ...calm, status: "planning" };
    const found = steps(plan, 0, [
      issue("substrate-grain", { severity: "note", topic: "substrate" }),
      issue("bullying"),
    ]);
    // A caution is something to fix, as it is on Stock, and a plan is changed most easily before anything is bought.
    expect(found).toMatchObject([
      { id: "bullying:tetra" },
      { id: "substrate-grain:tetra", health: "warn" },
      { id: "buy", place: "shopping", title: planCopy.overview.start.buy },
      { id: "fill", place: "jobs" },
    ]);
    // Nobody buys the sample tank, and one that is filled has other work.
    for (const list of [steps(plan, 0, [], false), steps(calm)])
      expect(list.some((s) => s.id === "buy" || s.id === "fill")).toBe(false);
  });

  it("puts conflicts before the next test, most serious first", () => {
    const old = {
      ...calm,
      tests: calm.tests.map((t) => ({ ...t, at: "2026-03-01T10:00:00.000Z" })),
    };
    const found = steps(old, 0, [
      issue("wood-acid", { severity: "note", topic: "hardness", fix: "Choose other wood" }),
      issue("bullying"),
      issue("predation", { severity: "stop" }),
    ]);
    const at = (id: string) => found.findIndex((s) => s.id.startsWith(id));
    expect(at("predation")).toBe(0);
    expect(at("old-test")).toBe(found.length - 1);
    expect(found[at("wood-acid")]).toMatchObject({ detail: "Choose other wood", place: "pieces" });
  });

  it("links each conflict to where it can be changed", () => {
    const place = (id: string, topic: Issue["topic"]) =>
      steps(calm, 0, [issue(id, { topic })]).find((s) => s.id.startsWith(id))?.place;
    expect(place("substrate-grain", "substrate")).toBe("ground");
    expect(place("wood-hard-fish", "hardness")).toBe("pieces");
    expect(place("plants-eaten", "plants")).toBe("plants");
    expect(place("oxygen", "equipment")).toBe("equipment");
    expect(place("bullying", "aggression")).toBe("animals");
  });

  it("leaves out advice that is not a conflict", () => {
    const ids = steps(calm, 0, [
      issue("medicine", { severity: "note", topic: "invertebrates" }),
      issue("not-cycled", { severity: "stop", topic: "cycle" }),
    ]).map((s) => s.title);
    expect(ids).not.toContain("medicine");
    expect(ids).not.toContain("not-cycled");
  });

  it("does not say the same twice", () => {
    const open = { ...calm, equipment: { ...calm.equipment, heater: false } };
    const heat = steps(open, 0, [issue("no-heater", { topic: "equipment" })]).filter(
      (s) => s.id === "heater" || s.id.startsWith("no-heater"),
    );
    expect(heat).toHaveLength(1);
    // The reading already says that the water is too cold.
    const cold = steps(tested({ tempC: 12 }), 0, [issue("temp-low", { topic: "temperature" })]);
    expect(cold.some((s) => s.id === "tempC")).toBe(true);
    expect(cold.some((s) => s.id.startsWith("temp-low"))).toBe(false);
  });

  it("does not ask for a test of the sample tank", () => {
    expect(steps(runningTank(), 0, [], false).map((s) => s.id)).not.toContain("no-test");
  });

  it("lists the problems that Stock and Tank count", () => {
    const mix: TankDesign = {
      ...calm,
      livestock: [
        { speciesId: "white-cloud-minnow", count: 8 },
        { speciesId: "cardinal-tetra", count: 8 },
      ],
    };
    const { items } = toFix(mix, kb);
    const ids = steps(mix, 0, checkTank(mix, kb)).map((s) => s.id);
    // Equipment is checked by the plan itself, and a reading outranks the rule about the same value.
    const shared = items.filter(
      (i) => !partOf(i) && i.topic !== "cycle" && i.topic !== "temperature",
    );
    for (const { id } of shared) expect(ids).toContain(id);
  });

  it("leaves out what the owner keeps and watches", () => {
    const found = [issue("predation")];
    const watching = { ...calm, watching: [{ id: "predation:tetra", severity: "warn" as const }] };
    expect(steps(calm, 0, found).map((s) => s.id)).toContain("predation:tetra");
    expect(steps(watching, 0, found).map((s) => s.id)).not.toContain("predation:tetra");
  });

  it("says what goes over the budget where the money is spent, and only while it can still be changed", () => {
    const planned: TankDesign = { ...calm, status: "planning" };
    const over = steps(planned, 120);
    // It was seen and accepted when the plan was chosen, so it does not push the shopping down.
    expect(over.map((s) => s.id)).toEqual(["buy", "fill"]);
    expect(over[0].detail).toContain(planCopy.overview.start.buyOver("$120", "$300"));
    expect(steps(planned).find((s) => s.id === "buy")?.detail).not.toContain("over your limit");
    expect(steps(planned, 120, [], false).map((s) => s.id)).toEqual(["budget"]);
    expect(steps(calm, 120).map((s) => s.id)).not.toContain("budget");
  });
});

describe("ways to spend less", () => {
  const swap = (id: string, patch: BudgetSwap["patch"] = {}): BudgetSwap => ({
    id,
    title: "Title",
    why: "",
    saves: 10,
    savesMonthly: 0,
    patch,
  });

  it("names what each button does", () => {
    const design = runningTank();
    const { equipment, livestock } = design;
    const [first] = livestock;
    expect(swapLabel(swap("sand"), design, kb)).toBe("Switch to sand");
    expect(
      swapLabel(swap("filter", { equipment: { ...equipment, filterType: "sponge" } }), design, kb),
    ).toBe("Use a sponge filter");
    const species = kb.speciesById.get(first.speciesId);
    if (!species) throw new Error("No species");
    expect(
      swapLabel(
        swap("fewer", {
          livestock: livestock.map((l) => (l === first ? { ...l, count: 6 } : l)),
        }),
        design,
        kb,
      ),
    ).toBe(planCopy.costs.swaps.reduce(countName(species, 6)));
    expect(swapLabel(swap("new-kind"), design, kb)).toBe("Title");
  });
});

describe("tank files", () => {
  it("brings back everything except the id", () => {
    const design: TankDesign = {
      ...tested({ ph: 7, note: "Cloudy" }),
      tasksDone: { feed: "2026-05-19T10:00:00.000Z" },
      costs: { owned: ["tank"], roomTempC: 17, pricePerKwh: 0.3 },
      diary: [{ id: "n", at: "2026-05-18T10:00:00.000Z", kind: "death", text: "One\nneon tetra" }],
    };
    const back = fromFile(toFile(design));
    expect(back?.id).not.toBe(design.id);
    expect({ ...back, id: design.id }).toEqual(design);
  });

  it("rejects anything else", () => {
    expect(fromFile("not json")).toBeNull();
    expect(fromFile("{}")).toBeNull();
    const broken = JSON.parse(toFile(runningTank())) as { design: { tank: { lengthCm: unknown } } };
    broken.design.tank.lengthCm = "long";
    expect(fromFile(JSON.stringify(broken))).toBeNull();
  });

  it("rejects dates nobody can read and tanks without room for water", () => {
    const good = runningTank();
    const [first] = good.livestock;
    const bad: Partial<TankDesign>[] = [
      { tests: [test({ at: "31/31/2026", ph: 7 })] },
      { tasksDone: { "water-change": "soon" } },
      { startedAt: "last spring" },
      { updatedAt: "" },
      { diary: [{ id: "n", at: "one day", kind: "note", text: "Fed" }] },
      { livestock: [{ ...first, addedAt: "yesterday" }] },
      { tank: { ...good.tank, waterGapCm: good.tank.heightCm } },
    ];
    for (const over of bad) expect(fromFile(toFile({ ...good, ...over }))).toBeNull();
    expect(fromFile(toFile({ ...good, startedAt: "2026-05-19" }))).not.toBeNull();
  });
});
