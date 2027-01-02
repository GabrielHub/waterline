import { mixCopy } from "../copy/compatibility";
import type { KbFacts } from "../data/kb";
import { checkTank, isCaution, newIssues, ruleOf } from "./compatibility";
import { animalsInside } from "./readings";
import type { Issue, Preferences, TankDesign, Watched } from "./types";
import { METRIC } from "./units";

export interface ToFix {
  /**
   * What a change would settle, most serious first: problems ("stop"), and cautions about the mix or a setting ("warn").
   */
  items: Issue[];
  /** The number that every page shows, always `items.length`. */
  count: number;
  /** Good to know about buying, care and handling, after the cautions that the owner watches. Not counted. */
  notes: Issue[];
  /** Ids of the notes that are watched. */
  watched: ReadonlySet<string>;
  /** The filter needs weeks before animals can live here. Nothing to fix, only to wait for, so not counted either. */
  wait: Issue | null;
}

/** The filter is not ready, which only time settles. */
const WAITING: ReadonlySet<string> = new Set(["cycle-plan", "not-cycled"]);
/** What may happen between animals and often does not. What is sure to go wrong is nothing to watch. */
const WATCHABLE: ReadonlySet<string> = new Set([
  "hybrids",
  "mistaken-rival",
  "nipping-slow",
  // Only the owner can tell whether the others are female.
  "one-male",
  "outfed",
  "predation",
  "pushy",
  "snail-risk",
  // Small fish in a tank that is small for them. One that is too small is a stop.
  "tank-size",
  "territory",
]);
export const canWatch = (issue: Issue): boolean =>
  issue.severity !== "stop" && WATCHABLE.has(ruleOf(issue));
const covers = (watched: Watched, issue: Issue): boolean =>
  !newIssues([watched], [issue], false).length;

/**
 * Sorts what `checkTank` found. For a page that has the issues already. What the owner watches is a note, until it
 * gets worse or another animal is part of it.
 */
export function sortIssues(issues: readonly Issue[], watching: readonly Watched[] = []): ToFix {
  const wait = issues.find((i) => WAITING.has(ruleOf(i))) ?? null;
  const watched = issues.filter((i) => canWatch(i) && watching.some((w) => covers(w, i)));
  const others = issues.filter((i) => i !== wait && !watched.includes(i));
  const cautions = others.filter(isCaution).map((i): Issue => ({ ...i, severity: "warn" }));
  const items = [...others.filter((i) => i.severity !== "note"), ...cautions];
  const notes = [
    ...watched.map((i): Issue => ({
      ...i,
      severity: "note",
      detail: `${mixCopy.watching} ${i.detail}`,
    })),
    ...others.filter((i) => i.severity === "note" && !isCaution(i)),
  ];
  return { items, count: items.length, notes, watched: new Set(watched.map((i) => i.id)), wait };
}

/** The one list behind "What to fix". Every page that lists or counts problems of a tank goes by it. */
export const toFix = (design: TankDesign, kb: KbFacts, prefs: Preferences = METRIC): ToFix =>
  sortIssues(checkTank(design, kb, prefs), design.watching);

/** The change behind "Keep and watch": the issue is a note from now on, as bad as it is today and no worse. */
export function keepAndWatch(design: TankDesign, kb: KbFacts, { id }: Issue): Partial<TankDesign> {
  // In the list a caution looks more serious than the check found it.
  const found = checkTank(design, kb).find((i) => i.id === id);
  if (!found) return {};
  return { watching: [...(design.watching ?? []), { id, severity: found.severity }] };
}

/** The way back: it counts again. */
export const stopWatching = (design: TankDesign, issue: Issue): Partial<TankDesign> => ({
  watching: design.watching?.filter((w) => !covers(w, issue)),
});

/**
 * Whether the mix fits and whether animals can be bought yet, in one line. Null when there is nothing to say: the tank
 * runs, or nothing is planned for it.
 */
export function mixLine(design: TankDesign, { count }: Pick<ToFix, "count">): string | null {
  if (design.status === "running" || !design.livestock.some((l) => l.count > 0)) return null;
  const later = animalsInside(design) === "yes" ? mixCopy.addNoMore : mixCopy.doNotBuy;
  return count ? later : `${mixCopy.fits} ${later}`;
}
