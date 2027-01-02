import { describe, expect, test } from "vite-plus/test";
import { setupCopy } from "../../copy/setup";
import { loadKb } from "../../data";
import { budget } from "../../domain/budget";
import { readyDay, staysClear } from "../../domain/chemistry";
import { checkTank } from "../../domain/compatibility";
import { checkFlow } from "../../domain/flow";
import { fixtureKb } from "../../domain/planning.fixtures";
import { fmtWeight, METRIC } from "../../domain/units";
import { withoutTest } from "../../domain/water";
import {
  blockers,
  cheapestPlan,
  existingDesign,
  personalise,
  savingsFor,
  setupBudget,
  setupPrice,
  suggestionsFor,
  weightNote,
  weightOf,
} from "./finish";
import { designFrom } from "./design";
import { answersFrom, EMPTY_FORM, FURNITURE_KG } from "./form";
import type { SetupForm } from "./form";
import { animalsInside } from "../../domain/readings";
import { oldTankLine, recommend } from "../../domain/recommend";
import type { Line } from "../../domain/recommend";

const kb = fixtureKb();
const TANK = { lengthCm: 90, widthCm: 45, heightCm: 45 };
const plan = (over: Partial<SetupForm> = {}): SetupForm => ({
  ...EMPTY_FORM,
  start: "new",
  budgetUsd: 1500,
  ...over,
});
const raw = (form: SetupForm) => recommend(answersFrom(form), kb, { prefs: METRIC });
const textsOf = (lines: readonly Line[]): string[] => lines.map((line) => line.text);
const price = (lines: readonly Line[]): string[] => textsOf(lines).filter((l) => /\$/.test(l));
const other = (lines: readonly Line[]): string[] =>
  textsOf(lines)
    .filter((l) => !/\$/.test(l))
    .toSorted();

describe("personal touches on a suggestion", () => {
  test("leaves a suggestion alone when nothing else was answered", () => {
    const form = plan();
    const [before] = raw(form);
    const after = personalise(before, form, kb, METRIC);
    expect(after.design.equipment).toEqual(before.design.equipment);
    expect(after.budget).toEqual(before.budget);
    expect(other(after.reasons)).toEqual(other(before.reasons));
    expect(other(after.cautions)).toEqual(other(before.cautions));
    expect(price(after.reasons)).toHaveLength(price(before.reasons).length);
  });

  test("uses the filter that was asked for, or says why not", () => {
    for (const filter of ["sponge", "hob", "canister"] as const) {
      const form = plan({ filter });
      for (const before of raw(form)) {
        const after = personalise(before, form, kb, METRIC);
        const changed = after.design.equipment.filterType === filter;
        const kept = setupCopy.filter.options[after.design.equipment.filterType].toLowerCase();
        const explained = textsOf(after.cautions).includes(setupCopy.result.filterKept(kept));
        expect(changed || explained).toBe(true);
        // One set of equipment, and never more serious findings than before.
        const ids = after.design.scene.items.map((i) => i.id);
        expect(new Set(ids).size).toBe(ids.length);
        const bad = (d: typeof after.design): number =>
          checkTank(d, kb).filter((i) => i.severity !== "note").length;
        expect(bad(after.design)).toBeLessThanOrEqual(bad(before.design));
      }
    }
  });

  test("states the price once, for the tank as changed", () => {
    const form = plan({ filter: "canister", budgetUsd: 400 });
    for (const before of raw(form)) {
      const after = personalise(before, form, kb, METRIC);
      const lines = price([...after.reasons, ...after.cautions]);
      expect(lines.filter((l) => l.includes("$400"))).toHaveLength(1);
      expect(lines.join(" ")).toContain(setupPrice(after.budget));
    }
  });

  test("holds no price against someone who named none, here or on the plan page", () => {
    for (const tank of [null, TANK, { lengthCm: 120, widthCm: 45, heightCm: 60 }]) {
      const found = suggestionsFor(plan({ budgetUsd: null, tank }), kb, METRIC);
      expect(found.length).toBeGreaterThan(0);
      for (const { reasons, cautions, design } of found) {
        expect(price([...reasons, ...cautions])).toEqual([]);
        const { setup, running } = budget(design, kb);
        expect([setup.over, running.over]).toEqual([0, 0]);
      }
    }
  });

  test("names a monthly limit that the plan exceeds", () => {
    const ids = (monthlyUsd: number) =>
      suggestionsFor(plan({ monthlyUsd }), kb, METRIC).map(({ cautions }) =>
        cautions.some(({ id }) => id === "overMonthly"),
      );
    expect(new Set(ids(5))).toEqual(new Set([true]));
    expect(new Set(ids(500))).toEqual(new Set([false]));
  });

  test("keeps the filter, the flow and the forecast in order whatever was asked for", () => {
    const answers: Partial<SetupForm>[] = [
      { flow: "strong" },
      { flow: "gentle", filter: "sponge" },
      { filter: "internal", temperature: "unheated" },
      { filter: "sponge", temperature: "unheated", daylight: "direct" },
      { filter: "canister", temperature: "unheated", tap: "soft", invertebrates: ["shrimp"] },
      { light: "high", plants: "heavy" },
    ];
    for (const answer of answers)
      for (const tank of [TANK, { lengthCm: 120, widthCm: 45, heightCm: 60 }])
        for (const { design, cautions } of suggestionsFor(plan({ ...answer, tank }), kb, METRIC)) {
          const said = new Set(cautions.map(({ id }) => id));
          expect(checkFlow(design, kb).fit).toBe("good");
          expect(readyDay(design, kb) !== null || said.has("slowStart")).toBe(true);
          expect(staysClear(design, kb)).toBe(true);
          // The day that animals can go in is the one that the plan page works out from the saved tank.
          expect(cautions.find(({ id }) => id === "oldTank") ?? null).toEqual(
            oldTankLine(design, kb),
          );
          const { co2, lightLevel, filterType } = design.equipment;
          expect(lightLevel === "high" && co2 !== "injected").toBe(false);
          expect(!answer.filter || filterType === answer.filter || said.has("filterKept")).toBe(
            true,
          );
        }
  });

  test("shortens the lamp in direct sun and dresses the room", () => {
    const form = plan({ daylight: "direct", roomLook: "walnut" });
    const [before] = raw(form);
    const { design, cautions } = personalise(before, form, kb, METRIC);
    expect(design.equipment.lightHours).toBeLessThan(before.design.equipment.lightHours);
    expect(textsOf(cautions)).toContain(setupCopy.result.sun);
    expect(design.scene.stand.material).toBe("walnut");
    expect(design.scene.time).toBe("day");
  });

  test("calls the water measured only when both pH and hardness were", () => {
    const source = (measured: SetupForm["measured"]) => {
      const form = plan({ tap: "measured", measured });
      return personalise(raw(form)[0], form, kb, METRIC).design.water.source;
    };
    expect(source({ ph: 7 })).toBe("estimated");
    expect(source({ ph: 7, gh: 8 })).toBe("measured");
  });

  test("names the values that were measured, and leaves the typical ones out", () => {
    const form = plan({ tap: "measured", measured: { ph: 7 } });
    for (const design of [personalise(raw(form)[0], form, kb, METRIC).design, designFrom(form, kb)])
      expect(design.water.measured).toEqual(["ph"]);
  });
});

