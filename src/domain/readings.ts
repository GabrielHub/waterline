import type { KbFacts } from "../data/kb";
import { KH_SPENT, nitrateTarget, parameterWindow, RANGE_MARGIN } from "./limits";
import type { RangeKey } from "./limits";
import { TOXINS, toxinResponse } from "./toxins";
import type { Toxin, ToxinResponse } from "./toxins";
import type { TankDesign, WaterSpec, WaterTest } from "./types";

/** The values of one water test, or of several put together. */
export type TestValues = Omit<WaterTest, "id" | "at" | "note">;
export type Measure = keyof TestValues;
export const MEASURES = ["tempC", "ammonia", "nitrite", "nitrate", "ph", "kh", "gh"] as const;

const DAY_MS = 86_400_000;
/** Older results say little about the water today. */
export const TEST_IS_CURRENT_DAYS = 14;

/** A test without a proper date counts as the oldest. */
const timeOf = ({ at }: Pick<WaterTest, "at">): number => {
  const time = Date.parse(at);
  return Number.isFinite(time) ? time : -Infinity;
};
const oldestFirst = (tests: readonly WaterTest[]): WaterTest[] =>
  tests.toSorted((a, b) => Math.sign(timeOf(a) - timeOf(b)) || 0);

export interface NewestReading {
  value: number;
  at: string;
}

/**
 * The newest value of each measure, from tests no older than `since`. Kits rarely cover everything at once, so a test
 * of one value must not hide what an earlier one found.
 */
export function newestReadings(
  tests: readonly WaterTest[],
  since = -Infinity,
): Partial<Record<Measure, NewestReading>> {
  const newest: Partial<Record<Measure, NewestReading>> = {};
  for (const test of oldestFirst(tests)) {
    if (timeOf(test) < since) continue;
    for (const measure of MEASURES) {
      const value = test[measure];
      if (value !== undefined) newest[measure] = { value, at: test.at };
    }
  }
  return newest;
}

/**
 * The newest reading of each value that can still say something about today. A value that nobody tested stays out,
 * because a missing reading is not a zero. Ammonia or nitrite that calls for a water change counts for as long as no
 * newer test clears it. Null when no reading is left.
 */
export function recentReadings(
  design: Pick<TankDesign, "tests" | "water">,
  now = new Date(),
): TestValues | null {
  const since = now.getTime() - TEST_IS_CURRENT_DAYS * DAY_MS;
  const { shows } = toxinState(design).response ?? { shows: [] };
  const values: TestValues = {};
  for (const [name, reading] of Object.entries(newestReadings(design.tests)) as [
    Measure,
    NewestReading,
  ][])
    if (timeOf(reading) >= since || shows.some((toxin) => toxin === name))
      values[name] = reading.value;
  return Object.keys(values).length ? values : null;
}

/** The water to compare needs with: the temperature is the one last measured, and only without one the heater's. */
export const waterAsRead = (design: TankDesign, now?: Date): WaterSpec => ({
  ...design.water,
  tempC: recentReadings(design, now)?.tempC ?? design.water.tempC,
});

export interface ToxinState {
  /** The newest of each. Absent when it was never tested. */
  ammonia?: number;
  nitrite?: number;
  /** Tested around the same time, or else the plan's. They decide how toxic the ammonia is. */
  ph: number;
  tempC: number;
  measuredPh: boolean;
  /** What the two call for together with animals in the tank, since one water change deals with both. */
  response: ToxinResponse | null;
}

/** Ammonia and nitrite as last tested, each from its own newest test. */
export function toxinState({ tests, water }: Pick<TankDesign, "tests" | "water">): ToxinState {
  const { ammonia, nitrite } = newestReadings(tests);
  const last = Math.max(...[ammonia, nitrite].map((r) => (r ? timeOf(r) : -Infinity)));
  // A pH from long before says less than the plan, which takes over every new reading.
  const near = newestReadings(tests, last - TEST_IS_CURRENT_DAYS * DAY_MS);
  const state = {
    ...(ammonia ? { ammonia: ammonia.value } : {}),
    ...(nitrite ? { nitrite: nitrite.value } : {}),
    ph: near.ph?.value ?? water.ph,
    tempC: near.tempC?.value ?? water.tempC,
  };
  return { ...state, measuredPh: near.ph !== undefined, response: toxinResponse(state) };
}

