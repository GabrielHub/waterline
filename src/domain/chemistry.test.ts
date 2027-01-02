import { describe, expect, test } from "vite-plus/test";
import { FILTER_READY } from "../copy/chemistry";
import { loadKb } from "../data";
import type { Kb } from "../data";
import {
  adviceFrom,
  chemistryInput,
  constantsFrom,
  evaporationLitres,
  FLUSH_PERCENT,
  forecast,
  nitrateChange,
  oxygenSaturation,
  phFrom,
  plannedNitrate,
  plannedWaterChange,
  readyDay as likelyReadyDay,
  simulate,
  startMethod,
  summarise,
  waterChangeFor,
  whatIf,
} from "./chemistry";
import { nitrateTarget } from "./limits";
import type { ChemistryPoint } from "./chemistry";
import { fixtureKb, PARAMETERS, runningTank, species } from "./planning.fixtures";
import { CLEAR_PPM, unionisedFraction } from "./toxins";
import type { TankDesign } from "./types";

const kb = fixtureKb();
const peakDay = (points: ChemistryPoint[], key: "ammonia" | "nitrite"): number =>
  points.reduce((a, b) => (b[key] > a[key] ? b : a)).day;
const readyDay = (points: ChemistryPoint[]): number =>
  points.find((p) => p.phase !== "cycling")?.day ?? Infinity;

/** Nothing but a filter: the plain fishless start most guides describe. */
const bareStart = (over: Partial<TankDesign> = {}): TankDesign =>
  runningTank({
    status: "cycling",
    substrateId: "natural-sand",
    plantLevel: "none",
    plants: [],
    water: { ...runningTank().water, ph: 7.6, kh: 6 },
    ...over,
  });
const hob = (d: TankDesign): TankDesign => ({
  ...d,
  equipment: { ...d.equipment, filterType: "hob", filterStrength: "standard" },
});

describe("water constants", () => {
  test("free ammonia follows Emerson: about 5 percent at pH 8 and 25 C, ten times less per pH unit", () => {
    expect(unionisedFraction(8, 25)).toBeCloseTo(0.054, 2);
    expect(unionisedFraction(7, 25)).toBeCloseTo(0.0057, 3);
    expect(unionisedFraction(8, 30)).toBeGreaterThan(unionisedFraction(8, 20));
  });
  test("oxygen saturation and the carbonate curve match published tables", () => {
    expect(oxygenSaturation(25)).toBeCloseTo(8.25, 1);
    expect(oxygenSaturation(20)).toBeCloseTo(9.1, 1);
    // The hobby rule: CO2 = 3 x KH x 10 ^ (7 - pH).
    expect(Math.abs(phFrom(4, 12, 25) - 7)).toBeLessThan(0.1);
  });
});

