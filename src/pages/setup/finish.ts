import { RECOMMEND_COPY } from "../../copy/recommend";
import { setupCopy } from "../../copy/setup";
import type { Kb } from "../../data";
import { budget, COLD_ROOM_C, DEFAULT_PRICE_PER_KWH, kitFor } from "../../domain/budget";
import type { BudgetResult } from "../../domain/budget";
import { readyDay, staysClear } from "../../domain/chemistry";
import { checkTank } from "../../domain/compatibility";
import { newId } from "../../domain/defaults";
import { checkFlow } from "../../domain/flow";
import { filledWeightKg } from "../../domain/geometry";
import { DEFAULT_ANSWERS, oldTankLine, recommend, withinLitres } from "../../domain/recommend";
import type { Line, Recommendation, SetupAnswers } from "../../domain/recommend";
import { overBudget } from "../../domain/savings";
import type { OverBudget } from "../../domain/savings";
import { schedule, scheduleSummary } from "../../domain/schedule";
import { stocking } from "../../domain/stocking";
import { CAP_ID } from "../../domain/substrate";
import type { EquipmentSpec, Issue, Preferences, TankDesign } from "../../domain/types";
import { fmtMoney, fmtWeight, METRIC } from "../../domain/units";
import {
  countSuitable,
  designFrom,
  dressed,
  equipmentItems,
  filterPatch,
  SUN_HOURS,
} from "./design";
import { answersFrom, assume, furnitureLimit, ownedIn, sizeOf, stepsFor, testedOf } from "./form";
import type { Age, SetupForm } from "./form";

/** Above this a filled tank needs a floor that can be trusted, about 200 litres with its glass and stone. */
export const HEAVY_KG = 240;

const copy = setupCopy.result;

export const weightOf = (design: TankDesign, kb: Kb | null): number =>
  filledWeightKg(design, kb?.materialsById.get(design.substrateId), kb?.materialsById.get(CAP_ID));

/** What to say about the weight of a tank where it is going to stand, or null when there is nothing to say. */
export function weightNote(
  form: SetupForm,
  design: TankDesign,
  kb: Kb | null,
  prefs: Preferences,
): string | null {
  const kg = weightOf(design, kb);
  const limit = furnitureLimit(form);
  if (limit !== null)
    return kg > limit
      ? setupCopy.place.tooHeavy(fmtWeight(kg, prefs), fmtWeight(limit, prefs))
      : null;
  return kg > HEAVY_KG && form.support !== "floor"
    ? setupCopy.place.heavy(fmtWeight(kg, prefs))
    : null;
}

/* ---------------------------------------------------------------- money */

/** Estimates are rough, so they are not shown to the dollar. */
export const roughly = (usd: number, step: number): string =>
  fmtMoney(Math.round(usd / step) * step);
const PRICE_STEP = 5;
export const setupPrice = (cost: BudgetResult): string => roughly(cost.setup.mid, PRICE_STEP);

/** What the answers say is there already is not paid for again. */
function withOwned(design: TankDesign, form: SetupForm): TankDesign {
  const owned = [...new Set([...(design.costs?.owned ?? []), ...ownedIn(form)])];
  const usual = { roomTempC: COLD_ROOM_C, pricePerKwh: DEFAULT_PRICE_PER_KWH };
  const costs = { ...usual, ...design.costs, owned };
  return owned.length ? { ...design, costs } : design;
}

/** A good first size when only the space for a tank is known, litres. */
const FIRST_TANK_L = 125;

/**
 * An ordinary framed tank as described. When only the space is known, one of a good first size, or larger when the
 * animals asked for need it. What people usually pay.
 */
export function typicalDesign(form: SetupForm, design: TankDesign, kb: Kb): TankDesign {
  const { kind, ...space } = sizeOf(form);
  const wanted = form.favourites.map((id) => kb.speciesById.get(id)?.minTankL ?? 0);
  const tank = withinLitres(space, Math.max(FIRST_TANK_L, ...wanted));
  const sized =
    kind === "tank" ? design : designFrom({ ...form, sizeMode: "preset", tank }, kb, true);
  return form.start === "existing"
    ? design
    : withOwned({ ...sized, tank: { ...sized.tank, frame: "black", lid: true } }, form);
}

/** Room for a plan that costs somewhat more than usual, before one is called too expensive that nobody set a limit for. */
const LEEWAY = 1.25;

