import { library } from "../../../copy/library";
import type { Kb, Plant, Species } from "../../../data";
import { judgeAdditions } from "../../../domain/additions";
import type { Verdict } from "../../../domain/additions";
import { checkTank } from "../../../domain/compatibility";
import { growsUnderWater } from "../../../domain/planting";
import { waterAsRead } from "../../../domain/readings";
import { tankFit } from "../../../domain/stocking";
import type { Issue, LightLevel, Preferences, TankDesign } from "../../../domain/types";
import { fmt, fmtLength, fmtRange } from "../../../domain/units";

export type FitLevel = Verdict;

export interface Fit {
  level: FitLevel;
  /** What stands in the way, worst first. Null when nothing does. */
  topic: Issue["topic"] | null;
}

export function levelOf(issues: readonly Pick<Issue, "severity">[]): FitLevel {
  if (issues.some((i) => i.severity === "stop")) return "no";
  return issues.some((i) => i.severity === "warn") ? "maybe" : "yes";
}

export const keptCount = (design: TankDesign, speciesId: string): number =>
  design.livestock.find((l) => l.speciesId === speciesId)?.count ?? 0;

export const plantedCount = (design: TankDesign, plantId: string): number =>
  design.plants.find((p) => p.plantId === plantId)?.count ?? 0;

/** A sensible number to try: a proper group for a newcomer, one more for an animal already there. */
export const suggestedCount = (design: TankDesign, species: Species): number =>
  Math.max(1, species.minGroup - keptCount(design, species.id));

/** Whether a group of this species suits the tank. Used for the marks in the index. */
export function animalFit(design: TankDesign, kb: Kb, species: Species): Fit {
  // Far too small a tank settles it. Skipping the full check here makes the index about a third faster.
  if (tankFit(design, species).shortfall === "stop") return { level: "no", topic: "space" };
  const count = suggestedCount(design, species);
  const { verdict, issues, full } = judgeAdditions(design, kb, [{ speciesId: species.id, count }]);
  const worst = issues.find((i) => i.severity !== "note");
  return { level: verdict, topic: worst?.topic ?? (full ? "bioload" : null) };
}

const LIGHT: Record<LightLevel, number> = { low: 0, medium: 1, high: 2 };
/** How far outside a plant's range is a small matter, and from where on it is a real one. */
const WATER = [
  { key: "tempC", quantity: "temp", slack: 0.5, serious: 2 },
  { key: "ph", quantity: "ph", slack: 0.2, serious: 0.7 },
  { key: "gh", quantity: "gh", slack: 1, serious: 6 },
] as const;

const WATER_NAME = {
  tempC: library.water.temperature.toLowerCase(),
  ph: library.water.ph,
  gh: library.water.gh.toLowerCase(),
} as const;

const plantIssue = (
  plant: Plant,
  rule: string,
  severity: Issue["severity"],
  topic: Issue["topic"],
  title: string,
  detail: string,
  fix?: string,
): Issue => ({
  id: `${rule}:${plant.id}`,
  severity,
  topic,
  title,
  detail,
  ...(fix ? { fix } : {}),
  speciesIds: [],
});

/** What a plant needs that this tank does not offer, and the animals that would eat it. */
export function plantIssues(design: TankDesign, kb: Kb, plant: Plant, prefs: Preferences): Issue[] {
  const say = library.plantFit;
  const { equipment, tank } = design;
  const water = waterAsRead(design);
  const issues: Issue[] = [];

  const shade = LIGHT[plant.light] - LIGHT[equipment.lightLevel];
  if (shade > 0)
    issues.push(
      plantIssue(
        plant,
        "plant-light",
        shade > 1 ? "stop" : "warn",
        "equipment",
        say.titles.light,
        say.lightLow(library.values.light[plant.light], library.values.light[equipment.lightLevel]),
        say.lightFix,
      ),
    );
  if (plant.co2 !== "not-needed" && equipment.co2 === "none") {
    const needed = plant.co2 === "required";
    issues.push(
      plantIssue(
        plant,
        "plant-co2",
        needed ? "warn" : "note",
        "equipment",
        say.titles.co2,
        needed ? say.co2 : say.co2Helps,
        needed ? say.co2Fix : undefined,
      ),
    );
  }
  for (const { key, quantity, slack, serious } of WATER) {
    const [low, high] = plant[key];
    const off = Math.max(low - water[key], water[key] - high);
    if (off <= slack) continue;
    issues.push(
      plantIssue(
        plant,
        `plant-${key}`,
        off > serious ? "warn" : "note",
        key === "tempC" ? "temperature" : key === "ph" ? "ph" : "hardness",
        say.titles.water(WATER_NAME[key]),
        say.water(
          WATER_NAME[key],
          fmtRange(quantity, plant[key], prefs),
          fmt(quantity, water[key], prefs),
        ),
        say.waterFix,
      ),
    );
  }
  // Only this plant, so that animals already known to eat another one are named again here.
  const alone = { ...design, plants: [{ plantId: plant.id, count: 1 }] };
  issues.push(
    ...checkTank(alone, kb, prefs).filter(
      (i) => i.topic === "plants" && !i.id.startsWith("plant-water"),
    ),
  );
  const substrate = kb.materialsById.get(design.substrateId);
  if (plant.richSubstrate && substrate && !substrate.nutrientRich)
    issues.push(
      plantIssue(plant, "plant-soil", "note", "substrate", say.titles.soil, say.soil, say.soilFix),
    );
  const depth = tank.heightCm - tank.waterGapCm;
  const [shortest, tallest] = plant.heightCm;
  if (plant.form !== "floating" && tallest > depth) {
    const never = shortest > depth;
    issues.push(
      plantIssue(
        plant,
        "plant-height",
        never ? "warn" : "note",
        "space",
        say.titles.height,
        never
          ? say.tooTall(fmtLength(shortest, prefs), fmtLength(depth, prefs))
          : say.height(fmtLength(tallest, prefs), fmtLength(depth, prefs)),
        never ? say.tooTallFix : undefined,
      ),
    );
  }
  return issues;
}

export function plantFit(design: TankDesign, kb: Kb, plant: Plant, prefs: Preferences): Fit {
  // No tank suits a plant that drowns in it.
  if (!growsUnderWater(plant)) return { level: "no", topic: null };
  const issues = plantIssues(design, kb, plant, prefs).filter((i) => i.severity !== "note");
  const first = issues.find((i) => i.severity === "stop") ?? issues[0];
  return { level: levelOf(issues), topic: first?.topic ?? null };
}

/** The animals in the tank that a test picks out. */
export const keptWhere = (
  design: TankDesign,
  kb: Kb,
  test: (species: Species) => boolean,
): Species[] =>
  design.livestock
    .filter((l) => l.count > 0)
    .flatMap((l) => kb.speciesById.get(l.speciesId) ?? [])
    .filter(test);
