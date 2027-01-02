import { terms } from "../data/names";
import type { Species } from "../data/schema";
import { judgeAdditions, mostThatFit } from "../domain/additions";
import type { Judgement } from "../domain/additions";
import type { Addition } from "../domain/compatibility";
import { ruleOf } from "../domain/compatibility";
import { grossLitres } from "../domain/geometry";
import { tankFit } from "../domain/stocking";
import { countIn } from "./context";
import type { Context } from "./context";
import { lexiconFor } from "./lexicon";
import { keptOf, membersOf, popularity } from "./mentions";
import type { Named } from "./mentions";

/** Good to know at some point, but no reason for or against adding an animal. */
const SIDE_NOTES = new Set([
  "medicine",
  "spines",
  "handling",
  "legal",
  "cycle-plan",
  "rock-soft-fish",
]);

/** A change worked through on a copy of the tank, without the notes that say nothing about it. */
export function tryAdding(c: Context, additions: readonly Addition[]): Judgement {
  const judged = judgeAdditions(c.design, c.kb, additions, c.prefs);
  return {
    ...judged,
    issues: judged.issues.filter((i) => i.severity !== "note" || !SIDE_NOTES.has(ruleOf(i))),
  };
}

/** The largest number that brings no serious problem and stays within `percent`. */
export const mostFor = (c: Context, species: Species, percent?: number): number =>
  mostThatFit(c.design, c.kb, species, { percent, prefs: c.prefs });

const PER_VOLUME = /\b(one or two|two or three|one|two)\b[^.]{0,30}?\b(?:per|in) (\d+) L\b/i;
const UP_TO: Record<string, number> = { one: 1, two: 2, "one or two": 2, "two or three": 3 };

/** How many of a snail the algae in this tank can feed, from its record: "one per 20 L". Null when it gives no number. */
export function grazerLimit(c: Context, { kind, groupNote }: Species): number | null {
  const found = kind === "snail" ? PER_VOLUME.exec(groupNote) : null;
  if (!found) return null;
  return Math.max(
    1,
    Math.floor((grossLitres(c.design.tank) / Number(found[2])) * UP_TO[found[1].toLowerCase()]),
  );
}

/** A number for "can I add tetras" when none was given: enough to complete a proper group. */
function sensibleCount(c: Context, species: Species): number {
  const has = countIn(c, species.id);
  if (has === 0) return Math.max(species.minGroup, species.kind === "shrimp" ? 10 : 1);
  if (has < species.minGroup) return species.minGroup - has;
  return Math.max(1, Math.ceil(species.minGroup / 2));
}

const DIFFICULTIES = { new: ["easy"], some: ["easy", "moderate"], seasoned: null } as const;

export const withinReach = (c: Context, difficulty: Species["difficulty"]): boolean => {
  const allowed: readonly string[] | null = DIFFICULTIES[c.design.goals.experience];
  return !allowed || allowed.includes(difficulty);
};

const holds = ([low, high]: readonly [number, number], value: number): boolean =>
  value >= low - 1e-9 && value <= high + 1e-9;

/** Whether the water as it is now suits an animal or plant. */
export const suitsWater = (
  { design: { water } }: Pick<Context, "design">,
  item: Pick<Species, "tempC" | "ph" | "gh">,
): boolean =>
  holds(item.tempC, water.tempC) && holds(item.ph, water.ph) && holds(item.gh, water.gh);

/** What people mean by "a snail", "some shrimp" or "a pleco", when nothing speaks against it. */
const USUAL: ReadonlySet<string> = new Set(["nerite-snail", "cherry-shrimp", "bristlenose-pleco"]);

/** How well an animal suits this tank and this keeper, before looking at its neighbours. */
export function suitability(c: Context, s: Species): number {
  const fit = tankFit(c.design, s);
  let score = popularity(s);
  if (!fit.volumeOk || !fit.lengthOk) score -= 5;
  if (!suitsWater(c, s)) score -= 3;
  if (!withinReach(c, s.difficulty)) score -= 1.5;
  if (s.temperament === "aggressive") score -= 2;
  if (s.flags.includes("species-only")) score -= 3;
  if (lexiconFor(c.kb).pests.has(s.id)) score -= 6;
  if (USUAL.has(s.id)) score += 3;
  return score;
}

export interface Resolved {
  species: Species;
  variety?: string;
  count: number;
  /** True when the question gave the number. */
  counted: boolean;
  /** Set when only the kind was named: other members it could have meant. */
  others: Species[];
  named: Named<Species>;
}

/** "Ram cichlids" is the full name of one species, although a Bolivian ram is a ram and a cichlid as well. */
const isFullName = (text: string, species: Species): boolean => {
  const name = terms(species.name.replace(/\([^)]*\)/g, " "));
  return name.length > 1 && name.join(" ") === terms(text).join(" ");
};

/**
 * Settles which species a mention means. "Six more tetras" means the tetras in the tank. Otherwise a bare
 * kind stands for the member that suits this tank best, and the runners-up are offered as other readings.
 */
export function resolveAnimal(c: Context, named: Named<Species>): Resolved {
  let species = named.item;
  let others: Species[] = [];
  if (named.generic) {
    const members = membersOf(c.kb, named.text);
    const own = keptOf(c.design, members);
    const ranked = [...members].sort((a, b) => suitability(c, b) - suitability(c, a));
    species = own[0] ?? ranked[0] ?? species;
    others = [...own, ...ranked].filter((s) => s.id !== species.id).slice(0, 3);
  } else if (
    named.variety === undefined &&
    !countIn(c, species.id) &&
    !isFullName(named.text, species)
  ) {
    // "My goldfish" are the fantails that live here, although the bare word names the common goldfish.
    const [own] = keptOf(c.design, membersOf(c.kb, named.text));
    if (own) {
      others = [species];
      species = own;
    }
  }
  const counted = named.count !== null && named.count > 0;
  return {
    species,
    ...(named.variety === undefined || named.generic ? {} : { variety: named.variety }),
    count: counted ? (named.count ?? 1) : sensibleCount(c, species),
    counted,
    others,
    named,
  };
}
