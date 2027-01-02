import type { Kb } from "../../../data";
import { checkTank, ruleOf } from "../../../domain/compatibility";
import type { Issue, Preferences, TankDesign } from "../../../domain/types";
import { hardeningBed } from "./ground";
import type { Place } from "./places";
import type { Part, SizingCheck } from "./sizing";
import type { Health, Reading } from "./water";

/** Low is serious. */
export const RANK: Readonly<Record<Health, number>> = { stop: 0, warn: 1, note: 2, good: 3 };

/** What the shared rules say about this tank, and what only the plan says about its bed. */
export function tankIssues(design: TankDesign, kb: Kb, prefs: Preferences): Issue[] {
  const hardening = hardeningBed(design, kb);
  const shared = checkTank(design, kb, prefs);
  return hardening ? [hardening, ...shared] : shared;
}

/** Settled by changing the pieces, which is done in the 3D tank. */
export const isPiece = ({ id }: Issue): boolean => /^(wood|rock)-/.test(id);
/** Whether an issue is about what lies on the bottom of the tank. */
export const isGround = (issue: Issue): boolean =>
  isPiece(issue) || /^(substrate|soil)-/.test(issue.id);

/** Rules about equipment that the plan checks for itself as well. */
const PART_OF: Readonly<Partial<Record<string, Part>>> = {
  jumpers: "lid",
  "no-heater": "heater",
  "no-filter": "filter",
  "flow-weak": "filter",
  "flow-strong": "filter",
};
export const partOf = (issue: Issue): Part | undefined => PART_OF[ruleOf(issue)];

/** The plan's own check says the same more urgently, or knows better. */
function isCovered(issue: Issue, checks: Readonly<Record<Part, SizingCheck>>): boolean {
  const part = partOf(issue);
  if (!part) return false;
  const { health } = checks[part];
  // The rule has to assume how cold the room gets, and the plan has asked.
  return (part === "heater" && health === "good") || RANK[health] < RANK[issue.severity];
}

/** A test of the same value outranks a rule about the plan: "water-hard-gh-ph" is about both hardness and pH. */
function isTested(issue: Issue, tested: ReadonlySet<Reading["measure"]>): boolean {
  const [kind, , ...values] = ruleOf(issue).split("-");
  if (kind === "water") return values.some((v) => (v === "ph" || v === "gh") && tested.has(v));
  return /^temp-(low|high)$/.test(ruleOf(issue)) && tested.has("tempC");
}

/**
 * What to fix about animals, water, materials and plants, most serious first: the items of `sortIssues`, which Stock and
 * Tank count as well. `tested` are the values whose reading already asks for a change. Whether the filter is ready is
 * left to the readings and the stage of the tank.
 */
export const conflicts = (
  issues: readonly Issue[],
  checks: Readonly<Record<Part, SizingCheck>>,
  tested: ReadonlySet<Reading["measure"]>,
): Issue[] =>
  issues
    .filter((i) => i.topic !== "cycle" && !isCovered(i, checks) && !isTested(i, tested))
    .toSorted((a, b) => RANK[a.severity] - RANK[b.severity]);

/** Where the reader can do something about it. */
export function placeOf(issue: Issue): Place {
  if (isPiece(issue)) return "pieces";
  if (isGround(issue)) return "ground";
  if (partOf(issue) || ruleOf(issue) === "oxygen") return "equipment";
  return issue.topic === "plants" || issue.topic === "cover" ? "plants" : "animals";
}
