import type { KbFacts } from "../data/kb";
import type { Material, Species } from "../data/schema";
import { soilIssues } from "./compatibility";
import { stockRows } from "./stocking";
import { DIRT_ID } from "./substrate";
import type { Issue, TankDesign } from "./types";
import { movedBy } from "./water";

/** Where a material works against what lives in the tank. Whoever shows it has the words. */
export type MaterialClash =
  | { rule: "unsafe"; severity: "stop"; animals: readonly [] }
  | {
      rule: "raises" | "lowers";
      severity: "warn";
      /** What the material moves. */
      moves: NonNullable<ReturnType<typeof movedBy>>;
      animals: readonly Species[];
    }
  | { rule: "rough"; severity: "note"; animals: readonly Species[] }
  | { rule: "soil"; severity: Issue["severity"]; issue: Issue; animals: readonly Species[] };

const fromSoftWater = (s: Species): boolean =>
  s.flags.includes("blackwater") || (s.gh[1] <= 12 && s.ph[1] <= 7.2);
const needsHardWater = (s: Species): boolean => s.flags.includes("hard-water") || s.gh[0] >= 8;
const needsAlkaline = (s: Species): boolean => s.ph[0] >= 7;
const touchesBottom = (s: Species): boolean =>
  s.flags.some((f) => f === "fine-sand" || f === "burrower" || f === "digger");

export function materialClashes(design: TankDesign, kb: KbFacts, m: Material): MaterialClash[] {
  const kept = stockRows(design, kb).map((row) => row.species);
  const clashes: MaterialClash[] = [];
  // The library keeps this rating for metals, rocks and wood that belong out of the water, whoever lives in it.
  if (m.safeForBottomDwellers === "no")
    clashes.push({ rule: "unsafe", severity: "stop", animals: [] });
  const raised = movedBy(m, "raises");
  const soft = kept.filter(fromSoftWater);
  if (raised && soft.length)
    clashes.push({ rule: "raises", severity: "warn", moves: raised, animals: soft });
  const lowered = movedBy(m, "lowers");
  const hard = kept.filter(
    (s) =>
      (m.hardness === "lowers" && needsHardWater(s)) || (m.ph === "lowers" && needsAlkaline(s)),
  );
  if (lowered && hard.length)
    clashes.push({ rule: "lowers", severity: "warn", moves: lowered, animals: hard });
  if (m.id === DIRT_ID)
    clashes.push(
      ...soilIssues(design, kept).map((issue): MaterialClash => ({
        rule: "soil",
        severity: issue.severity,
        issue,
        animals: kept.filter((s) => issue.speciesIds.includes(s.id)),
      })),
    );
  else if (m.safeForBottomDwellers === "caution") {
    const low = kept.filter(touchesBottom);
    if (low.length) clashes.push({ rule: "rough", severity: "note", animals: low });
  }
  return clashes;
}