test("plans with the money given, or with what a tank of this size costs", () => {
  const spend = (over: Partial<SetupForm>): number => {
    const form = plan({ budgetUsd: null, ...over });
    return setupBudget(form, designFrom(form, kb), kb, METRIC);
  };
  expect(spend({ tank: TANK, budgetUsd: 250 })).toBe(250);
  expect(spend({ tank: { lengthCm: 150, widthCm: 60, heightCm: 60 } })).toBeGreaterThan(
    spend({ tank: { lengthCm: 30, widthCm: 30, heightCm: 30 } }),
  );
});

test("names the cheapest plan whatever the budget, and what is there already lowers it", () => {
  const cheapest = (over: Partial<SetupForm> = {}): number =>
    cheapestPlan(plan({ tank: TANK, ...over }), kb, METRIC) ?? 0;
  const least = cheapest();
  expect(least).toBeGreaterThan(0);
  expect(cheapest({ budgetUsd: 100, monthlyUsd: 1 })).toBe(least);
  for (const { budget: found } of suggestionsFor(plan({ tank: TANK, budgetUsd: 1 }), kb, METRIC))
    expect(found.setup.mid).toBeGreaterThan(least - 5);
  expect(cheapest({ owned: ["stand"] })).toBeLessThan(least);
  expect(cheapest({ owned: ["tank", "stand"] })).toBeLessThan(cheapest({ owned: ["stand"] }));
});

test("suggestions for a shelf stay within what it can carry", () => {
  const form = plan({
    sizeMode: "space",
    space: { lengthCm: 120, widthCm: 50, heightCm: 60 },
    support: "furniture",
    furnitureKg: 100,
  });
  const found = suggestionsFor(form, kb, METRIC);
  expect(found.length).toBeGreaterThan(0);
  for (const { design } of found) expect(weightNote(form, design, kb, METRIC)).toBeNull();
});

test("a large space on a shelf gets the tanks that the shelf can carry", () => {
  for (const [lengthCm, widthCm, heightCm] of [
    [120, 50, 60],
    [150, 50, 60],
    [100, 60, 50],
  ]) {
    const space = { lengthCm, widthCm, heightCm };
    const form = plan({ sizeMode: "space", space, support: "furniture" });
    const [first] = suggestionsFor(form, kb, METRIC);
    expect(first.design.tank).toMatchObject({ lengthCm: 45, widthCm: 27, heightCm: 30 });
    expect(weightNote(form, first.design, kb, METRIC)).toBeNull();
  }
});

