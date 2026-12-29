import type { Material } from "../data/schema";
import { newestReadings } from "./readings";
import type { TankDesign, WaterSpec, WaterTest, WaterValue } from "./types";

export const WATER_VALUES: readonly WaterValue[] = ["ph", "gh", "kh"];

/** Which values a person measured, in a fixed order. Anything else is left out. */
export const measuredList = (values: Iterable<string>): WaterValue[] => {
  const given = new Set(values);
  return WATER_VALUES.filter((key) => given.has(key));
};

/** `source` for readers that know no better: "measured" only when pH and GH both were, the two that animals depend on. */
export const sourceOf = (measured: readonly WaterValue[]): WaterSpec["source"] =>
  measured.includes("ph") && measured.includes("gh") ? "measured" : "estimated";

/** What a material moves in one direction, or null when it leaves both alone. */
export function movedBy(
  { ph, hardness }: Pick<Material, "ph" | "hardness">,
  way: "raises" | "lowers",
): "both" | "ph" | "hardness" | null {
  if (ph === way) return hardness === way ? "both" : "ph";
  return hardness === way ? "hardness" : null;
}

export interface MeasuredWater {
  /** Values that are named as measured, or that a saved test backs up. */
  known: WaterValue[];
  /** An older design that calls its water measured without saying which values were. */
  unclear: boolean;
}

/** Which of the plan's pH, GH and KH were measured. The rest are estimates. */
export function measuredWater({
  water,
  tests,
}: Pick<TankDesign, "water" | "tests">): MeasuredWater {
  const newest = newestReadings(tests);
  return {
    known: WATER_VALUES.filter(
      (key) => water.measured?.includes(key) || newest[key]?.value === water[key],
    ),
    unclear: !water.measured && water.source === "measured",
  };
}

export function isMeasured(design: Pick<TankDesign, "water" | "tests">, key: WaterValue): boolean {
  const { known, unclear } = measuredWater(design);
  return unclear || known.includes(key);
}

/** What changes when a test is saved. Measured pH and hardness take the place of estimates in the plan. */
export function withTest(
  design: Pick<TankDesign, "water" | "tests">,
  test: WaterTest,
): Partial<TankDesign> {
  const tests = [...design.tests, test].sort((a, b) => a.at.localeCompare(b.at));
  const read = WATER_VALUES.filter((key) => test[key] !== undefined);
  if (!read.length) return { tests };
  const { water } = design;
  const newest = newestReadings(tests);
  const { known, unclear } = measuredWater(design);
  const all = [...known, ...read];
  const beforeTests = { ...water.beforeTests };
  for (const key of read)
    if (!design.tests.some((t) => t[key] !== undefined))
      beforeTests[key] = { value: water[key], measured: isMeasured(design, key) };
  return {
    tests,
    water: {
      ...water,
      beforeTests,
      ph: newest.ph?.value ?? water.ph,
      gh: newest.gh?.value ?? water.gh,
      kh: newest.kh?.value ?? water.kh,
      // Nothing says which values of an older design were measured, so it keeps counting them all.
      ...(unclear
        ? { source: "measured" as const }
        : { source: sourceOf(all), measured: measuredList(all) }),
    },
  };
}

/**
 * What changes when a test is deleted. Values that the plan took over from it go back to the newest test that is
 * left, or else to what the plan held before there was one.
 */
export function withoutTest(
  design: Pick<TankDesign, "water" | "tests">,
  id: string,
): Partial<TankDesign> {
  const { water } = design;
  const gone = design.tests.find((t) => t.id === id);
  const tests = design.tests.filter((t) => t.id !== id);
  // A value that was changed by hand since then stays.
  const taken = WATER_VALUES.filter((key) => gone?.[key] === water[key]);
  if (!taken.length) return { tests };
  const newest = newestReadings(tests);
  const next: WaterSpec = { ...water };
  const measured = new Set<string>(WATER_VALUES.filter((key) => isMeasured(design, key)));
  for (const key of taken) {
    const left = newest[key];
    const before = left ? { value: left.value, measured: true } : water.beforeTests?.[key];
    if (before) next[key] = before.value;
    if (!before?.measured) measured.delete(key);
  }
  return {
    tests,
    water: {
      ...next,
      source: sourceOf([...measured] as WaterValue[]),
      measured: measuredList(measured),
    },
  };
}