/** With less than a tank of this size usually costs, the plan would save on things nobody asked it to save on. */
export function setupBudget(
  form: SetupForm,
  design: TankDesign,
  kb: Kb | null,
  prefs: Preferences,
): number {
  if (form.budgetUsd !== null) return form.budgetUsd;
  if (!kb) return DEFAULT_ANSWERS.budgetUsd;
  const { mid } = budget(typicalDesign(form, design, kb), kb, { prefs }).setup;
  return Math.max(DEFAULT_ANSWERS.budgetUsd, Math.ceil((mid * LEEWAY) / 50) * 50);
}

/** The planner weighs the price against everything else, so a little money sometimes finds a cheaper plan than none. */
const TIGHT = [1, 300];
let known: { key: string; kb: Kb; usd: number | null } | null = null;

/**
 * What the cheapest plan for these answers costs, to the nearest $5, or null without any plan. It takes whole plannings,
 * so the last answer is kept.
 */
export function cheapestPlan(form: SetupForm, kb: Kb, prefs: Preferences): number | null {
  const open: SetupForm = { ...form, budgetUsd: null, monthlyUsd: null };
  const key = JSON.stringify(open);
  if (known?.key !== key || known.kb !== kb) {
    const plan = planFor(open, kb, prefs);
    const plans = TIGHT.flatMap((budgetUsd) => plan({ ...answersFrom(open), budgetUsd }));
    const least = Math.min(...plans.map(({ budget: { setup } }) => setup.mid));
    const usd = plans.length ? Math.round(least / PRICE_STEP) * PRICE_STEP : null;
    known = { key, kb, usd };
  }
  return known.usd;
}

/** A limit that nobody has set is at least what the tank costs, so that no page calls it over budget. */
function withOpenLimits(
  design: TankDesign,
  form: SetupForm,
  kb: Kb,
  prefs: Preferences,
): TankDesign {
  const { setup, running } = budget(design, kb, { prefs });
  const { goals } = design;
  const budgetUsd = Math.max(goals.budgetUsd, Math.ceil(setup.mid / 50) * 50);
  const monthlyUsd = Math.max(goals.monthlyUsd, Math.ceil(running.mid / 5) * 5);
  return {
    ...design,
    goals: {
      ...goals,
      ...(form.budgetUsd === null ? { budgetUsd } : {}),
      ...(form.monthlyUsd === null ? { monthlyUsd } : {}),
    },
  };
}

/* ---------------------------------------------------------------- suggestions */

const serious = (issues: readonly Issue[]): number =>
  issues.reduce((n, i) => n + (i.severity === "stop" ? 10 : i.severity === "warn" ? 1 : 0), 0);

const withEquipment = (design: TankDesign, patch: Partial<EquipmentSpec>): TankDesign => {
  const next = { ...design, equipment: { ...design.equipment, ...patch } };
  const items = design.scene.items.filter((i) => i.kind !== "equipment");
  return { ...next, scene: { ...next.scene, items: [...items, ...equipmentItems(next)] } };
};

/** Whether the filter is ready for animals in good time and copes with them afterwards. */
const startsWell = (design: TankDesign, kb: Kb): boolean =>
  readyDay(design, kb) !== null && staysClear(design, kb);

/** Lines of the planner about a figure that a change here can move. They are written again. */
const FIGURES = new Set(["price", "overBudget", "margin", "oldTank", "overTime"]);
const keepsTrue = ({ id }: Line): boolean => !FIGURES.has(id);

/**
 * Adds the answers the planner does not know about: filter, current, daylight, furniture and the look of
 * the room. A filter or current that would harm the chosen animals or spoil the forecast is refused, and the
 * reason is given.
 * Money and time are only held against a limit the user has set, not against the default.
 */
