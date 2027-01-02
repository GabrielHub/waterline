import type { KbFacts } from "../data/kb";
import type { Species } from "../data/schema";
import {
  checkTank,
  isCaution,
  newIssues,
  pairIssues,
  readingIssue,
  ruleOf,
  withAdditions,
} from "./compatibility";
import type { Addition } from "./compatibility";
import { mostKept, stocking } from "./stocking";
import type { StockingBand } from "./stocking";
import type { Issue, Livestock, Preferences, Severity, TankDesign } from "./types";
import { METRIC } from "./units";

/** Up to here a tank is easy to keep: the top of the band called comfortable. */
export const EASY_PERCENT = 70;
/** More than this and there is no margin left for a missed water change. */
export const COMFORT_PERCENT = 90;
/** Rounding and the spread of adult sizes make anything closer to a limit than this meaningless. */
const ROUNDING = 0.5;
export const FULL_PERCENT = 100 + ROUNDING;
/** Counting stops here. A result this high means at least this many. */
export const MOST_TRIED = 60;

const RANK: Record<Severity, number> = { stop: 0, warn: 1, note: 2 };
const bySeverity = (a: Issue, b: Issue): number => RANK[a.severity] - RANK[b.severity];

/** Problems that a different number of the same animal would solve. */
const NUMBER_RULES: ReadonlySet<string> = new Set([
  "group-size",
  "conspecific",
  "one-male",
  "pair-room",
  "male-ratio",
]);
const isAboutNumber = (issue: Issue): boolean => NUMBER_RULES.has(ruleOf(issue));

/** Problems of the tank as a whole that every extra animal adds to. */
const GROWS_WITH_STOCK: ReadonlySet<string> = new Set(["no-filter"]);

/** Animals that someone does not have yet are judged more strictly: a caution is said before they buy. */
const weighed = (issue: Issue): Issue =>
  isCaution(issue) ? { ...issue, severity: "warn" } : issue;

const speciesIn = (additions: readonly Addition[]): Set<string> =>
  new Set(additions.flatMap((a) => ("speciesId" in a && a.count > 0 ? [a.speciesId] : [])));

export type Verdict = "yes" | "maybe" | "no";

export interface Judgement {
  /** The tank with the additions in it. */
  after: TankDesign;
  /** Stocking level without and with them, percent. */
  before: number;
  percent: number;
  band: StockingBand;
  full: boolean;
  /** Whether the additions suit the tank. Whether its water is ready for them is up to `water`. */
  verdict: Verdict;
  /**
   * What they bring, and the known problems that also meet them, worst first. Notes are included. The stocking level
   * and the state of the filter are left out, because `percent` and `water` give those.
   */
  issues: Issue[];
  /** Why no animal should go in yet, whichever it is: a reading that needs attention, or a filter that is still new. */
  water?: Issue;
}

function judgeFrom(
  design: TankDesign,
  kb: KbFacts,
  additions: readonly Addition[],
  prefs: Preferences,
  known: readonly Issue[],
): Judgement {
  const added = speciesIn(additions);
  const after = withAdditions(design, additions);
  // The newcomers can still stay in the shop, so the advice about them is not the advice for animals that live here.
  const now = checkTank(after, kb, prefs, design);
  const fresh = newIssues(known, now, added.size > 0);
  const isFresh = new Set(fresh.map((i) => i.id));
  // What already harms the ones in the tank would harm the new ones too.
  const resident = new Set(
    design.livestock.filter((l) => l.count > 0 && added.has(l.speciesId)).map((l) => l.speciesId),
  );
  const meetsThem = (i: Issue): boolean =>
    i.speciesIds.some((id) => resident.has(id)) ||
    (added.size > 0 && GROWS_WITH_STOCK.has(ruleOf(i)));
  const old = now.filter((i) => i.severity !== "note" && !isFresh.has(i.id) && meetsThem(i));
  const issues = [...fresh, ...old]
    .filter((i) => i.topic !== "bioload" && i.topic !== "cycle")
    .map(weighed)
    .sort(bySeverity);

  const { percent, band } = stocking(after, kb, prefs);
  const full = added.size > 0 && percent > FULL_PERCENT;
  const worst = issues[0]?.severity ?? "note";
  const water = added.size
    ? (now.find((i) => i.topic === "cycle" && i.severity !== "note") ??
      readingIssue(after, kb, prefs))
    : null;
  return {
    after,
    before: stocking(design, kb, prefs).percent,
    percent,
    band,
    full,
    verdict: worst === "stop" || full ? "no" : worst === "warn" ? "maybe" : "yes",
    issues,
    ...(water ? { water } : {}),
  };
}

