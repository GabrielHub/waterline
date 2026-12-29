import { advisorCopy as say } from "../copy/advisor";
import type { Kb } from "../data/kb";
import { COMFORT_PERCENT, FULL_PERCENT } from "../domain/additions";
import { nitrateRise } from "../domain/chemistry";
import { nitrateTarget } from "../domain/limits";
import { checkTank } from "../domain/compatibility";
import { countName, pluralName } from "../domain/names";
import { recentReadings } from "../domain/readings";
import { schedule } from "../domain/schedule";
import { stocking, stockRows } from "../domain/stocking";
import type { TankDesign } from "../domain/types";

const MOST = 6;

/** Questions worth asking about this tank today, most pressing first. */
export function suggestQuestions(design: TankDesign, kb: Kb, now = new Date()): string[] {
  const { ask } = say;
  const rows = stockRows(design, kb);
  const { percent } = stocking(design, kb);
  const issues = checkTank(design, kb).filter((i) => i.severity !== "note");
  const recent = recentReadings(design, now);
  const biggest = [...rows].sort((a, b) => b.count - a.count).at(0);

  /** Pairs of "does it apply" and the question. */
  const questions: (readonly [boolean, () => string])[] = [
    [(recent?.ammonia ?? 0) > 0, () => ask.reading("ammonia", recent?.ammonia ?? 0)],
    [(recent?.nitrite ?? 0) > 0, () => ask.reading("nitrite", recent?.nitrite ?? 0)],
    [issues.length > 0, () => ask.status],
    [design.status === "cycling", () => ask.whenFish],
    [design.status === "cycling", () => ask.speedCycle],
    [percent > FULL_PERCENT, () => ask.stocked],
    [
      issues.some((i) => i.id.startsWith("group-size")),
      () => {
        const lonely = rows.find((r) => r.count < r.species.minGroup);
        return lonely
          ? ask.add(countMore(lonely.species.name, lonely.species.minGroup - lonely.count))
          : ask.status;
      },
    ],
    [
      (recent?.nitrate ?? 0) > nitrateTarget(design, kb) || nitrateRise(design, kb) * 7 > 25,
      () => ask.lowerNitrate,
    ],
    [rows.length === 0, () => ask.whatNext],
    [rows.length > 0 && percent < COMFORT_PERCENT, () => ask.whatNext],
    [design.status === "planning" && rows.length > 0, () => ask.order],
    [
      biggest !== undefined && percent < COMFORT_PERCENT,
      () => ask.howMany(pluralName(biggest?.species.name ?? "")),
    ],
    [design.plants.every((p) => p.count === 0), () => ask.whatPlants],
    [
      design.status === "running" && schedule(design, kb, { now }).some((t) => t.overdue),
      () => ask.tasks,
    ],
    [design.equipment.lightLevel === "high" && design.equipment.co2 === "none", () => ask.co2],
    [design.equipment.lightHours > 9, () => ask.light],
    [design.status !== "planning", () => ask.waterChange],
    [design.status === "planning", () => ask.whenFish],
    [design.status === "planning", () => ask.cost],
    [!rows.some((r) => r.species.levels.every((l) => l === "bottom")), () => ask.bottom],
    [true, () => ask.material("marble")],
    [true, () => ask.whatPlants],
    [true, () => ask.feedAll],
  ];
  const chosen = questions.filter(([applies]) => applies).map(([, question]) => question());
  return [...new Set(chosen)].slice(0, MOST);
}

const countMore = (name: string, count: number): string =>
  countName({ name }, count).replace(/^(\d+) /, "$1 more ");
