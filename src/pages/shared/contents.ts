import { aboutThisTank } from "../../copy/shared";
import type { Kb, Plant } from "../../data";
import { stocking } from "../../domain/stocking";
import type { StockingResult } from "../../domain/stocking";
import { toFix } from "../../domain/toFix";
import type { ToFix } from "../../domain/toFix";
import type { Issue, Preferences, TankDesign } from "../../domain/types";

export interface TankContents {
  level: StockingResult;
  fix: ToFix;
  plants: { plant: Plant; count: number }[];
  /** Animals and plants this library has no record of, for example from a newer version. */
  missing: number;
}

const forGuests = (issue: Issue): Issue => ({
  ...issue,
  title: aboutThisTank(issue.title),
  detail: aboutThisTank(issue.detail),
  fix: issue.fix && aboutThisTank(issue.fix),
});

/** What a shared tank holds. A link can name anything, so every id is looked up before it is used. */
export function contentsOf(design: TankDesign, kb: Kb, prefs: Preferences): TankContents {
  const planted = design.plants.filter((p) => p.count > 0);
  const plants = planted.flatMap(({ plantId, count }) => {
    const plant = kb.plantsById.get(plantId);
    return plant ? [{ plant, count }] : [];
  });
  const animals = design.livestock.filter((l) => l.count > 0);
  const missing =
    planted.length - plants.length + animals.filter((l) => !kb.speciesById.has(l.speciesId)).length;
  const fix = toFix(design, kb, prefs);
  return {
    level: stocking(design, kb, prefs),
    fix: { ...fix, items: fix.items.map(forGuests), notes: fix.notes.map(forGuests) },
    plants,
    missing,
  };
}