export function personalise(
  suggestion: Recommendation,
  form: SetupForm,
  kb: Kb,
  prefs: Preferences,
): Recommendation {
  let design = withOwned(suggestion.design, form);
  const said: Line[] = [];
  const flowSuits = (d: TankDesign): boolean => checkFlow(d, kb).fit === "good";
  /** What a change would spoil, or null. The forecast is the slow part, so it comes last. */
  const spoils = (next: TankDesign): "animals" | "start" | null => {
    const [before, after] = [design, next].map((d) => checkTank(d, kb, prefs));
    const newFlow = after.some((i) => i.topic === "flow" && !before.some(({ id }) => id === i.id));
    if (serious(after) > serious(before) || newFlow) return "animals";
    if (flowSuits(design) && !flowSuits(next)) return "animals";
    return startsWell(design, kb) && !startsWell(next, kb) ? "start" : null;
  };

  const type = filterPatch(form.filter, "any");
  if (type.filterType && type.filterType !== design.equipment.filterType) {
    const next = withEquipment(design, type);
    const problem = spoils(next);
    if (problem) {
      const kept = setupCopy.filter.options[design.equipment.filterType].toLowerCase();
      const text = problem === "start" ? copy.filterSlow(kept) : copy.filterKept(kept);
      said.push({ id: "filterKept", text });
    } else design = next;
  }
  /** The closest current that these animals take. */
  const withFlow = (turnover: number): TankDesign => {
    const { low, high } = checkFlow(design, kb);
    return withEquipment(design, { turnover: Math.min(high, Math.max(low, turnover)) });
  };
  // The planner sets the flow for the smallest groups and before its savings.
  if (!flowSuits(design)) design = withFlow(design.equipment.turnover);
  const { turnover } = filterPatch(null, form.flow);
  if (turnover) {
    const next = [withEquipment(design, { turnover }), withFlow(turnover)].find((d) => !spoils(d));
    if (next) design = next;
    if (next?.equipment.turnover !== turnover) said.push({ id: "flowKept", text: copy.flowKept });
  }
  if (form.daylight === "direct") {
    const lightHours = Math.max(4, design.equipment.lightHours - SUN_HOURS);
    const next = { ...design, equipment: { ...design.equipment, lightHours } };
    // Some plans need the full day for plants that take up waste. Then the sun has to be kept out.
    const dark = spoils(next) !== null;
    if (!dark) design = next;
    said.push({ id: "sun", text: dark ? setupCopy.report.sunFix : copy.sun });
  }
  const box = form.kit ? kitFor(design, kb, ownedIn(form), form.kit) : null;
  if (box) design = withEquipment({ ...design, ...box.patch }, {});
  if (!startsWell(design, kb)) said.push({ id: "slowStart", text: copy.slowStart });
  if (form.bed !== "walstad" && form.light === "high" && design.equipment.co2 !== "injected")
    said.push({ id: "noGas", text: copy.noGas });
  const heavy = weightNote(form, design, kb, prefs);
  if (heavy) said.push({ id: "heavy", text: heavy });
  design = withOpenLimits({ ...design, scene: dressed(design.scene, form) }, form, kb, prefs);

  const cost = budget(design, kb, { prefs });
  const { percent } = stocking(design, kb, prefs);
  const time = scheduleSummary(design, schedule(design, kb, { prefs }));
  const { reasons: why, cautions: watch } = RECOMMEND_COPY;
  const reasons = suggestion.reasons.filter(keepsTrue);
  const issues = checkTank(design, kb, prefs);
  const settled = suggestion.issues.filter(({ id }) => !issues.some((i) => i.id === id));
  const cautions = suggestion.cautions
    .filter(keepsTrue)
    .filter(({ id }) => !settled.some((i) => i.id === id));
  if (form.budgetUsd !== null) {
    const amounts = [setupPrice(cost), fmtMoney(cost.setup.limit)] as const;
    if (cost.setup.over < 1) reasons.push({ id: "price", text: why.price(...amounts) });
    else cautions.push({ id: "overBudget", text: watch.overBudget(...amounts) });
  }
  if (form.monthlyUsd !== null && cost.running.over >= 1) {
    const amounts = [roughly(cost.running.mid, 1), fmtMoney(cost.running.limit)] as const;
    cautions.push({ id: "overMonthly", text: watch.overMonthly(...amounts) });
  }
  const late = oldTankLine(design, kb);
  if (late) cautions.push(late);
  const kit = cost.oneOff.find(({ id }) => id === "kit")?.detail;
  if (kit) reasons.push({ id: "kit", text: copy.kit(kit) });
  if (percent <= 75) reasons.push({ id: "margin", text: why.margin(Math.round(percent)) });
  if (!time.fits && form.minutes !== null)
    cautions.push({
      id: "overTime",
      text: watch.overTime(time.minutesPerWeek, time.goalMinutes),
    });

  return {
    ...suggestion,
    design,
    reasons,
    cautions: [...cautions, ...said],
    issues,
    stockedPercent: percent,
    budget: cost,
    minutesPerWeek: time.minutesPerWeek,
  };
}

