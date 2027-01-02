import { advisorCopy as say } from "../../copy/advisor";
import { readingIssue } from "../../domain/compatibility";
import { waterLitres } from "../../domain/geometry";
import { listNames, lowerName, pluralName } from "../../domain/names";
import { animalsInside, readiness } from "../../domain/readings";
import { SMALL_CHANGE, toxinResponse, TOXINS } from "../../domain/toxins";
import { fmtVolume } from "../../domain/units";
import { citeArticles, leadWith, point, reason } from "../context";
import type { Context, Draft } from "../context";
import { findPassages } from "../retrieve";
import type { AdvisorAction, Reason, TestValues } from "../types";

const litresFor = ({ design }: Context, percent: number): number =>
  (waterLitres(design) * percent) / 100;

/** The volume of a water change, in the reader's units. */
export const changeVolume = (c: Context, percent: number): string =>
  fmtVolume(litresFor(c, percent), c.prefs);

export const planChange = (c: Context, percent: number): AdvisorAction => ({
  type: "water-change",
  percent,
  litres: Math.round(litresFor(c, percent)),
  label: say.actions.waterChange(percent, changeVolume(c, percent)),
});

export interface ToxinPlan {
  /** Water to change in one go, percent. */
  percent: number;
  /** Ammonia held harmless by acidic water. A large change would raise pH and turn it toxic. */
  trapped: boolean;
  /** What to do first, and what comes straight after it. */
  first: string;
  then: string | null;
}

/** What ammonia or nitrite in the water calls for today. Any trace counts, because both should be zero. */
export function toxinPlan(c: Context, test: TestValues): ToxinPlan {
  const { water } = c.design;
  const response = toxinResponse({
    ammonia: test.ammonia,
    nitrite: test.nitrite,
    ph: test.ph ?? water.ph,
    tempC: test.tempC ?? water.tempC,
  });
  const s = say.water;
  if (response?.trapped)
    return {
      percent: SMALL_CHANGE,
      trapped: true,
      first: s.bindFirst,
      then: s.smallChanges(SMALL_CHANGE, changeVolume(c, SMALL_CHANGE)),
    };
  const percent = response?.percent ?? 25;
  return {
    percent,
    trapped: false,
    first: s.changeNow(percent, changeVolume(c, percent)),
    then: null,
  };
}

/** Set when the last test of a running tank calls for a water change before anything else. */
export const waterFirst = (c: Context): ToxinPlan | null =>
  c.design.status === "running" && readiness(c.design, c.kb, c.now).state === "toxic"
    ? toxinPlan(c, c.test ?? {})
    : null;

/** "2 ppm ammonia and 0.25 ppm nitrite", from the last test. */
export const toxinsKnown = ({ test }: Context): string =>
  listNames(
    TOXINS.flatMap((toxin) =>
      test?.[toxin] ? [say.animals.toxin(toxin, String(test[toxin]))] : [],
    ),
  );

/** A recent reading other than ammonia and nitrite that has to be put right before any animal joins. */
export function poorWater(c: Context): { problem: string; detail: string } | null {
  const issue = readingIssue(c.design, c.kb, c.prefs, c.now);
  return issue && { problem: issue.title, detail: `${issue.detail} ${issue.fix}` };
}

/** The test that ends the start of a filter. The one with a dose of ammonia would kill animals that are in already. */
export const filterProof = ({ design }: Context): string =>
  say.cycle.proof(animalsInside(design) === "yes");

export interface Wait {
  problem: string;
  detail: string;
  /** Ammonia or nitrite shows, so no animal can go in whatever the answer is. */
  toxic: boolean;
  /** Set when the animals already in the tank need help first. */
  plan: ToxinPlan | null;
}

/** What keeps new animals waiting: a filter that is not ready, or a last test that needs attention. */
export function waitingFor(c: Context): Wait | null {
  const ready = readiness(c.design, c.kb, c.now);
  const poor = poorWater(c);
  if (ready.state === "toxic")
    return {
      problem: `${say.animals.toxins(say.animals.toxin(ready.toxin, String(ready.ppm)))}.`,
      detail: say.animals.toxinsDetail,
      toxic: true,
      plan: waterFirst(c),
    };
  if (ready.state === "cycling")
    return {
      problem: `${say.animals.cycling}.`,
      detail: filterProof(c),
      toxic: false,
      plan: null,
    };
  return poor && { problem: `${poor.problem}.`, detail: poor.detail, toxic: false, plan: null };
}

/** Set when the last test of a running tank is toxic: numbers and ideas come after the water. */
export const notToday = (c: Context): Wait | null => (waterFirst(c) ? waitingFor(c) : null);

/** The problem as it stands inside another sentence, without the full stop. */
const midProblem = ({ problem }: Wait): string => problem.slice(0, -1);

/** What to do before any animal goes in. Empty when nothing speaks against it now. `said` is the wait the headline names. */
export function holdReasons(c: Context, said: Wait | null = null): Reason[] {
  return holds(c).filter(({ text }) => !said || !text.includes(midProblem(said)));
}

function holds(c: Context): Reason[] {
  const s = say.animals;
  const ready = readiness(c.design, c.kb, c.now);
  const poor = poorWater(c);
  if (ready.state === "reading" && poor)
    return [reason(s.notYet(poor.problem), "warn"), reason(poor.detail)];
  if (ready.state === "untested") return [reason(s.testFirst(ready.missing), "note")];
  if (ready.state === "cycling") return [reason(s.notYet(s.cycling), "warn")];
  if (ready.state !== "toxic") return [];
  const plan = waterFirst(c);
  return [
    ...(plan ? [reason(plan.first, "warn")] : []),
    ...(plan?.then ? [reason(plan.then)] : []),
    reason(s.notYet(s.toxins(s.toxin(ready.toxin, String(ready.ppm)))), "warn"),
  ];
}

/** The plural name of an animal, or the plain name of a plant, for a record that sets a limit. */
export function nameOfRecord({ kb }: Pick<Context, "kb">, id: string): string {
  const animal = kb.speciesById.get(id);
  return animal ? pluralName(animal.name) : lowerName(kb.plantsById.get(id)?.name ?? id);
}

/** The sentences of an article that answer the question as it was asked, or as `ask` puts it. */
export function quote(
  c: Context,
  articles: readonly string[],
  points = 4,
  ask = c.q.text,
): Reason[] {
  const [found] = findPassages(c.kb, ask, { articles, limit: 1, points });
  return found ? found.points.map((text) => point(text)) : [];
}

/** An answer made only of what an article says. */
export function passage(
  c: Context,
  articles: readonly string[],
  followUps: readonly string[],
): Draft {
  const [found] = findPassages(c.kb, c.q.text, { articles, limit: 1, points: 5 });
  const { headline, rest } = leadWith(found?.article.summary ?? "");
  return {
    verdict: "info",
    headline,
    reasons: [rest, ...(found?.points ?? []).map((text) => point(text))],
    facts: found?.article.keyFacts,
    sources: citeArticles(c.kb, ...articles),
    followUps,
  };
}
