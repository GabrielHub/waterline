import type { Task } from "../../../domain/schedule";
import type { NextStep } from "../logic/next";

/** Everything there is to do. The steps tell all jobs of a day in one line, but each of them is work of its own. */
export function toDoCount(
  steps: readonly Pick<NextStep, "place">[],
  tasks: readonly Pick<Task, "overdue" | "dueIn">[] | null,
): number {
  if (!tasks) return steps.length;
  const jobs = tasks.filter((t) => t.overdue || t.dueIn === 0).length;
  return steps.filter((s) => s.place !== "jobs").length + jobs;
}
