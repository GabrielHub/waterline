import { describe, expect, test, vi } from "vite-plus/test";
import { library } from "../../../copy/library";
import {
  equipment,
  fixtureKb,
  material,
  plant,
  runningTank,
  species,
} from "../../../domain/planning.fixtures";
import { DIRT_ID } from "../../../domain/substrate";
import { METRIC } from "../../../domain/units";
import { findCompany, plausible, varied } from "./companions";
import { animalFit, levelOf, plantFit, plantIssues, suggestedCount } from "./fit";
import { FitQueue } from "./fitQueue";
import type { Fit } from "./fit";
import { effectLine, hasEffect, materialIssues } from "./materials";
import { runningCost } from "./running";
import { scaleToFit } from "./scale";
import { readWater } from "./water";

const kb = fixtureKb();
const design = runningTank();
const copy = library.material;
const cardinal = kb.speciesById.get("cardinal-tetra") ?? species("cardinal-tetra");

describe("fit with the tank", () => {
  test("the worst issue decides", () => {
    expect(levelOf([])).toBe("yes");
    expect(levelOf([{ severity: "note" }])).toBe("yes");
    expect(levelOf([{ severity: "note" }, { severity: "warn" }])).toBe("maybe");
    expect(levelOf([{ severity: "warn" }, { severity: "stop" }])).toBe("no");
  });

  test("a newcomer is tried as a group, a resident as one more", () => {
    expect(suggestedCount(runningTank({ livestock: [] }), cardinal)).toBe(cardinal.minGroup);
    expect(suggestedCount(design, cardinal)).toBe(1);
  });

  test("a giant does not fit, and says that space is the reason", () => {
    const giant = species("giant", { sizeCm: 60, minTankL: 2000, minTankLengthCm: 300 });
    expect(animalFit(design, kb, giant)).toEqual({ level: "no", topic: "space" });
  });
});

describe("plants", () => {
  const tank = runningTank({
    equipment: { ...design.equipment, lightLevel: "low", co2: "none" },
    livestock: [],
  });

  test("a plant that wants strong light and carbon dioxide does not suit a dim tank", () => {
    const hungry = plant("hungry", { light: "high", co2: "required" });
    const ids = plantIssues(tank, kb, hungry, METRIC).map((i) => i.id);
    expect(ids).toContain("plant-light:hungry");
    expect(ids).toContain("plant-co2:hungry");
    expect(plantFit(tank, kb, hungry, METRIC).level).toBe("no");
  });

  test("a plant that is always taller than the water needs another tank", () => {
    const height = (heightCm: [number, number]) =>
      plantIssues(design, kb, plant("tall", { heightCm }), METRIC).find(
        (i) => i.id === "plant-height:tall",
      )?.severity;
    expect(height([10, 20])).toBeUndefined();
    expect(height([10, 200])).toBe("note");
    expect(height([150, 200])).toBe("warn");
  });

  test("an undemanding plant suits it", () => {
    const easy = plant("easy-plant", {
      light: "low",
      co2: "not-needed",
      tempC: [18, 30],
      ph: [5, 8.5],
      gh: [0, 25],
      richSubstrate: false,
      heightCm: [5, 20],
    });
    expect(plantFit(tank, kb, easy, METRIC)).toEqual({ level: "yes", topic: null });
  });
});

describe("the queue", () => {
  const yes: Fit = { level: "yes", topic: null };

  test("works in the order asked for and keeps what it knows", () => {
    const seen: string[] = [];
    const queue = new FitQueue((id) => {
      seen.push(id);
      return yes;
    });
    queue.want(["b", "a"]);
    expect(queue.work(1000)).toBe(true);
    queue.want(["a", "c"]);
    queue.work(1000);
    expect(seen).toEqual(["b", "a", "c"]);
  });

  test("stops when its time is up", () => {
    const queue = new FitQueue(() => yes);
    queue.want(["a", "b"]);
    expect(queue.work(0)).toBe(false);
    expect(queue.results.size).toBe(1);
    expect(queue.work(0)).toBe(true);
  });

  test("tells listeners when results are ready, and rests without them", () => {
    vi.useFakeTimers();
    const queue = new FitQueue(() => yes);
    queue.want(["a", "b"]);
    vi.runAllTimers();
    expect(queue.results.size).toBe(0);
    const heard = vi.fn();
    const stop = queue.subscribe(heard);
    vi.runAllTimers();
    expect(queue.results.size).toBe(2);
    expect(heard).toHaveBeenCalled();
    expect(queue.snapshot()).toBeGreaterThan(0);
    stop();
    vi.useRealTimers();
  });
});