/**
 * How serious ammonia or nitrite in the last test is, on every page: any of it harms animals that are in the water, and
 * while a tank starts up it is what the filter needs.
 */
export const toxinSeverity = (
  design: Pick<TankDesign, "status" | "livestock" | "tasksDone">,
): "stop" | "warn" => (animalsInside(design) === "yes" ? "stop" : "warn");

/** Which of the two have no reading. A missing reading is not a zero. */
export const untested = (values: TestValues | null): Toxin[] =>
  TOXINS.filter((toxin) => values?.[toxin] === undefined);

const RANGED: readonly RangeKey[] = ["tempC", "ph", "gh"];

export interface PoorReading {
  measure: Exclude<Measure, Toxin>;
  value: number;
  /** How far outside the shared range, for temperature, pH and general hardness. */
  off: number;
}

/** Recent readings other than ammonia and nitrite that have to be put right before any animal joins. */
export function poorReadings(design: TankDesign, kb: KbFacts, now = new Date()): PoorReading[] {
  const recent = recentReadings(design, now);
  if (!recent) return [];
  const window = parameterWindow(design, kb);
  const poor: PoorReading[] = [];
  for (const measure of RANGED) {
    const value = recent[measure];
    const range = window[measure];
    if (value === undefined || !range) continue;
    // Where no value suits everyone, only one beyond both edges can be put right without harm to somebody.
    const [low, high] = [range.low, range.high].toSorted((a, b) => a - b);
    const off = Math.max(low - value, value - high);
    if (off > RANGE_MARGIN[measure]) poor.push({ measure, value, off });
  }
  const { nitrate, kh } = recent;
  if (nitrate !== undefined && nitrate > nitrateTarget(design, kb))
    poor.push({ measure: "nitrate", value: nitrate, off: 0 });
  if (kh !== undefined && kh < KH_SPENT) poor.push({ measure: "kh", value: kh, off: 0 });
  return poor;
}

/** The first of them, or null. */
export const poorReading = (design: TankDesign, kb: KbFacts, now?: Date): PoorReading | null =>
  poorReadings(design, kb, now)[0] ?? null;

/** Whether the tank can take new animals, judged from its stage and its recent tests. */
export type Readiness =
  | { state: "planned" | "cycling" | "ready" }
  /** The higher of the readings that call for a water change. */
  | { state: "toxic"; toxin: Toxin; ppm: number }
  /** Another reading that needs attention first. */
  | { state: "reading"; measure: Exclude<Measure, Toxin> }
  /** The tank is running, but no recent test says that these are at zero. */
  | { state: "untested"; missing: Toxin[] };

export function readiness(design: TankDesign, kb: KbFacts, now = new Date()): Readiness {
  if (design.status === "planning") return { state: "planned" };
  const { response, ...values } = toxinState(design);
  if (response) {
    const [toxin] = response.shows.toSorted((a, b) => (values[b] ?? 0) - (values[a] ?? 0));
    return { state: "toxic", toxin, ppm: values[toxin] ?? 0 };
  }
  if (design.status === "cycling") return { state: "cycling" };
  const poor = poorReading(design, kb, now);
  if (poor) return { state: "reading", measure: poor.measure };
  const missing = untested(recentReadings(design, now));
  return missing.length ? { state: "untested", missing } : { state: "ready" };
}

/** Why no animal at all should go in now, whatever the species, or null. */
export function notReady(design: TankDesign, kb: KbFacts): "unsafe" | "cycling" | "reading" | null {
  const { state } = readiness(design, kb);
  if (state === "toxic") return "unsafe";
  return state === "cycling" || state === "reading" ? state : null;
}

/** Job ids of the groups that the schedule adds, "setup-animals-1" and so on. */
export const ADD_ANIMALS_JOB = "setup-animals-";

/**
 * Whether animals are in the water. A tank that is starting up can hold some long before its filter is ready, and its
 * plan also lists those still to come, so only a finished job or a date settles it.
 */
export function animalsInside(
  design: Pick<TankDesign, "status" | "livestock" | "tasksDone">,
): "yes" | "no" | "unsure" {
  if (design.status === "running") return "yes";
  const listed = design.livestock.filter((l) => l.count > 0);
  if (design.status === "planning" || !listed.length) return "no";
  return Object.keys(design.tasksDone).some((id) => id.startsWith(ADD_ANIMALS_JOB)) ||
    listed.some((l) => l.addedAt)
    ? "yes"
    : "unsure";
}
