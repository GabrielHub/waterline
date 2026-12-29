import type { Kb, Species } from "../../../data";
import { checkTank, ruleOf } from "../../../domain/compatibility";
import { defaultDesign } from "../../../domain/defaults";
import type { Issue, Livestock, Preferences } from "../../../domain/types";

/** Everyday animals from smallest to largest, to show what the model makes of them. */
const EXAMPLES = [
  "cherry-shrimp",
  "neon-tetra",
  "guppy",
  "pearl-gourami",
  "angelfish",
  "common-goldfish",
  "oscar",
];

export const exampleAnimals = (kb: Kb): Species[] =>
  EXAMPLES.flatMap((id) => kb.speciesById.get(id) ?? []).sort((a, b) => a.sizeCm - b.sizeCm);

/** A mix that nobody should keep, and the rules that say so: one for each kind of message. */
export const BAD_MIX: readonly Livestock[] = [
  { speciesId: "oscar", count: 1 },
  { speciesId: "neon-tetra", count: 10 },
];
const RULES = ["predation", "jumpers", "medicine"];

/** What Stock says about that mix in the sample tank. */
export function exampleMessages(kb: Kb, prefs: Preferences): Issue[] {
  const issues = checkTank({ ...defaultDesign(), livestock: [...BAD_MIX] }, kb, prefs);
  return RULES.flatMap((rule) => issues.find((issue) => ruleOf(issue) === rule) ?? []);
}