describe("starting a filter", () => {
  const points = forecast(bareStart(), kb, { days: 80 });

  test("a fishless start takes four to eight weeks at 25 C", () => {
    expect(readyDay(points)).toBeGreaterThanOrEqual(28);
    expect(readyDay(points)).toBeLessThanOrEqual(56);
  });
  test("ammonia peaks first, then nitrite, then nitrate rises", () => {
    const nitriteDay = peakDay(points, "nitrite");
    expect(peakDay(points, "ammonia")).toBeLessThan(nitriteDay);
    expect(nitriteDay).toBeLessThan(readyDay(points));
    expect(points[peakDay(points, "nitrite")].nitrite).toBeGreaterThan(2);
    expect(points[readyDay(points)].nitrate).toBeGreaterThan(points[nitriteDay].nitrate + 10);
  });
  test("ammonia and nitrite stay at zero once the animals are in", () => {
    const living = forecast(bareStart(), kb, { days: 160 }).filter((p) => p.stocked > 0);
    expect(living[living.length - 1].phase).toBe("running");
    for (const p of living) {
      expect(p.ammonia).toBeLessThan(0.1);
      expect(p.nitrite).toBeLessThan(0.25);
    }
  });
  test("seeding from an established filter shortens it to days", () => {
    expect(readyDay(forecast(bareStart(), kb, { days: 40, seed: 0.4 }))).toBeLessThanOrEqual(10);
  });
  test("one dose gone in a day is not enough, two in a row are", () => {
    const ready = readyDay(points);
    expect([points[ready - 2], points[ready - 1]].every((p) => p.dosed)).toBe(true);
    for (const p of [points[ready - 1], points[ready]]) {
      expect(p.ammonia).toBeLessThan(CLEAR_PPM);
      expect(p.nitrite).toBeLessThan(CLEAR_PPM);
    }
    // The big change comes before the first animals, and takes the nitrate from all that dosing with it.
    expect(points[ready].waterChanged).toBe(FLUSH_PERCENT);
    expect(points[ready + 1].nitrate).toBeLessThan(20);
  });
  test("bicarbonate keeps the bacteria going in soft water, and a cool tank gets there later", () => {
    const { water } = bareStart();
    const soft = forecast(bareStart({ water: { ...water, ph: 6.8, kh: 2 } }), kb, { days: 80 });
    const start = soft.slice(1, readyDay(soft));
    expect(Math.min(...start.map((p) => p.kh))).toBeGreaterThan(2);
    expect(readyDay(soft)).toBeLessThanOrEqual(45);
    const cool = forecast(bareStart({ water: { ...water, tempC: 20.5 } }), kb, { days: 80 });
    expect(readyDay(cool)).toBeGreaterThan(readyDay(points));
    expect(readyDay(cool)).toBeLessThanOrEqual(63);
  });
  test("cold water slows it down", () => {
    const cold = bareStart({ water: { ...bareStart().water, tempC: 18 } });
    expect(readyDay(forecast(cold, kb, { days: 120 }))).toBeGreaterThan(readyDay(points) + 7);
  });
  test("starting with fish exposes them to ammonia and nitrite", () => {
    const s = summarise(forecast(bareStart(), kb, { days: 50, method: "fish-in" }));
    expect(s.ammoniaPeak).toBeGreaterThan(0.5);
    expect(s.nitritePeak).toBeGreaterThan(1);
  });
  describe("with animals already inside", () => {
    const start = { startedAt: "2026-05-01", ...{ livestock: runningTank().livestock } };
    const dated = bareStart({
      ...start,
      livestock: start.livestock.map((l, i) => (i ? l : { ...l, addedAt: "2026-05-20" })),
    });
    const ticked = (at: string) => bareStart({ ...start, tasksDone: { "setup-animals-1": at } });

    test("knows how the filter was started", () => {
      expect(startMethod(bareStart(start), kb)).toBe("fishless");
      expect(startMethod(dated, kb)).toBe("fish-in");
      expect(startMethod(ticked("2026-05-04"), kb)).toBe("fish-in");
      // Five weeks of dosing came first, as the schedule asks.
      expect(startMethod(ticked("2026-06-05"), kb)).toBe("fishless");
      expect(startMethod({ ...dated, status: "running" }, kb)).toBe("fishless");
    });
    test("forecasts the ones that are in, without any dosing", () => {
      const points = forecast(dated, kb, { days: 40 });
      expect(points.some((p) => p.dosed)).toBe(false);
      const food = (d: TankDesign, method?: "fish-in"): number =>
        chemistryInput(d, kb, { method }).animals.foodGPerDay;
      expect(food(dated)).toBeLessThan(food(dated, "fish-in"));
      expect(food({ ...dated, livestock: dated.livestock.slice(0, 1) })).toBeCloseTo(food(dated));
    });
  });
  test("fresh soil adds ammonia of its own and lowers hardness", () => {
    const soil = forecast(bareStart({ substrateId: "aqua-soil" }), kb, { days: 20 });
    expect(Math.max(...soil.map((p) => p.ammonia))).toBeGreaterThan(2.5);
    expect(soil[14].kh).toBeLessThan(points[14].kh - 1);
  });
  test("a test result corrects the run", () => {
    const startedAt = "2026-01-01T08:00:00.000Z";
    const at = "2026-01-16T08:00:00.000Z";
    const tested = bareStart({
      startedAt,
      tests: [{ id: "t", at, ammonia: 0, nitrite: 0, nitrate: 20 }],
    });
    const run = forecast(tested, kb, { days: 60 });
    expect(run[15].nitrate).toBeCloseTo(20, 0);
    expect(readyDay(run)).toBeLessThan(readyDay(points));
  });
});

