import type { Kb } from "../../../data";
import type { Species } from "../../../data/schema";
import { appeal } from "../../../domain/findAnimals";
import type { Assessment, Fit } from "./assess";

export type KindFilter = "all" | "fish" | "shrimp" | "snails" | "other";
export type SortKey = "best" | "name" | "small" | "large";

export interface Filters {
  kind: KindFilter;
  /** A species group, or "all". */
  group: Species["group"] | "all";
  level: Species["levels"][number] | "any";
  temperament: "any" | "peaceful" | "semi-aggressive";
  difficulty: "any" | "easy" | "moderate";
  fitsOnly: boolean;
  plantSafe: boolean;
  shrimpSafe: boolean;
  sort: SortKey;
}

export const NO_FILTERS: Filters = {
  kind: "all",
  group: "all",
  level: "any",
  temperament: "any",
  difficulty: "any",
  fitsOnly: false,
  plantSafe: false,
  shrimpSafe: false,
  sort: "best",
};

/** Filters that differ from the default. Sorting hides nothing, so it does not count. */
export const activeFilters = (f: Filters): number =>
  (Object.keys(NO_FILTERS) as (keyof Filters)[]).filter(
    (k) => k !== "sort" && f[k] !== NO_FILTERS[k],
  ).length;

export const kindOf = (s: Species): Exclude<KindFilter, "all"> => {
  if (s.kind === "fish" || s.kind === "shrimp") return s.kind;
  return s.kind === "snail" ? "snails" : "other";
};

const EASE: Record<Species["difficulty"], number> = { easy: 0, moderate: 1, advanced: 2 };

export function matches(s: Species, f: Filters): boolean {
  return (
    (f.kind === "all" || kindOf(s) === f.kind) &&
    (f.group === "all" || s.group === f.group) &&
    (f.level === "any" || s.levels.includes(f.level)) &&
    (f.temperament === "any" ||
      s.temperament === "peaceful" ||
      (f.temperament === "semi-aggressive" && s.temperament === "semi-aggressive")) &&
    (f.difficulty === "any" || EASE[s.difficulty] <= EASE[f.difficulty]) &&
    (!f.plantSafe || s.plantSafe === "yes") &&
    (!f.shrimpSafe || s.shrimpSafe === "yes")
  );
}

/** The animal whose name was typed, in full or as people shorten it. */
export function namedBy(query: string, kb: Pick<Kb, "findSpecies">): Species | null {
  const match = query ? kb.findSpecies(query) : null;
  return match && !match.generic && !match.approximate ? match.item : null;
}

const byName = (a: Species, b: Species): number => a.name.localeCompare(b.name);
const ORDER: Record<Exclude<SortKey, "best">, (a: Species, b: Species) => number> = {
  name: byName,
  small: (a, b) => a.sizeCm - b.sizeCm || byName(a, b),
  large: (a, b) => b.sizeCm - a.sizeCm || byName(a, b),
};

export interface FitGroup {
  fit: Fit;
  items: Assessment[];
}

/**
 * Filters and sorts a list of species into those that suit the tank, those that need a compromise and those
 * that do not belong in it. `found` is the search result in order of relevance, or the whole list.
 */
export function groupByFit(
  found: readonly Species[],
  assessments: ReadonlyMap<string, Assessment>,
  filters: Filters,
  searching: boolean,
): FitGroup[] {
  const rows = found.filter((s) => matches(s, filters));
  if (filters.sort !== "best") rows.sort(ORDER[filters.sort]);
  else if (!searching) rows.sort((a, b) => appeal(b) - appeal(a) || byName(a, b));
  const groups: Record<Fit, Assessment[]> = { fits: [], care: [], no: [] };
  for (const s of rows) {
    const a = assessments.get(s.id);
    if (a) groups[a.fit].push(a);
  }
  const wanted: Fit[] = filters.fitsOnly ? ["fits"] : ["fits", "care", "no"];
  return wanted.flatMap((fit) => (groups[fit].length ? [{ fit, items: groups[fit] }] : []));
}