const planFor =
  (form: SetupForm, kb: Kb, prefs: Preferences) =>
  (answers: SetupAnswers): Recommendation[] => {
    const plans = recommend(answers, kb, { prefs }).map((r) => personalise(r, form, kb, prefs));
    // Whoever chose a starter kit gets the plans that it is good enough for.
    const inKit = form.kit ? plans.filter(({ design }) => design.costs?.kit) : [];
    return inKit.length ? inKit : plans;
  };

/** Up to three complete tanks for a plan. */
export function suggestionsFor(form: SetupForm, kb: Kb, prefs: Preferences): Recommendation[] {
  const described = designFrom(assume(form, stepsFor(form.start)), kb);
  const budgetUsd = setupBudget(form, described, kb, prefs);
  return planFor(form, kb, prefs)({ ...answersFrom(form), budgetUsd });
}

/** What the cheapest plan costs and what would save money, when none stays within the limit that the user has set. */
export const savingsFor = (
  plans: readonly Recommendation[],
  form: SetupForm,
  kb: Kb,
  prefs: Preferences,
): OverBudget | null =>
  form.budgetUsd === null
    ? null
    : overBudget(
        plans,
        answersFrom(form),
        kb,
        prefs,
        // What it takes to be there already is not paid for in the finished plan either.
        (answers) => planFor({ ...form, owned: answers.owned ?? [] }, kb, prefs)(answers),
        true,
      );

type Blocker = "size" | "place" | "water" | "temperature";
/** Each answer that rules out many animals, loosened. */
const LOOSER: Record<Blocker, Partial<SetupForm>> = {
  size: {
    sizeMode: "preset",
    tank: { lengthCm: 120, widthCm: 50, heightCm: 50 },
  },
  place: { support: null },
  water: { tap: null },
  temperature: { temperature: "any" },
};

/** Which answers to loosen when nothing fits, the one that opens up most first. */
export function blockers(form: SetupForm, kb: Kb): Blocker[] {
  const left = (key: Blocker): number => {
    const next = { ...form, ...LOOSER[key] };
    return countSuitable(next, designFrom(next, kb), kb);
  };
  const now = countSuitable(form, designFrom(form, kb), kb);
  return (
    (["size", "place", "water", "temperature"] as const)
      .map((key) => ({ key, left: left(key) }))
      // The furniture only stands in the way where it makes the tank smaller than the space.
      .filter((blocker) => blocker.key !== "place" || blocker.left > now)
      .toSorted((a, b) => b.left - a.left)
      .map(({ key }) => key)
  );
}

/* ---------------------------------------------------------------- a tank that exists */

const AGE_DAYS: Record<Exclude<Age, "unsure">, number> = {
  weeks: 21,
  months: 100,
  year: 400,
  years: 1000,
};
const DAY_MS = 86_400_000;

/** The user's own tank as a saved design, with age, tests and stage filled in. */
export function existingDesign(form: SetupForm, kb: Kb, now = new Date()): TankDesign {
  const steps = stepsFor(form.start);
  const design = designFrom(assume(form, steps), kb, true);
  const tested = Object.values(form.readings).some((v) => v !== undefined);
  // What the plan goes back to when the test is deleted: the water without any readings.
  const guess = designFrom(assume({ ...form, readings: {} }, steps), kb, true).water;
  const beforeTests = Object.fromEntries(
    testedOf(form.readings).map((key) => [key, { value: guess[key], measured: false }]),
  );
  const days = form.age === null || form.age === "unsure" ? null : AGE_DAYS[form.age];
  const saved: TankDesign = {
    ...design,
    id: newId(),
    updatedAt: now.toISOString(),
    water: { ...design.water, beforeTests },
    // All of it stands there already, so the budget is only for what is added.
    costs: {
      owned: budget(design, kb).oneOff.map((line) => line.id),
      roomTempC: COLD_ROOM_C,
      pricePerKwh: DEFAULT_PRICE_PER_KWH,
    },
    status: form.age === "weeks" ? "cycling" : "running",
    startedAt: days === null ? null : new Date(now.getTime() - days * DAY_MS).toISOString(),
    // They are in the water already. The date tells the plan so while the filter is still starting up.
    livestock: design.livestock.map((l) => ({ ...l, addedAt: now.toISOString() })),
    tests: tested
      ? [{ id: newId(), at: now.toISOString(), tempC: form.tempC ?? undefined, ...form.readings }]
      : [],
  };
  return withOpenLimits(saved, form, kb, METRIC);
}
