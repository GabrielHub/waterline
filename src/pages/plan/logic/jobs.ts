import { planCopy } from "../../../copy/plan";
import type { Task } from "../../../domain/schedule";
import { fmtDay } from "../shared/dates";

const copy = planCopy.jobs;
/** Jobs due within this many days are worth planning for. */
const SOON_DAYS = 7;

export type JobGroup = keyof typeof copy.groups;

/** `dated` is false for a tank without water, where nothing is due yet. */
export function groupOf({ everyDays, lastDone, dueIn }: Task, dated: boolean): JobGroup {
  if (everyDays === null && lastDone) return "done";
  if (dated && dueIn !== null) {
    if (dueIn <= 0) return "due";
    if (dueIn <= SOON_DAYS) return "soon";
  }
  return everyDays === null ? "once" : "regular";
}

/** Everything to do today, and what is late. */
export const dueJobs = (tasks: readonly Task[]): Task[] =>
  tasks.filter((task) => groupOf(task, true) === "due");

/** The next job with a date, for a day without any. Daily ones go without saying. */
export const nextJob = (tasks: readonly Task[]): Task | undefined =>
  tasks
    .filter(({ everyDays, dueIn }) => everyDays !== 1 && dueIn !== null && dueIn > 0)
    .sort((a, b) => (a.dueIn ?? 0) - (b.dueIn ?? 0))[0];

/** How long a job takes today, and how late it is, for a row that stands among the jobs of the day. */
export function todayText({ minutes, overdue, dueIn }: Task): string {
  const late = overdue && dueIn !== null ? copy.dueIn(dueIn) : null;
  return [late, minutes ? copy.minutes(minutes) : null].filter(Boolean).join(", ");
}

/** How often, how long, and what it goes back to: "Once, 21 min, from your test on 27 Dec". */
export function rhythmOf(task: Task): string {
  const parts = [task.frequency];
  // Leaving something out takes no time.
  if (task.minutes) parts.push(copy.minutes(task.minutes));
  if (task.basedOn) parts.push(copy.basedOn(fmtDay(task.basedOn)));
  if (task.lastDone) parts.push(copy.last(fmtDay(task.lastDone)));
  return parts.join(", ");
}
