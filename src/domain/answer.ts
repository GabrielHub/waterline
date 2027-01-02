import { answerCopy as say } from "../copy/compatibility";
import type { KbFacts } from "../data/kb";
import type { Species } from "../data/schema";
import { judgeAdditions, mostThatFit } from "./additions";
import type { Verdict } from "./additions";
import { keepsHarem, pairIssues, ruleOf } from "./compatibility";
import { countName, pluralName, sentence } from "./names";
import { readiness } from "./readings";
import { mostKept, stocking } from "./stocking";
import { toFix } from "./toFix";
import type { Issue, Preferences, Severity, TankDesign } from "./types";
import { METRIC } from "./units";

/**
 * "wait": suits the tank, but no animal should go in now. "kept": already lives here, and nobody asked for more.
 * "maybe" is the caution mark. Only "yes" may show a green check, and only "no" a red cross.
 */
export type AnswerKind = Verdict | "wait" | "kept";

export interface AnimalAnswer {
  kind: AnswerKind;
  /** The answer in a few words: "Possible with care." */
  headline: string;
  /** The reason that lasts, in one sentence: "Bettas may chase cherry barbs." */
  reason: string | null;
  /** What only stands in the way for now, in one sentence: "Your water is not ready either." */
  forNow: string | null;
  /** All of it as one text. */
  text: string;
  /** How many a button should add: the number asked for, or what completes the group when that would be too few. */
  add: number;
  /** Everything behind the answer, with the lasting reasons first within each level of severity. */
  issues: Issue[];
  /** Stocking level in percent as it is, and with `add` more. */
  before: number;
  after: number;
}

/** Settled by a lid, a heater, another setting or other substrate. What is wrong between animals, or with the room, stays. */
const CHANGEABLE =
  /^(jumpers|no-heater|no-filter|oxygen|flow-.+|substrate-.+|soil-hard-fish|needs-land|temp-(low|high)|water-(soft|hard)-.+)$/;
const RANK: Record<Severity, number> = { stop: 0, warn: 1, note: 2 };
const lastingFirst = (a: Issue, b: Issue): number =>
  RANK[a.severity] - RANK[b.severity] ||
  Number(CHANGEABLE.test(ruleOf(a))) - Number(CHANGEABLE.test(ruleOf(b)));

/** Whether a second one would be attacked, however much room there is. */
export const livesAlone = (species: Species, design: TankDesign): boolean =>
  species.minGroup === 1 &&
  pairIssues(species, species, design).some(({ severity }) => severity !== "note");

const keptOf = ({ livestock }: TankDesign, { id }: Species): number =>
  livestock.find((l) => l.speciesId === id)?.count ?? 0;

/** The number to ask about first: what completes the group, one more of a full one, and none of a fish that lives alone. */
export function firstCount(species: Species, design: TankDesign): number {
  const kept = keptOf(design, species);
  if (kept > 0 && livesAlone(species, design)) return 0;
  return Math.max(1, species.minGroup - kept);
}

const join = (...parts: (string | null)[]): string => parts.filter(Boolean).join(" ");

/** The animals that are in the tank, when no more are asked for. */
function aboutKept(
  design: TankDesign,
  kb: KbFacts,
  species: Species,
  prefs: Preferences,
): AnimalAnswer {
  const kept = keptOf(design, species);
  const missing = species.minGroup - kept;
  const issues = toFix(design, kb, prefs)
    .items.filter((i) => i.speciesIds.includes(species.id))
    .sort(lastingFirst);
  const headline = livesAlone(species, design)
    ? keepsHarem(species)
      ? say.keepOneMale
      : say.keepOne
    : missing > 0
      ? say.keptAdd(missing)
      : say.kept;
  const reason = issues.length ? `${issues[0].title}.` : null;
  const { percent } = stocking(design, kb, prefs);
  return {
    kind: "kept",
    headline,
    reason,
    forNow: null,
    text: join(headline, reason),
    add: Math.max(0, missing),
    issues,
    before: percent,
    after: percent,
  };
}

/** Why no animal should go in now, or null. */
function waiting(design: TankDesign, kb: KbFacts, either: boolean, now: Date): string | null {
  const { state } = readiness(design, kb, now);
  const { toxic, reading, cycling, untested } = either ? say.either : say.first;
  return { toxic, reading, cycling, untested, planned: null, ready: null }[state];
}

/**
 * The one answer about an animal and a tank, for the list of animals, the library, the ask page and the setup alike.
 * With a count of 0 it speaks about the ones that already live here.
 */
export function answerFor(
  design: TankDesign,
  kb: KbFacts,
  species: Species,
  count: number,
  prefs: Preferences = METRIC,
  now = new Date(),
): AnimalAnswer {
  const kept = keptOf(design, species);
  if (count <= 0 && kept > 0) return aboutKept(design, kb, species, prefs);
  const asked = Math.max(1, count);
  const missing = species.minGroup - kept;
  // Too few of a shoaling animal is no answer to give. The full group is judged, and the answer names it.
  const add = Math.max(asked, missing);
  const judged = judgeAdditions(design, kb, [{ speciesId: species.id, count: add }], prefs);
  const { verdict, full, percent, before, water } = judged;
  const issues = judged.issues.toSorted(lastingFirst);
  const found = issues.find((i) => i.severity !== "note");
  const base = { add, before, after: percent, issues: water ? [...issues, water] : issues };
  const animals = sentence(pluralName(species.name));

  if (verdict === "no") {
    const overfull = full && found?.severity !== "stop";
    const most = overfull
      ? mostThatFit(design, kb, species, { upTo: Math.max(0, add - 1), prefs })
      : 0;
    const reason = overfull
      ? join(
          say.overfull(countName(species, add), Math.round(percent)),
          most > 0 ? say.mostFit(most) : null,
        )
      : `${found?.title}.`;
    const forNow = waiting(design, kb, true, now);
    return {
      ...base,
      kind: "no",
      headline: say.no,
      reason,
      forNow,
      text: join(say.no, reason, forNow),
    };
  }

  const group = add > asked ? say.group(animals, species.minGroup) : null;
  const most = mostKept(design, species);
  const caution = found
    ? join(`${found.title}.`, kept + add > most ? say.noMoreThan(most) : null)
    : null;
  const forNow = waiting(design, kb, false, now);
  if (water && !found)
    return {
      ...base,
      kind: "wait",
      headline: say.notYet,
      reason: group,
      forNow,
      text: join(say.notYet, forNow, group),
    };
  const headline = found ? say.maybe : group ? say.yesBut(add) : say.yes(add);
  const reason = found && group ? join(caution, say.addGroup(add), group) : (caution ?? group);
  return {
    ...base,
    kind: found || group ? "maybe" : "yes",
    headline,
    reason,
    forNow,
    text: join(headline, reason, forNow),
  };
}
