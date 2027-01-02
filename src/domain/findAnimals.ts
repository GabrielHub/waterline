import { terms, words } from "../data/names";
import type { Species } from "../data/schema";
import type { SearchHit } from "../data/search";
import { isStowaway } from "./limits";

const EASE: Record<Species["difficulty"], number> = { easy: 0, moderate: 1, advanced: 2 };

function appealOf(s: Species): number {
  const price = (s.priceUsd[0] + s.priceUsd[1]) / 2;
  let score = 2 * (2 - EASE[s.difficulty]) - 0.5 * Math.log2(price + 1);
  score += Math.min(1.5, (s.covers.length + s.varieties.length + s.aliases.length) * 0.15);
  if (s.popular) score += 1.5;
  if (isStowaway(s)) score -= 4;
  if (s.flags.includes("wild-caught")) score -= 1;
  // Banned in some places only, among them common shrimp and snails, so this counts for less.
  if (s.flags.includes("invasive-regulated")) score -= 0.5;
  if (s.flags.includes("not-recommended")) score -= 3;
  if (s.flags.includes("species-only") || s.flags.includes("brackish")) score -= 2;
  return score;
}

const appeals = new WeakMap<Species, number>();

/** How well known an animal is: one on the lists of popular ones, easy, cheap and with many trade names comes first. */
export function appeal(s: Species): number {
  let score = appeals.get(s);
  if (score === undefined) appeals.set(s, (score = appealOf(s)));
  return score;
}

/** Hits this far below the best one only share a word somewhere in their description. */
const WEAK_HIT = 0.3;

/**
 * The animals that a search means, for every page that has one. Those with the words in their names come first, the
 * best known before the others and a name of its own before a strain or a trade name. The rest of a family stands
 * behind them: a guppy is a livebearer, though nothing in its name says so. Only when neither has anything do
 * descriptions count, as for "eats algae".
 */
export function rankHits(hits: readonly SearchHit<"species">[], query: string): Species[] {
  const asked = terms(query);
  const typed = words(query).join(" ");
  // "Pleco" is short for a whole family. "Plecostomus", a trade name of one of them, comes down to the same word.
  const isShorthand = (s: Species): boolean => {
    const names = [s.name, ...s.aliases].filter((name) => terms(name).join(" ") === typed);
    return names.length > 0 && names.every((name) => words(name).join(" ") !== typed);
  };
  const inTitle = (s: Species): number => {
    const title = terms(s.name);
    if (asked.every((word) => title.includes(word))) return 5;
    return asked.every((word) => title.some((part) => part.startsWith(word))) ? 2 : 0;
  };
  const family = words(query);
  const inFamily = (s: Species): boolean =>
    family.length > 0 && family.every((word) => words(s.group).includes(word));

  const ranked = (
    found: readonly SearchHit<"species">[],
    rank: (hit: SearchHit<"species">) => number,
  ) =>
    found
      .map((hit) => ({ item: hit.item, rank: rank(hit) }))
      .sort((a, b) => b.rank - a.rank)
      .map(({ item }) => item);

  const named = ranked(
    hits.filter((hit) => hit.named),
    ({ item, named }) =>
      (named === "in-full" && !isShorthand(item) ? 100 : inTitle(item)) + appeal(item),
  );
  const relatives = ranked(
    hits.filter((hit) => !hit.named && inFamily(hit.item)),
    ({ item }) => appeal(item),
  );
  if (named.length + relatives.length) return [...named, ...relatives];
  const best = Math.max(0, ...hits.map(({ score }) => score));
  return ranked(
    hits.filter(({ score }) => score >= best * WEAK_HIT),
    ({ item, score }) => (score / best) * 10 + appeal(item),
  );
}