describe("company", () => {
  test("rules out itself, animals from other water and ones nobody should buy", () => {
    const hot = species("hot", { tempC: [28, 32] });
    const cold = species("cold", { tempC: [10, 20] });
    expect(plausible(hot, hot, design)).toBe(false);
    expect(plausible(hot, cold, design)).toBe(false);
    expect(plausible(hot, species("x", { tempC: [27, 32], flags: ["species-only"] }), design)).toBe(
      false,
    );
    expect(plausible(hot, species("y", { tempC: [27, 32] }), design)).toBe(true);
  });

  test("a hunter is not offered a meal", () => {
    const gar = species("gar", { flags: ["predator"], sizeCm: 100 });
    const crab = species("crab", { kind: "crab", sizeCm: 3 });
    expect(plausible(gar, crab, design)).toBe(false);
    expect(plausible(crab, gar, design)).toBe(false);
    expect(plausible(species("calm", { sizeCm: 100 }), crab, design)).toBe(true);
  });

  test("shows different groups before a second of the same", () => {
    const list = [
      species("t1"),
      species("t2"),
      species("c1", { group: "corydoras" }),
      species("g1", { group: "gourami" }),
    ];
    expect(varied(list, 3).map((s) => s.id)).toEqual(["t1", "c1", "g1"]);
    expect(varied(list, 9)).toHaveLength(4);
  });

  test("searches the library, never offers the animal itself, and can be stopped", async () => {
    const found = await findCompany(cardinal, design, kb, new AbortController().signal);
    expect(found?.total).toBeGreaterThan(0);
    expect(found?.picks.map((s) => s.id)).not.toContain("cardinal-tetra");
  });

  test("having no match is not advice to live alone", () => {
    const { companionsNone } = library.animal;
    expect(companionsNone(false, 6)).toContain("6");
    expect(companionsNone(false, 1)).not.toBe(companionsNone(true, 1));
  });
});