test("names the furniture when it is what leaves no room", () => {
  const form = plan({
    sizeMode: "space",
    space: { lengthCm: 120, widthCm: 50, heightCm: 60 },
    support: "furniture",
    furnitureKg: 10,
  });
  expect(blockers(form, kb)).toContain("place");
  expect(blockers({ ...form, support: "floor" }, kb)).not.toContain("place");
});

test("warns about a heavy tank unless it stands on a solid floor", () => {
  const big = { lengthCm: 150, widthCm: 60, heightCm: 60 };
  const weight = fmtWeight(weightOf(designFrom(plan({ tank: big }), kb), kb), METRIC);
  const note = (support: SetupForm["support"]) => {
    const form = plan({ tank: big, support });
    return weightNote(form, designFrom(form, kb), kb, METRIC);
  };
  expect(note("upstairs")).toBe(setupCopy.place.heavy(weight));
  expect(note("furniture")).toBe(setupCopy.place.tooHeavy(weight, fmtWeight(FURNITURE_KG, METRIC)));
  expect(note("floor")).toBeNull();
});

test("an existing tank gets its age and its test", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const form: SetupForm = { ...EMPTY_FORM, start: "existing", tank: TANK };
  const old = existingDesign({ ...form, age: "year", readings: { nitrate: 30 } }, kb, now);
  expect(old.status).toBe("running");
  expect(new Date(old.startedAt ?? 0).getFullYear()).toBe(2025);
  expect(old.tests).toHaveLength(1);
  expect(old.tests[0]).toMatchObject({ nitrate: 30 });

  const young = existingDesign({ ...form, age: "weeks" }, kb, now);
  expect(young.status).toBe("cycling");
  expect(young.tests).toEqual([]);
  const stocked = {
    ...form,
    age: "weeks" as const,
    stock: [{ speciesId: kb.species[0].id, count: 2 }],
  };
  expect(animalsInside(existingDesign(stocked, kb, now))).toBe("yes");
  expect(existingDesign(form, kb, now).startedAt).toBeNull();
});

test("a tank that stands there already costs nothing to set up", () => {
  const form: SetupForm = {
    ...EMPTY_FORM,
    start: "existing",
    tank: TANK,
    stock: [{ speciesId: kb.species[0].id, count: 2 }],
  };
  const costs = budget(existingDesign(form, kb), kb);
  expect(costs.setup).toMatchObject({ low: 0, high: 0 });
  expect(costs.running.over).toBe(0);
});

test("goes back to the estimates when the test from the set-up is deleted", () => {
  const form: SetupForm = { ...EMPTY_FORM, start: "existing", tank: TANK };
  const { ph, gh, kh } = existingDesign(form, kb).water;
  const tested = existingDesign({ ...form, readings: { ph: 9.4, gh: 28 } }, kb);
  expect(tested.water).toMatchObject({ ph: 9.4, gh: 28, kh });
  const { water } = withoutTest(tested, tested.tests[0].id);
  expect(water).toMatchObject({ ph, gh, kh, measured: [], source: "estimated" });
});

test("a budget that nobody gave pays for an ordinary framed tank, not a rimless one", () => {
  const form = plan({ budgetUsd: null, tank: { lengthCm: 60, widthCm: 30, heightCm: 36 } });
  const found = suggestionsFor(form, kb, METRIC);
  expect(found.length).toBeGreaterThan(0);
  for (const { design, cautions } of found) {
    expect(design.tank.frame).toBe("black");
    expect(cautions.map((line) => line.id)).not.toContain("overBudget");
  }
});

describe("a starter kit", () => {
  // Ten gallons for $300, with the real library.
  const tank = { lengthCm: 50.8, widthCm: 25.4, heightCm: 30.5 };
  const form = plan({ sizeMode: "preset", tank, experience: "new", budgetUsd: 300 });

  test("costs what was promised once it is taken, and stays in the plan", async () => {
    const library = await loadKb();
    const way = savingsFor(suggestionsFor(form, library, METRIC), form, library, METRIC)?.ways.find(
      ({ id }) => id === "kit",
    );
    if (!way?.kit || !way.answers.size) throw new Error("No kit offered");
    const { lengthCm, widthCm, heightCm } = way.answers.size;
    const taken = {
      ...form,
      tank: { lengthCm, widthCm, heightCm },
      light: "low",
      kit: way.kit,
    } as const;
    const plans = suggestionsFor(taken, library, METRIC);
    expect(plans.length).toBeGreaterThan(0);
    for (const { design, reasons } of plans) {
      expect(design.costs?.kit).toBe(way.kit);
      expect(reasons.map((r) => r.id)).toContain("kit");
    }
    expect(savingsFor(plans, taken, library, METRIC)?.cheapest).toBe(way.total);
  });
});
