import { diaryCopy } from "../../../copy/diary";
import type { DiaryMonth } from "../../../domain/diary";
import { ADD_ANIMALS_JOB } from "../../../domain/readings";

/** What was done, for a job by its id in the schedule. */
export function jobDone(id: string): string {
  if (id.startsWith(ADD_ANIMALS_JOB))
    return diaryCopy.animalsAdded(id.slice(ADD_ANIMALS_JOB.length));
  return Object.hasOwn(diaryCopy.jobs, id) ? diaryCopy.jobs[id] : diaryCopy.otherJob;
}

/** So many entries are enough at first. Months stay whole, so there can be more. */
const ENOUGH = 12;

/** The newest months, and those that are folded away. */
export function splitMonths(months: readonly DiaryMonth[]): {
  recent: readonly DiaryMonth[];
  older: readonly DiaryMonth[];
} {
  let shown = 0;
  const cut = months.findIndex(({ entries }) => (shown += entries.length) >= ENOUGH) + 1;
  return cut
    ? { recent: months.slice(0, cut), older: months.slice(cut) }
    : { recent: months, older: [] };
}