describe("materials", () => {
  test("one line says what it does to the water", () => {
    const inert = { ph: "neutral", hardness: "neutral", tannins: "none" } as const;
    expect(hasEffect(inert, "none")).toBe(true);
    const line = effectLine({ ph: "raises", hardness: "raises", tannins: "light" });
    expect(line).toMatch(/^Raises pH and hardness, [a-z]/);
  });

  test("a stone that hardens the water is a problem for soft-water fish", () => {
    const soft = species("soft", { flags: ["blackwater"], gh: [0, 6], ph: [5, 6.8] });
    const own = fixtureKb();
    const tank = runningTank({ livestock: [{ speciesId: "soft", count: 6 }] });
    const withSoft = { ...own, speciesById: new Map([["soft", soft]]) };
    const stone = material("stone", { type: "rock", ph: "raises", hardness: "raises" });
    const [issue] = materialIssues(tank, withSoft, stone);
    expect(issue.severity).toBe("warn");
    expect(issue.speciesIds).toEqual(["soft"]);
  });

  test("the soil cap needs protection from digging, even if its sand is smooth", () => {
    const fish = [
      species("sifter", { flags: ["fine-sand"] }),
      species("digger", { flags: ["digger"] }),
      species("burrower", { flags: ["burrower"] }),
    ];
    const tank = runningTank({ livestock: fish.map((s) => ({ speciesId: s.id, count: 1 })) });
    const speciesById = new Map(fish.map((s) => [s.id, s]));
    const soil = material(DIRT_ID, { safeForBottomDwellers: "caution" });
    expect(materialIssues(tank, { ...kb, speciesById }, soil)).toMatchObject([
      { severity: "warn", speciesIds: ["digger", "burrower"] },
    ]);
  });

  test("a warning names only what the material changes, and the animals that mind it", () => {
    const own = fixtureKb();
    const kept = [
      species("hard", { flags: ["hard-water"], gh: [10, 20], ph: [6.5, 8] }),
      species("alkaline", { gh: [4, 20], ph: [7, 8] }),
      species("easy", { gh: [4, 20], ph: [6, 8] }),
    ];
    const tank = runningTank({ livestock: kept.map((s) => ({ speciesId: s.id, count: 2 })) });
    const withKept = { ...own, speciesById: new Map(kept.map((s) => [s.id, s])) };
    const found = (over: Parameters<typeof material>[1]) =>
      materialIssues(tank, withKept, material("thing", over)).map((i) => [
        i.title,
        i.topic,
        i.speciesIds,
      ]);
    expect(found({ ph: "lowers" })).toEqual([[copy.phValues.lowers, "ph", ["alkaline"]]]);
    expect(found({ hardness: "lowers" })).toEqual([
      [copy.hardnessValues.lowers, "hardness", ["hard"]],
    ]);
    expect(found({ ph: "lowers", hardness: "lowers" })).toEqual([
      [copy.bothValues.lowers, "hardness", ["hard", "alkaline"]],
    ]);
    expect(found({ ph: "raises" })).toEqual([]);
  });

  test("a material rated unsafe is refused whoever lives in the tank", () => {
    const copper = material("copper", { type: "decor-material", safeForBottomDwellers: "no" });
    expect(levelOf(materialIssues(runningTank({ livestock: [] }), kb, copper))).toBe("no");
    expect(levelOf(materialIssues(design, kb, copper))).toBe("no");
  });

  test("one month is singular, and long spans are in years", () => {
    expect(copy.lastsMonths(1)).toMatch(/ 1 month$/);
    expect(copy.lastsMonths(3)).toMatch(/ 3 months$/);
    expect(copy.lastsMonths(36)).toMatch(/ 3 years$/);
  });
});

describe("numbers on the page", () => {
  test("water is compared in the reader's units", () => {
    const needs = { tempC: [24, 28], ph: [6, 7], gh: [2, 8] } as const;
    const water = { ...design.water, tempC: 22, ph: 6.5, gh: 20 };
    const [temp, ph, gh] = readWater(
      { tempC: [...needs.tempC], ph: [...needs.ph], gh: [...needs.gh] },
      water,
      { ...METRIC, temp: "F" },
    );
    expect(temp.inside).toBe(false);
    expect(temp.range).toBe("75 to 82 °F");
    expect(ph.inside).toBe(true);
    expect(gh.yours).toContain("12 dGH");
    for (const { from, to, at } of [temp, ph, gh]) {
      expect(from).toBeLessThan(to);
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThanOrEqual(1);
    }
  });

  test("a device without a plug costs nothing to run, a light only while it is on", () => {
    expect(runningCost(equipment("net", "tool", { watts: null }), design)).toBeNull();
    const at = (lightHours: number) =>
      runningCost(equipment("lamp", "light", { watts: [20, 40] }), {
        ...design,
        equipment: { ...design.equipment, lightHours },
      });
    expect(at(8)?.basis).toBe("light");
    expect((at(8)?.usd[1] ?? 0) / (at(4)?.usd[1] ?? 1)).toBeCloseTo(2);
  });

  test("running costs follow the price the person pays", () => {
    const pump = equipment("pump", "filter", { watts: [10, 10] });
    const paying = (pricePerKwh: number) =>
      runningCost(pump, runningTank({ costs: { owned: [], roomTempC: 18, pricePerKwh } }));
    expect((paying(0.4)?.usd[0] ?? 0) / (paying(0.1)?.usd[0] ?? 1)).toBeCloseTo(4);
  });

  test("a row shrinks to fit but not below its limit", () => {
    const room = { gap: 10, label: 50, min: 5, max: 20 };
    expect(scaleToFit([2, 4], { ...room, width: 1000 })).toBe(20);
    const tight = scaleToFit([10, 20], { ...room, width: 310 });
    expect(tight).toBe(10);
    expect(scaleToFit([10, 20], { ...room, width: 60 })).toBe(5);
  });
});