test("the day the filter is ready is that of the forecast, also for a tank that was changed since", () => {
  const start = bareStart();
  const day = (d: TankDesign): number => readyDay(forecast(d, kb, { days: 120 }));
  const warmer = { ...start, water: { ...start.water, tempC: start.water.tempC + 4 } };
  for (const tank of [start, warmer, hob(start), { ...start, status: "running" as const }, start])
    expect(likelyReadyDay(tank, kb)).toBe(day(tank));
  expect(day(warmer)).not.toBe(day(start));
});

describe("a running tank", () => {
  const tank = hob(bareStart({ status: "running" }));
  const points = forecast(tank, kb, { days: 56, waterChange: { percent: 30, everyDays: 7 } });

  test("ammonia stays at zero and nitrate climbs in a sawtooth", () => {
    expect(Math.max(...points.map((p) => p.ammonia))).toBeLessThan(0.1);
    const changes = points.filter((p) => p.waterChanged > 0);
    expect(changes).toHaveLength(7);
    for (const p of changes) {
      expect(points[p.day + 1].nitrate).toBeLessThan(p.nitrate - 2);
      expect(points[p.day - 1].nitrate).toBeLessThan(p.nitrate);
    }
  });
  test("skipping water changes lets nitrate run up and hardness run down", () => {
    const never = forecast(tank, kb, { days: 56, waterChange: { percent: 0, everyDays: 999 } });
    expect(never[56].nitrate).toBeGreaterThan(points[56].nitrate + 20);
    expect(never[56].kh).toBeLessThan(points[56].kh);
  });
  test("plants take nitrate", () => {
    const planted = { ...tank, plantLevel: "heavy" as const };
    const same = { days: 56, waterChange: { percent: 30, everyDays: 7 } };
    expect(summarise(forecast(planted, kb, same)).nitrate).toBeLessThan(summarise(points).nitrate);
  });
  test("each value starts from its own newest test", () => {
    const day = (ago: number): string => new Date(Date.now() - ago * 86_400_000).toISOString();
    const tests = [
      { id: "a", at: day(20), nitrate: 80 },
      { id: "b", at: day(2), ammonia: 1.5, nitrite: 0.5 },
      { id: "c", at: day(1), ammonia: 1 },
      { id: "d", at: day(0), ph: 7.2, kh: 3 },
    ];
    const [first] = forecast(runningTank({ tests }), kb, { days: 1 });
    expect(first).toMatchObject({ ammonia: 1, nitrite: 0.5, kh: 3 });
    // Three weeks old says nothing about today.
    expect(first.nitrate).toBeLessThan(60);
  });
  test("a recent test sets the starting point", () => {
    const tested = { ...tank, tests: [{ id: "t", at: new Date().toISOString(), nitrate: 80 }] };
    expect(forecast(tested, kb, { days: 5 })[0].nitrate).toBeCloseTo(80, 0);
  });
  test("chloramine leaves a trace of ammonia after a water change", () => {
    const treated: TankDesign = { ...tank, water: { ...tank.water, tapTreatment: "chloramine" } };
    expect(chemistryInput(treated, kb).tap.ammonia).toBeGreaterThan(0.3);
  });
  test("the model stays finite and positive when it is pushed hard", () => {
    const input = chemistryInput(tank, kb);
    const crowded = {
      ...input,
      waterL: 20,
      animals: { foodGPerDay: 12, wasteFactor: 2 },
      filter: { mediaM2: 0, turnover: 0 },
    };
    for (const p of simulate(crowded, 60))
      for (const v of [p.ammonia, p.nitrite, p.nitrate, p.ph, p.kh, p.oxygen, p.algae]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
  });
});

describe("what if", () => {
  const tank = hob(bareStart({ status: "running" }));

  test("taking the filter out gives a mini-cycle and less oxygen", () => {
    const none = { ...tank, equipment: { ...tank.equipment, filterType: "none" as const } };
    const { before, after, lines } = whatIf(tank, none, kb);
    expect(before.summary.ammoniaDays).toBe(0);
    expect(after.summary.ammoniaPeak).toBeGreaterThan(0.25);
    expect(after.summary.nitritePeak).toBeGreaterThan(0.25);
    expect(after.summary.oxygen).toBeLessThan(before.summary.oxygen - 1);
    expect(lines[0].text).toMatch(/^Ammonia rises to/);
  });
  test("adding many fish at once gives a mini-cycle, adding a few does not", () => {
    const stock = (cardinals: number): TankDesign => ({
      ...tank,
      livestock: [...tank.livestock.slice(1), { speciesId: "cardinal-tetra", count: cardinals }],
    });
    expect(whatIf(tank, stock(160), kb).after.summary.ammoniaPeak).toBeGreaterThan(0.25);
    expect(whatIf(tank, stock(26), kb).after.summary.ammoniaPeak).toBeLessThan(0.25);
  });
  test("no change says so", () => {
    expect(whatIf(tank, tank, kb).lines).toEqual([
      { tone: "good", text: "The water stays about the same." },
    ]);
  });
});

describe("advice", () => {
  test("reads a fishless start as dated events in order", () => {
    const points = forecast(bareStart(), kb, { days: 80 });
    const advice = adviceFrom(points, { startedAt: "2026-01-01T00:00:00.000Z" });
    const ids = advice.map((a) => a.id);
    expect(ids.indexOf("ammonia-peak")).toBeLessThan(ids.indexOf("nitrite-peak"));
    expect(ids.indexOf("nitrite-peak")).toBeLessThan(ids.indexOf("cycled"));
    const nitrite = advice.find((a) => a.id === "nitrite-peak");
    expect(nitrite?.text).toMatch(/^Nitrite peaks near [\d.]+ ppm around day \d+$/);
    expect(nitrite?.date?.slice(0, 7)).toBe("2026-01");
    expect(advice.every((a) => a.tone === "good" || a.tone === "note")).toBe(true);
    // After the day it names, the reading really does stay down.
    const clear = advice.find((a) => a.id === "nitrite-clear");
    expect(points.slice(clear?.day).every((p) => p.nitrite < CLEAR_PPM)).toBe(true);
  });
  test("lets a water test decide when the first animals come, and gives the change as an amount", () => {
    const points = forecast(bareStart(), kb, { days: 80 });
    const cycled = (volume?: (percent: number) => string) =>
      adviceFrom(points, { volume }).find((a) => a.id === "cycled")?.action;
    expect(cycled()).toContain(FILTER_READY);
    expect(cycled()).toContain("change 80% of the water");
    expect(cycled((percent) => `${percent / 10} gal`)).toContain("change 80% (8 gal) of the water");
  });
  test("warms the water only while no animals live in it", () => {
    const stuck = (method: "fishless" | "fish-in") =>
      adviceFrom(forecast(bareStart(), kb, { days: 12, method })).find((a) => a.id === "not-cycled")
        ?.action;
    expect(stuck("fishless")).toMatch(/While the tank has no animals, you can also warm the water/);
    expect(stuck("fish-in")).not.toMatch(/warm/);
    expect(stuck("fish-in")).toContain("range your animals need");
  });
  test("with animals in the tank, 0.5 ppm is already urgent", () => {
    const peak = (nitrite: number) =>
      adviceFrom(
        [0, nitrite, 0].map((v, day) => ({
          ...forecast(runningTank(), kb, { days: 1 })[0],
          day,
          nitrite: v,
        })),
      ).find((a) => a.id === "nitrite-peak");
    expect(peak(0.3)?.tone).toBe("warn");
    expect(peak(0.5)?.tone).toBe("stop");
    expect(peak(0.5)?.action).toMatch(/25%.*any nitrite.*50%.*0.5 ppm/);
  });
  describe("with animals and ammonia in the water", () => {
    const advise = (...changes: Partial<ChemistryPoint>[]) => {
      const [first] = forecast(runningTank(), kb, { days: 1 });
      const points = [{}, ...changes, {}].map((over, day) => ({ ...first, day, ...over }));
      const volume = (percent: number) => `${percent} L`;
      return new Map(adviceFrom(points, { volume }).map((a) => [a.id, a]));
    };
    test("binds it first when the water is acidic, whatever else is wrong", () => {
      const acidic = { ammonia: 8, nitrite: 1, nitrate: 90, kh: 0.5, ph: 6.2, freeAmmonia: 0.01 };
      const advice = advise(acidic);
      for (const id of ["ammonia-peak", "nitrite-peak"]) {
        expect(advice.get(id)?.tone, id).toBe("stop");
        expect(advice.get(id)?.action, id).toMatch(/binds ammonia before.*change 10% \(\d+ L\)/);
        expect(advice.get(id)?.action, id).not.toMatch(/50%/);
      }
      for (const id of ["nitrate-high", "hardness-low"])
        expect(advice.get(id)?.action, id).toMatch(/^Treat the ammonia first/);
      // The same amount in alkaline water is changed at once.
      expect(advise({ ...acidic, ph: 7.4 }).get("ammonia-peak")?.action).toMatch(/50%/);
    });
    test("warns before a kit shows it when the water is alkaline enough", () => {
      const trace = advise({ ammonia: 0.24, ph: 8.7, freeAmmonia: 0.06 }).get("ammonia-peak");
      expect(trace).toMatchObject({ tone: "stop" });
      expect(trace?.action).toMatch(/even a little ammonia/);
      expect(advise({ ammonia: 0.24, freeAmmonia: 0.01 }).has("ammonia-peak")).toBe(false);
    });
  });
  test("the oxygen warning takes the day and the value from the same reading", () => {
    const [first] = forecast(runningTank(), kb, { days: 1 });
    const low = adviceFrom(
      [7, 4.8, 4.1, 3.2].map((oxygen, day) => ({ ...first, day, oxygen })),
    ).find((a) => a.id === "oxygen-low");
    expect(low).toMatchObject({ day: 1, tone: "stop" });
    expect(low?.text).toMatch(
      /^Oxygen drops to 4.8 mg\/L .* day 1, and to 3.2 mg\/L around day 3$/,
    );
  });
  test("a healthy running tank gets a short, calm answer", () => {
    const advice = adviceFrom(forecast(runningTank(), kb, { days: 42 }));
    expect(advice.map((a) => a.id)).toEqual(["clear", "nitrate-settles"]);
  });
  test("a reading that only falls from here has no day for its peak", () => {
    const tests = [{ id: "t", at: new Date().toISOString(), ammonia: 0, nitrite: 0.25 }];
    const found = adviceFrom(forecast(runningTank({ tests }), kb, { days: 42 }));
    expect(found.find((a) => a.id === "nitrite-peak")?.text).toBe(
      "Nitrite is highest at the start, near 0.25 ppm",
    );
  });
  test("a high last reading that water changes bring down is no rise", () => {
    const after = (nitrate: number, percent = 30) => {
      const tests = [{ id: "t", at: new Date().toISOString(), nitrate }];
      return adviceFrom(
        forecast(runningTank({ tests }), kb, { days: 42, waterChange: { percent, everyDays: 7 } }),
      );
    };
    const found = after(60);
    expect(found.map((a) => a.id)).toEqual(["clear", "nitrate-falls", "nitrate-settles"]);
    expect(found[1].day).toBeGreaterThan(0);
    expect(found[1].text).toMatch(/^Nitrate should fall below 40 ppm by around day \d+$/);
    // At the limit it passes it for a few days until the first water change, which is no rise either.
    expect(after(40).map((a) => a.id)).toEqual(["clear", "nitrate-falls", "nitrate-settles"]);
    // Without water changes it only goes up.
    expect(after(60, 0).find((a) => a.id === "nitrate-high")?.text).toBe(
      "Nitrate stays above 40 ppm",
    );
  });
});

describe("water changes", () => {
  test("one change to reach a target", () => {
    expect(waterChangeFor(20, { nitrate: 40, tapNitrate: 0 })).toMatchObject({
      percent: 50,
      steps: [50],
    });
    expect(waterChangeFor(20, { nitrate: 15, tapNitrate: 5 }).percent).toBe(0);
  });
  const after = (start: number, steps: number[]): number =>
    steps.reduce((left, p) => left * (1 - p / 100), start);
  test("large corrections are split so no single change passes half the tank", () => {
    const { percent, steps, everyDays } = waterChangeFor(20, { nitrate: 70, tapNitrate: 0 });
    expect(percent).toBe(72);
    expect(steps).toHaveLength(2);
    expect(Math.max(...steps)).toBeLessThanOrEqual(50);
    expect(everyDays).toBe(1);
    expect(after(70, steps)).toBeLessThanOrEqual(20);
  });
  test("old water comes down in 25 to 30% steps, two or three days apart, within two weeks", () => {
    expect(waterChangeFor(40, { nitrate: 100, tapNitrate: 0 })).toMatchObject({
      percent: 60,
      steps: [25, 25, 25, 25],
      everyDays: 3,
    });
    for (const nitrate of [81, 120, 160, 250, 400])
      for (const target of [20, 40]) {
        const { steps, everyDays } = waterChangeFor(target, { nitrate, tapNitrate: 5 });
        expect(Math.min(...steps)).toBeGreaterThanOrEqual(25);
        expect(Math.max(...steps)).toBeLessThanOrEqual(30);
        expect([2, 3]).toContain(everyDays);
        expect((steps.length - 1) * everyDays).toBeLessThanOrEqual(nitrate > 250 ? 21 : 16);
        expect(after(nitrate - 5, steps) + 5).toBeLessThanOrEqual(target + 1e-9);
      }
    // A small correction is still one change.
    expect(waterChangeFor(80, { nitrate: 90, tapNitrate: 0 }).steps).toEqual([12]);
    expect(waterChangeFor(60, { nitrate: 85, tapNitrate: 0 }).steps).toEqual([30]);
  });
  test("tap water above the target cannot reach it", () => {
    const advice = waterChangeFor(20, { nitrate: 60, tapNitrate: 30, risePerDay: 1 });
    expect(advice.percent).toBeNull();
    expect(advice.weekly.reachable).toBe(false);
  });
  test("the planned routine follows the load and the lighting", () => {
    const light = plannedWaterChange(runningTank(), kb);
    const crowded = plannedWaterChange(
      runningTank({ plantLevel: "none", livestock: [{ speciesId: "cardinal-tetra", count: 90 }] }),
      kb,
    );
    expect(crowded.percent / crowded.everyDays).toBeGreaterThan(light.percent / light.everyDays);
    const tank = runningTank();
    const lush = {
      ...tank,
      equipment: { ...tank.equipment, co2: "injected" as const, lightLevel: "high" as const },
    };
    expect(plannedWaterChange(lush, kb)).toEqual({ percent: 50, everyDays: 7 });
  });

  test("a nitrate reading above the target calls for one change, or for several apart", () => {
    const tank = { ...runningTank(), water: { ...runningTank().water, tapNitrate: 0 } };
    expect(nitrateChange(tank, kb, 42)).toEqual({ percent: 20, everyDays: null });
    expect(nitrateChange(tank, kb, 72)).toEqual({ percent: 45, everyDays: null });
    expect(nitrateChange(tank, kb, 120)).toEqual({ percent: 25, everyDays: 3 });
    const hard = { ...tank, water: { ...tank.water, tapNitrate: 36 } };
    expect(nitrateChange(hard, kb, 72)).toBeNull();
  });

  test("discus and wild-caught fish need less nitrate than a community", () => {
    const newcomers = [
      species("discus", { scientific: "Symphysodon aequifasciatus" }),
      species("wild-tetra", { flags: ["wild-caught"] }),
      species("wild-snail", { kind: "snail", flags: ["wild-caught"] }),
    ];
    const known = {
      ...kb,
      speciesById: new Map([...kb.speciesById, ...newcomers.map((s) => [s.id, s] as const)]),
    };
    const target = (speciesId: string) => {
      const tank = runningTank();
      return nitrateTarget(
        { ...tank, livestock: [...tank.livestock, { speciesId, count: 6 }] },
        known,
      );
    };
    expect(target("discus")).toBe(20);
    expect(target("wild-tetra")).toBe(20);
    expect(target("wild-snail")).toBe(40);
  });

  test("the planned change follows the tank's own nitrate target", () => {
    const fish = runningTank();
    const shrimp = {
      ...fish,
      livestock: [...fish.livestock, { speciesId: "cherry-shrimp", count: 5 }],
    };
    expect(nitrateTarget(fish, kb)).toBe(40);
    expect(nitrateTarget(shrimp, kb)).toBe(20);
    // Fish tanks are planned below their target, shrimp tanks at it.
    expect(plannedNitrate(fish, kb)).toBe(30);
    expect(plannedNitrate(shrimp, kb)).toBe(20);
    expect(plannedWaterChange(shrimp, kb).percent).toBeGreaterThan(
      plannedWaterChange(fish, kb).percent,
    );
    // Tap water above the target: large changes cannot help, so the plan does not ask for them.
    const water = { ...fish.water, tapNitrate: 30 };
    expect(plannedNitrate({ ...shrimp, water }, kb)).toBe(40);
    expect(plannedWaterChange({ ...shrimp, water }, kb).percent).toBeLessThan(50);
  });

  test("evaporation follows the knowledge base", async () => {
    const real = await loadKb();
    const tank = { ...runningTank().tank, lengthCm: 100, widthCm: 50 };
    const at = (lid: boolean, tempC = 25, from?: Kb): number =>
      evaporationLitres({ tank: { ...tank, lid }, water: { tempC } }, from);
    const mm = (id: string): number => real.parametersById.get(id)?.value ?? NaN;
    expect(at(false, 25, real)).toBeCloseTo(mm("evaporation-open-tank") / 2);
    expect(at(true, 25, real)).toBeCloseTo(mm("evaporation-covered-tank") / 2);
    // The fallbacks are the same figures.
    expect(at(false)).toBeCloseTo(at(false, 25, real));
    expect(at(true)).toBeCloseTo(at(true, 25, real));
    expect(at(false, 28)).toBeGreaterThan(at(false));
  });
});

describe("researched parameters", () => {
  const researched = fixtureKb(PARAMETERS);

  test("replace the fallbacks, in the units of the model", () => {
    expect(constantsFrom(researched)).toMatchObject({
      foodProtein: 0.4,
      excretedN: 0.092,
      biofilmFlux: 0.35,
      plantUptake: 120,
    });
    expect(constantsFrom(kb).biofilmFlux).toBe(0.3);
  });
  test("keep the start of a filter and the running tank realistic", () => {
    const ready = readyDay(forecast(bareStart(), researched, { days: 80 }));
    expect(ready).toBeGreaterThanOrEqual(21);
    expect(ready).toBeLessThanOrEqual(42);
    const running = summarise(forecast(runningTank(), researched, { days: 60 }));
    expect(running.ammoniaPeak).toBeLessThan(0.1);
    expect(running.nitritePeak).toBeLessThan(0.25);
  });
});
