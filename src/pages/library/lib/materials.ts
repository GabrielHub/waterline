import { library } from "../../../copy/library";
import type { Kb, Material } from "../../../data";
import { materialClashes } from "../../../domain/materialClash";
import type { MaterialClash } from "../../../domain/materialClash";
import { listNames, pluralName } from "../../../domain/names";
import type { Issue, TankDesign } from "../../../domain/types";
import { movedBy } from "../../../domain/water";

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

/** Where a material works against the animals in the tank. */
export const materialIssues = (design: TankDesign, kb: Kb, m: Material): Issue[] =>
  materialClashes(design, kb, m).map((clash) => issueOf(clash, m));

/** What a clash is called, for its own line or as the verdict on a product made of it. */
export function clashTitle(clash: MaterialClash): string {
  switch (clash.rule) {
    case "soil":
      return clash.issue.title;
    case "raises":
    case "lowers":
      return moveName(clash.moves, clash.rule);
    default:
      return copy.clash[clash.rule].title;
  }
}

function issueOf(clash: MaterialClash, { id }: Material): Issue {
  if (clash.rule === "soil") return clash.issue;
  const say = copy.clash;
  const names = listNames(clash.animals.map((s) => pluralName(s.name)));
  const moves = "moves" in clash ? clash.moves : null;
  const [rule, detail] = {
    unsafe: () => ["material-unsafe", say.unsafe.detail],
    rough: () => ["material-bottom", say.rough.detail(names)],
    raises: () => ["material-raises", say.raises(names, say.tests[moves ?? "both"])],
    lowers: () => [
      "material-lowers",
      say.lowers(names, say.tests[moves ?? "both"], say.needs[moves ?? "both"]),
    ],
  }[clash.rule]();
  return {
    id: `${rule}:${id}`,
    severity: clash.severity,
    topic: moves === null ? "substrate" : moves === "ph" ? "ph" : "hardness",
    title: clashTitle(clash),
    detail,
    speciesIds: clash.animals.map((s) => s.id),
  };
}
