import type { Kb } from "../../data/kb";
import { forecast } from "../../domain/chemistry";
import type { ChemistryPoint } from "../../domain/chemistry";
import { newestReadings, TEST_IS_CURRENT_DAYS } from "../../domain/readings";
import type { Toxin } from "../../domain/toxins";
import type { TankDesign } from "../../domain/types";
import type { WaterLook } from "../../sim/api";

type Measure = Toxin | "nitrate";
const MEASURES: readonly Measure[] = ["ammonia", "nitrite", "nitrate"];

/** One value behind the view. A forecast for something nobody has tested must never pass for a reading. */
export interface Reading {
  ppm: number;
  source: "test" | "forecast" | "untested";
}

/** Why the water looks the way it does. The wording lives in src/copy/tank.ts. */
export type ConditionReason =
  | { type: "bloom" }
  | { type: "start" }
  | { type: "green" }
  | { type: "algae" }
  | { type: "some-algae" }
  | { type: "tint" };

export interface Conditions {
  look: WaterLook;
  reasons: ConditionReason[];
  toxins: Record<Toxin, Reading>;
  basis:
    | {
        type: "test";
        days: number;
        /** What the test left out, so the forecast stands in for it. */
        missing: Measure[];
      }
    | { type: "forecast" }
    | { type: "planned" };
}

const DAY_MS = 86_400_000;
/** A tank that has not been started is shown as it will be once it has settled. */
const SETTLED_DAY = 90;
/** Dust from new substrate clears within days. */
const DUST_DAYS = 4;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** 0 below `from`, 1 above `to`, smooth in between. */
const ease = (v: number, from: number, to: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Ammonia plus nitrite, ppm, at which a bacterial bloom starts to show and at which it is thick. */
const BLOOM_PPM = [0.4, 6] as const;
/** The background stays visible even through a thick bloom. */
const BLOOM_HAZE = 0.24;
const DUST_HAZE = 0.18;

function lookOf(point: ChemistryPoint, day: number, isNew: boolean, tannins: number): WaterLook {
  const waste = point.ammonia + point.nitrite;
  const dust = isNew ? DUST_HAZE * clamp01(1 - day / DUST_DAYS) : 0;
  // Suspended algae needs a surplus of light and nutrients well beyond what grows on the glass.
  const greenWater = 0.5 * ease(point.algae, 0.72, 1) * ease(point.nitrate, 25, 60);
  return {
    tannins,
    cloudiness: clamp01(Math.max(dust, BLOOM_HAZE * ease(waste, ...BLOOM_PPM))),
    greenWater,
    algae: clamp01(point.algae * 0.85),
  };
}

function reasonsFor(look: WaterLook, point: ChemistryPoint): ConditionReason[] {
  const waste = point.ammonia + point.nitrite;
  const reasons: ConditionReason[] = [];
  if (look.cloudiness > 0.04)
    reasons.push(waste > BLOOM_PPM[0] ? { type: "bloom" } : { type: "start" });
  if (look.greenWater > 0.03) reasons.push({ type: "green" });
  if (look.algae > 0.35) reasons.push({ type: "algae" });
  else if (look.algae > 0.12) reasons.push({ type: "some-algae" });
  if (look.tannins > 0.2) reasons.push({ type: "tint" });
  return reasons;
}

interface Tested {
  ppm: number;
  /** Whole days before now. */
  days: number;
}

/** The latest result for each value, from the tests that the forecast uses. */
function testedValues(design: TankDesign, now: number): Partial<Record<Measure, Tested>> {
  const taken = design.tests.filter(({ at }) => Date.parse(at) <= now);
  const newest = newestReadings(taken, now - TEST_IS_CURRENT_DAYS * DAY_MS);
  const values: Partial<Record<Measure, Tested>> = {};
  for (const measure of MEASURES) {
    const reading = newest[measure];
    if (reading)
      values[measure] = {
        ppm: reading.value,
        days: Math.floor((now - Date.parse(reading.at)) / DAY_MS),
      };
  }
  return values;
}

/** Turns the plan's tests and forecast into how clear the water and the glass are today. */
export function conditionsOf(design: TankDesign, kb: Kb, now = Date.now()): Conditions | null {
  const started = design.startedAt ? Date.parse(design.startedAt) : Number.NaN;
  // Rounded as the forecast rounds the days of tests, so that a test from today is part of it.
  const age = Number.isFinite(started) ? Math.max(0, Math.round((now - started) / DAY_MS)) : null;
  const running = design.status === "running";
  const planned = !running && age === null;
  // A running tank is forecast from today. A new one is forecast from the day it was filled.
  const day = running ? 0 : Math.min(age ?? SETTLED_DAY, SETTLED_DAY);
  const points = forecast(design, kb, { days: Math.max(1, day) });
  const point = points.findLast((p) => p.day <= day);
  if (!point) return null;
  const look = lookOf(point, day, !running, design.scene.tannins);
  const tested = planned ? {} : testedValues(design, now);
  const ages = Object.values(tested).map(({ days }) => days);
  const reading = (measure: Toxin): Reading => {
    const ppm = point[measure];
    const result = tested[measure];
    if (!result) return { ppm, source: ages.length > 0 ? "untested" : "forecast" };
    // While a filter matures, the forecast carries an older test on to today.
    return { ppm, source: Math.abs(ppm - result.ppm) < 0.005 ? "test" : "forecast" };
  };
  return {
    look,
    reasons: reasonsFor(look, point),
    toxins: { ammonia: reading("ammonia"), nitrite: reading("nitrite") },
    basis: planned
      ? { type: "planned" }
      : ages.length === 0
        ? { type: "forecast" }
        : {
            type: "test",
            days: Math.min(...ages),
            missing: MEASURES.filter((measure) => tested[measure] === undefined),
          },
  };
}

/** How the water looks when the plan is left out of it: clean, with the chosen tint. */
export const bestLook = (tannins: number): WaterLook => ({
  tannins,
  cloudiness: 0,
  greenWater: 0,
  algae: 0,
});
