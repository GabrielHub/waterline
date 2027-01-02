import type { stockCopy } from "../../../copy/stock";
import type { KbFacts } from "../../../data/kb";
import type { Species } from "../../../data/schema";
import { getAlong } from "../../../domain/additions";
import { answerFor } from "../../../domain/answer";
import { goesWith, isRiftTank } from "../../../domain/compatibility";
import { appeal } from "../../../domain/findAnimals";
import { isPestControl, isStowaway } from "../../../domain/limits";
import { notReady } from "../../../domain/readings";
import { litresEach, stocking, stockRows, tankFit } from "../../../domain/stocking";
import type { Preferences, TankDesign } from "../../../domain/types";
import { pictureOf } from "../../../ui";
import type { Assessment } from "./assess";

/** What a species would add to the tank. */
export type SuggestionReason = keyof typeof stockCopy.suggest.reasons;
/** Why there is nothing to suggest. */
export type NoSuggestion = keyof typeof stockCopy.suggest.none;

export interface Suggestion {
  species: Species;
  count: number;
  /** Why this one. */
  reason: SuggestionReason;
  /** Stocking level once they are in. */
  percent: number;
}

type Level = Species["levels"][number];
const LEVELS: readonly Level[] = ["top", "mid", "bottom"];
/** A suggestion should leave room for a missed water change. */
const LEAVE_ROOM_PERCENT = 88;

/** A first shop is mostly a chain store, which has few of the rarer animals. What is not known counts for nothing. */
const AT_HAND = { chain: 1, specialist: -0.3, order: -1 } as const;
const atHand = ({ soldAt }: Species, { goals }: TankDesign): number =>
  goals.experience === "new" && soldAt ? AT_HAND[soldAt] : 0;

/** Filter feeders take their food from the water, so algae is no reason to add one. */
const isGrazer = (s: Species): boolean =>
  s.diet !== "filter-feeder" &&
  (s.group === "algae-eater" ||
    (s.kind === "snail" && s.diet !== "carnivore") ||
    s.kind === "shrimp" ||
    s.diet === "herbivore" ||
    s.diet === "detritivore");

/** Share of the stock that lives at each height, by the room it uses. */
function levelShares(design: TankDesign, kb: KbFacts): Record<Level, number> {
  const share: Record<Level, number> = { top: 0, mid: 0, bottom: 0 };
  const rows = stockRows(design, kb).map((r) => ({
    levels: r.species.levels,
    // Shrimp and snails hardly show in the stocking level, but they do make the bottom look lived in.
    weight: litresEach(r.species, "bioload") * r.count + r.count,
  }));
  const total = rows.reduce((sum, r) => sum + r.weight, 0);
  if (total === 0) return share;
  for (const { levels, weight } of rows)
    for (const level of levels) share[level] += weight / levels.length / total;
  return share;
}

/** The reason a species would earn its place, and how much that is worth. */
function role(
  s: Species,
  tank: { empty: boolean; shares: Record<Level, number>; grazers: boolean; largest: number },
): { value: number; reason: SuggestionReason } {
  const easy = s.difficulty === "easy";
  const peaceful = s.temperament === "peaceful";
  const shoals = s.kind === "fish" && s.minGroup >= 6;
  if (tank.empty)
    return shoals
      ? { value: 1.5, reason: easy && peaceful ? "firstShoal" : "suits" }
      : { value: 0.5, reason: easy ? "firstEasy" : "suits" };
  const gap = LEVELS.find((level) => s.levels[0] === level && tank.shares[level] < 0.12);
  if (gap) return { value: 3, reason: gap };
  if (!tank.grazers && isGrazer(s)) return { value: 2.5, reason: "grazer" };
  if (s.kind === "fish" && s.minGroup <= 2 && s.sizeCm > tank.largest * 1.3)
    return { value: 1.5, reason: "centrepiece" };
  if (shoals) return { value: 1, reason: peaceful ? "shoal" : "suits" };
  if (isGrazer(s)) return { value: 0, reason: "grazer" };
  return { value: 0, reason: peaceful ? "peaceful" : "suits" };
}