/**
 * What animals or plants would do to the tank. Every page that answers "can I add these", and the advisor, should go
 * by this, so that they never disagree.
 */
export const judgeAdditions = (
  design: TankDesign,
  kb: KbFacts,
  additions: readonly Addition[],
  prefs: Preferences = METRIC,
): Judgement => judgeFrom(design, kb, additions, prefs, checkTank(design, kb, prefs));

/** Whether two animals can live side by side: no problem between them, and no caution either. */
export const getAlong = (a: Species, b: Species, design: TankDesign): boolean =>
  !pairIssues(a, b, design).some((i) => i.severity !== "note" || isCaution(i));

export interface TogetherOptions {
  /** How many kinds to choose. */
  limit?: number;
  /** Stocking level to stay within, percent. */
  percent?: number;
  prefs?: Preferences;
}

/**
 * Animals to suggest as company for each other: the first of the candidates that get a plain yes here, with the ones
 * chosen before them already in the tank. One kind per group of relatives, so that they differ.
 */
export function goodTogether(
  design: TankDesign,
  kb: KbFacts,
  candidates: readonly Livestock[],
  { limit = 3, percent = EASY_PERCENT, prefs = METRIC }: TogetherOptions = {},
): Livestock[] {
  const groupOf = (l: Livestock): string | undefined => kb.speciesById.get(l.speciesId)?.group;
  const groups = new Set(design.livestock.map(groupOf));
  const chosen: Livestock[] = [];
  let tank = design;
  let known = checkTank(tank, kb, prefs);
  for (const row of candidates) {
    if (chosen.length >= limit) break;
    const group = groupOf(row);
    if (!group || groups.has(group)) continue;
    // The level is quick to know, and rules out most of what does not fit.
    if (stocking(withAdditions(tank, [row]), kb, prefs).percent > percent) continue;
    const { verdict, after } = judgeFrom(tank, kb, [row], prefs, known);
    if (verdict !== "yes") continue;
    chosen.push(row);
    groups.add(group);
    tank = after;
    known = checkTank(tank, kb, prefs);
  }
  return chosen;
}

/** The verdict for today: a yes has to wait while the water is not ready. */
export const verdictToday = ({ verdict, water }: Judgement): Verdict =>
  water && verdict === "yes" ? "maybe" : verdict;

export interface MostOptions {
  /** Stocking level to stay within, percent. */
  percent?: number;
  upTo?: number;
  prefs?: Preferences;
}

/**
 * The largest number that stays within the limit and brings no serious problem, nor one that its size causes. Zero when
 * that would leave the group too small.
 */
export function mostThatFit(
  design: TankDesign,
  kb: KbFacts,
  species: Species,
  { percent = 100, upTo = MOST_TRIED, prefs = METRIC }: MostOptions = {},
): number {
  const limit = percent + ROUNDING;
  const adding = (count: number): Addition[] => [{ speciesId: species.id, count }];
  const level = (count: number): number =>
    stocking(withAdditions(design, adding(count)), kb, prefs).percent;
  const known = checkTank(design, kb, prefs);
  const kept = design.livestock.find((l) => l.speciesId === species.id)?.count ?? 0;
  const least = Math.max(1, species.minGroup - kept);
  // Group rules make small numbers fail and large ones pass, so the search starts from the top.
  const most = Math.min(upTo, mostKept(design, species) - kept);
  for (let n = Math.floor(most); n >= least; n -= 1) {
    if (level(n) > limit) continue;
    const { issues } = judgeFrom(design, kb, adding(n), prefs, known);
    if (!issues.some((i) => i.severity === "stop" || (i.severity === "warn" && isAboutNumber(i))))
      return n;
  }
  return 0;
}
