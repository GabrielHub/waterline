import { library } from "../../../copy/library";
import type { Kb, Material, Species } from "../../../data";
import { soilIssues } from "../../../domain/compatibility";
import { listNames, pluralName } from "../../../domain/names";
import { DIRT_ID } from "../../../domain/substrate";
import type { Issue, TankDesign } from "../../../domain/types";
import { movedBy } from "../../../domain/water";
import { keptWhere } from "./fit";

export const MATERIAL_TYPES = ["substrate", "rock", "wood", "botanical", "decor-material"] as const;
export const EFFECTS = ["none", "hard", "soft", "tint"] as const;
export type Effect = (typeof EFFECTS)[number];

type Chemistry = Pick<Material, "ph" | "hardness" | "tannins">;

export function hasEffect(m: Chemistry, effect: Effect): boolean {
  switch (effect) {
    case "none":
      return m.ph === "neutral" && m.hardness === "neutral" && m.tannins === "none";
    case "hard":
      return m.ph === "raises" || m.hardness === "raises";
    case "soft":
      return m.ph === "lowers" || m.hardness === "lowers";
    case "tint":
      return m.tannins !== "none";
  }
}

const copy = library.material;

const moveName = (what: "both" | "ph" | "hardness", way: "raises" | "lowers"): string =>
  ({ both: copy.bothValues, ph: copy.phValues, hardness: copy.hardnessValues })[what][way];

/** What a material does to the water in one line: "Raises pH and hardness, tints the water slightly". */
export function effectLine(m: Chemistry): string {
  if (hasEffect(m, "none")) return copy.summaryNone;
  const parts = (["raises", "lowers"] as const).flatMap((way) => {
    const what = movedBy(m, way);
    return what ? [moveName(what, way)] : [];
  });
  if (m.tannins !== "none") parts.push(copy.tanninValues[m.tannins]);
  return parts
    .map((part, i) => (i ? part.charAt(0).toLowerCase() + part.slice(1) : part))
    .join(", ");
}

const fromSoftWater = (s: Species): boolean =>
  s.flags.includes("blackwater") || (s.gh[1] <= 12 && s.ph[1] <= 7.2);
const needsHardWater = (s: Species): boolean => s.flags.includes("hard-water") || s.gh[0] >= 8;
const needsAlkaline = (s: Species): boolean => s.ph[0] >= 7;
const touchesBottom = (s: Species): boolean =>
  s.flags.some((f) => f === "fine-sand" || f === "burrower" || f === "digger");

/** Where a material works against the animals in the tank. */
export function materialIssues(design: TankDesign, kb: Kb, m: Material): Issue[] {
  const say = copy.clash;
  const issues: Issue[] = [];
  const add = (
    rule: string,
    severity: Issue["severity"],
    topic: Issue["topic"],
    animals: readonly Species[],
    title: string,
    detail: (names: string) => string,
  ): void => {
    if (!animals.length) return;
    issues.push({
      id: `${rule}:${m.id}`,
      severity,
      topic,
      title,
      detail: detail(listNames(animals.map((s) => pluralName(s.name)))),
      speciesIds: animals.map((s) => s.id),
    });
  };

  // The library keeps this rating for metals, rocks and wood that belong out of the water, whoever lives in it.
  if (m.safeForBottomDwellers === "no")
    issues.push({
      id: `material-unsafe:${m.id}`,
      severity: "stop",
      topic: "substrate",
      title: say.unsafe.title,
      detail: say.unsafe.detail,
      speciesIds: [],
    });

  const raised = movedBy(m, "raises");
  if (raised)
    add(
      "material-raises",
      "warn",
      raised === "ph" ? "ph" : "hardness",
      keptWhere(design, kb, fromSoftWater),
      moveName(raised, "raises"),
      (names) => say.raises(names, say.tests[raised]),
    );
  const lowered = movedBy(m, "lowers");
  if (lowered)
    add(
      "material-lowers",
      "warn",
      lowered === "ph" ? "ph" : "hardness",
      keptWhere(
        design,
        kb,
        (s) =>
          (m.hardness === "lowers" && needsHardWater(s)) || (m.ph === "lowers" && needsAlkaline(s)),
      ),
      moveName(lowered, "lowers"),
      (names) => say.lowers(names, say.tests[lowered], say.needs[lowered]),
    );
  if (m.id === DIRT_ID)
    issues.push(
      ...soilIssues(
        design,
        keptWhere(design, kb, () => true),
      ),
    );
  else if (m.safeForBottomDwellers === "caution")
    add(
      "material-bottom",
      "note",
      "substrate",
      keptWhere(design, kb, touchesBottom),
      say.rough.title,
      say.rough.detail,
    );
  return issues;
}
