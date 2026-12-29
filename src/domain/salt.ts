import type { Species } from "../data/schema";

const INVERTEBRATES: ReadonlySet<Species["kind"]> = new Set<Species["kind"]>([
  "shrimp",
  "snail",
  "crab",
  "crayfish",
  "clam",
]);
const CATFISH_AND_LOACHES: ReadonlySet<Species["group"]> = new Set<Species["group"]>([
  "corydoras",
  "pleco",
  "small-catfish",
  "large-catfish",
  "loach",
]);

export const isInvertebrate = ({ kind }: Pick<Species, "kind">): boolean => INVERTEBRATES.has(kind);

/**
 * Animals that salt can harm: shrimp, loaches, catfish and wild Amazon fish (problem page nitrite-poisoning), scaleless
 * and delicate ones (glossary scaleless-fish), and any whose record rules salt out. Brackish animals live in it.
 */
export const isHarmedBySalt = ({ kind, group, flags, origin, care }: Species): boolean =>
  !flags.includes("brackish") &&
  (isInvertebrate({ kind }) ||
    CATFISH_AND_LOACHES.has(group) ||
    flags.includes("scaleless") ||
    flags.includes("medication-sensitive") ||
    (flags.includes("wild-caught") && /\bamazon\b/i.test(origin)) ||
    /\b(avoid|not add|keep) salt\b/i.test(care));
