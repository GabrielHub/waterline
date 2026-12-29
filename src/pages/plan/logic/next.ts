import { planCopy } from "../../../copy/plan";
import type { BudgetResult, BudgetTotal } from "../../../domain/budget";
import { daysSince } from "../../../domain/days";
import type { Task } from "../../../domain/schedule";
import type { Issue, Preferences, TankDesign } from "../../../domain/types";
import type { Kb } from "../../../data";
import { fixesFor } from "../../stock/logic/fixes";
import type { Fix } from "../../stock/logic/fixes";
import { fmtMoney, fmtMoneyRange } from "../../../domain/units";
import { conflicts, partOf, placeOf, RANK } from "./conflicts";
import type { Place } from "./places";
import type { Part, SizingCheck } from "./sizing";
import { byGravity } from "./water";
import type { Health, Reading } from "./water";

export interface NextStep {
  id: string;
  health: Exclude<Health, "good">;
  title: string;
  /** What to do about it. */
  detail: string;
  /** Where to do something about it. */
  place: Place;
  /** The conflict behind it. */
  issue?: Issue;
}

/** What the parts of the plan found. */
export interface Findings {
  issues: readonly Issue[];
  rows: readonly Reading[];
  checks: Readonly<Record<Part, SizingCheck>>;
  /** Null while the tank has no work: a plan holds no water, and nobody looks after the sample tank. */
  tasks: readonly Task[] | null;
  setup: Pick<BudgetTotal, "over" | "limit">;
  /** What is still to be bought before the first animals. Null for the sample tank and for one that is filled. */
  buying: { price: BudgetResult["beforeAnimals"]; tank: boolean } | null;
}

const copy = planCopy.overview;
/** Water in a running tank changes too much for an older test to mean anything. */
const TEST_IS_OLD_DAYS = 21;

const bySeverity = (steps: readonly NextStep[]): NextStep[] =>
  steps.toSorted((a, b) => RANK[a.health] - RANK[b.health]);

/** One sentence each, since titles can hold commas of their own. */
const titles = (tasks: readonly Task[]): string => tasks.map((t) => `${t.title}.`).join(" ");

function waterSteps(rows: readonly Reading[]): (NextStep & Pick<Reading, "measure">)[] {
  return byGravity(rows).flatMap(({ measure, health, headline, action }) =>
    (health === "stop" || health === "warn") && headline && action
      ? [{ id: measure, measure, health, title: headline, detail: action, place: "water" }]
      : [],
  );
}

const conflictStep = (issue: Issue): NextStep => ({
  id: issue.id,
  health: issue.severity,
  title: issue.title,
  detail: issue.fix ?? issue.detail,
  place: placeOf(issue),
  issue,
});

/**
 * The change that settles a step at once, where the plan itself has the setting for it. Which animals stay is decided
 * on their own page.
 */
export const fixFor = (
  { issue, place }: NextStep,
  design: TankDesign,
  kb: Kb,
  prefs: Preferences,
): Fix | undefined =>
  issue && (place === "equipment" || place === "ground")
    ? fixesFor(issue, design, kb, prefs, 1)[0]
    : undefined;

function jobSteps(tasks: readonly Task[]): NextStep[] {
  const late = tasks.filter((t) => t.overdue);
  const today = tasks.filter((t) => t.dueIn === 0);
  const steps: NextStep[] = [];
  if (late.length)
    steps.push({
      id: "overdue",
      health: "warn",
      title: copy.overdue(late.length),
      detail: titles(late),
      place: "jobs",
    });
  if (today.length)
    steps.push({
      id: "today",
      health: "note",
      title: copy.dueToday(today.length),
      detail: titles(today),
      place: "jobs",
    });
  return steps;
}

function testStep(rows: readonly Reading[], now: Date): NextStep[] {
  const newest = rows
    .flatMap((r) => (r.at ? [r.at] : []))
    .sort()
    .at(-1);
  const step = { health: "note", place: "water" } as const;
  if (newest === undefined)
    return [{ ...step, id: "no-test", title: copy.neverTested, detail: copy.neverTestedDetail }];
  const days = daysSince(newest, now);
  return days > TEST_IS_OLD_DAYS
    ? [{ ...step, id: "old-test", title: copy.testOld(days), detail: copy.testOldDetail }]
    : [];
}

/** The way from a plan to a tank that is ready for animals. */
function startSteps({ price, tank }: NonNullable<Findings["buying"]>): NextStep[] {
  const { buy, buyRest, buyDetail, fill, fillDetail } = copy.start;
  const step = { health: "note" } as const;
  const steps: NextStep[] = [
    { ...step, id: "fill", title: fill, detail: fillDetail, place: "jobs" },
  ];
  if (price.high > 0)
    steps.unshift({
      ...step,
      id: "buy",
      title: tank ? buy : buyRest,
      detail: buyDetail(fmtMoneyRange(price.low, price.high)),
      place: "costs",
    });
  return steps;
}

/**
 * What matters today, each with the place that deals with it. First everything that is wrong with the tank, most
 * serious first, and then the routine work. What a tank that is only planned still needs comes before mere notes.
 */
export function nextSteps(
  design: TankDesign,
  { issues, rows, checks, tasks, setup, buying }: Findings,
  now = new Date(),
): NextStep[] {
  const water = waterSteps(rows);
  const clashes = conflicts(issues, checks, new Set(water.map((s) => s.measure)));
  const told = new Set(clashes.map(partOf));
  const problems: NextStep[] = [
    // One water change can answer several readings.
    ...water.filter((s, i) => water.findIndex((other) => other.detail === s.detail) === i),
    ...clashes.map(conflictStep),
    ...Object.values(checks).flatMap(({ part, health, text }): NextStep[] =>
      health === "warn" && !told.has(part)
        ? [
            {
              id: part,
              health,
              title:
                part === "filter" && design.equipment.filterType === "none"
                  ? copy.noFilter
                  : copy.check(planCopy.equipment[part].toLowerCase()),
              detail: text,
              place: "equipment",
            },
          ]
        : [],
    ),
  ];
  if (design.status === "planning" && setup.over > 0)
    problems.push({
      id: "budget",
      health: "warn",
      title: copy.overBudget,
      detail: copy.overBudgetDetail(fmtMoney(setup.over), fmtMoney(setup.limit)),
      place: "costs",
    });
  const routine = tasks ? [...jobSteps(tasks), ...testStep(rows, now)] : [];
  const isNote = (s: NextStep) => s.health === "note";
  return [
    ...bySeverity(problems.filter((s) => !isNote(s))),
    ...(buying ? startSteps(buying) : []),
    ...problems.filter(isNote),
    ...bySeverity(routine),
  ];
}