/** Animals worth suggesting, if the tank suits them. */
const newcomers = (
  assessments: ReadonlyMap<string, Assessment>,
  kept: ReadonlySet<string>,
): Assessment[] =>
  [...assessments.values()].filter(
    ({ species: s }) => !kept.has(s.id) && !isStowaway(s) && !isPestControl(s),
  );

/**
 * What to add next: species that suit the tank without a warning, ranked by what they bring to it, each from
 * a different family so the list offers a real choice.
 */
export function suggest(
  design: TankDesign,
  kb: KbFacts,
  assessments: ReadonlyMap<string, Assessment>,
  prefs: Preferences,
  limit = 4,
): Suggestion[] {
  const { usedL, capacityL, percent, method } = stocking(design, kb);
  if (percent >= LEAVE_ROOM_PERCENT || notReady(design, kb)) return [];
  const residents = stockRows(design, kb).map((r) => r.species);
  const kept = new Set(residents.map((s) => s.id));
  const groups = new Set(residents.map((s) => s.group));
  // Among rift lake cichlids, more of the same family is right.
  const rift = isRiftTank(residents);
  const tank = {
    empty: residents.length === 0,
    shares: levelShares(design, kb),
    grazers: residents.some(isGrazer),
    largest: Math.max(0, ...residents.map((s) => s.sizeCm)),
  };
  // A tank that is small for the fish in it has no room for other fish, whatever the level says.
  const small = residents.some((s) => tankFit(design, s).shortfall === "warn");
  const ranked = newcomers(assessments, kept)
    .filter(
      ({ fit, species }) =>
        fit === "fits" && goesWith(residents, species) && !(small && species.kind === "fish"),
    )
    .map(({ species, group }) => {
      const after = ((usedL + litresEach(species, method) * group) * 100) / capacityL;
      const { value, reason } = role(species, tank);
      const again = !rift && groups.has(species.group) ? 1.5 : 0;
      const pace = Math.abs(species.activity - design.goals.activity) * 0.3;
      // Of two that are as good, the one people can see comes first.
      const seen = pictureOf(species).kind === "own" ? 0.5 : 0;
      return {
        suggestion: { species, count: group, reason, percent: after },
        score: appeal(species) + value + seen + atHand(species, design) - again - pace,
      };
    })
    .filter(({ suggestion }) => suggestion.percent <= LEAVE_ROOM_PERCENT)
    .sort((a, b) => b.score - a.score);

  const chosen: Suggestion[] = [];
  const families = new Set<Species["group"]>();
  const reasons = new Map<SuggestionReason, number>();
  for (const { suggestion } of ranked) {
    if (chosen.length >= limit) break;
    const { species, count, reason } = suggestion;
    if ((!rift && families.has(species.group)) || (reasons.get(reason) ?? 0) >= 2) continue;
    // The quick assessment looks at pairs. This looks at the whole tank, and is only worth it for the best few.
    if (answerFor(design, kb, species, count, prefs).kind !== "yes") continue;
    if (!chosen.every((c) => getAlong(c.species, species, design))) continue;
    chosen.push(suggestion);
    families.add(species.group);
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  return chosen;
}

/** Why `suggest` came back with nothing. */
export function whyNone(
  design: TankDesign,
  kb: KbFacts,
  assessments: ReadonlyMap<string, Assessment>,
): NoSuggestion {
  const wait = notReady(design, kb);
  if (wait) return wait;
  const { usedL, capacityL, percent, method } = stocking(design, kb);
  if (percent >= LEAVE_ROOM_PERCENT) return "full";
  const kept = new Set(stockRows(design, kb).map((r) => r.species.id));
  /** The tank is big enough for these. */
  const sized = newcomers(assessments, kept).filter((a) => a.obstacle !== "size");
  const most = (obstructed: (a: Assessment) => boolean): boolean =>
    sized.filter(obstructed).length > sized.length / 2;
  const crowds = ({ species, group, obstacle }: Assessment): boolean =>
    obstacle === "room" ||
    (!obstacle &&
      ((usedL + litresEach(species, method) * group) * 100) / capacityL > LEAVE_ROOM_PERCENT);
  if (!sized.length) return "small";
  if (most((a) => a.obstacle === "water")) return "water";
  if (most(crowds)) return kept.size ? "full" : "small";
  return "other";
}
