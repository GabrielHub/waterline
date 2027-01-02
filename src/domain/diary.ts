import { dayNumber, dayText } from "./days";
import type { DiaryNote, TankDesign, WaterTest } from "./types";

/** One line of the timeline: a note, a water test, or the last time a job was done. */
export type DiaryEntry =
  | { type: "note"; id: string; at: string; note: DiaryNote }
  | { type: "test"; id: string; at: string; test: WaterTest }
  /** `job` is the id of the task in the schedule. The tank keeps only the last date of each. */
  | { type: "job"; id: string; at: string; job: string };

/** Everything that is saved about the past of a tank, newest first. What has no proper date has no place in it. */
export function timeline({
  tests,
  tasksDone,
  diary = [],
}: Pick<TankDesign, "tests" | "tasksDone" | "diary">): DiaryEntry[] {
  const entries: DiaryEntry[] = [
    ...diary.map((note) => ({ type: "note" as const, id: `note:${note.id}`, at: note.at, note })),
    ...tests.map((test) => ({ type: "test" as const, id: `test:${test.id}`, at: test.at, test })),
    ...Object.entries(tasksDone).map(([job, at]) => ({
      type: "job" as const,
      id: `job:${job}`,
      at,
      job,
    })),
  ];
  // By day first: "2026-06-01" names a day and no hour, and would count as the evening before in America.
  return entries
    .filter(({ at }) => Number.isFinite(dayNumber(at)))
    .sort((a, b) => dayNumber(b.at) - dayNumber(a.at) || Date.parse(b.at) - Date.parse(a.at));
}

export interface DiaryMonth {
  /** "2026-05" */
  month: string;
  entries: DiaryEntry[];
}

/** The same in months, for the reader's calendar. */
export function byMonth(entries: readonly DiaryEntry[]): DiaryMonth[] {
  const months: DiaryMonth[] = [];
  for (const entry of entries) {
    const month = dayText(dayNumber(entry.at)).slice(0, 7);
    const last = months.at(-1);
    if (last?.month === month) last.entries.push(entry);
    else months.push({ month, entries: [entry] });
  }
  return months;
}

type Diary = Pick<TankDesign, "diary">;

/** What changes when a note is saved, also over an older version of itself. */
export const withNote = ({ diary = [] }: Diary, note: DiaryNote): Required<Diary> => ({
  diary: diary.some(({ id }) => id === note.id)
    ? diary.map((old) => (old.id === note.id ? note : old))
    : [...diary, note],
});

export const withoutNote = ({ diary = [] }: Diary, id: string): Required<Diary> => ({
  diary: diary.filter((note) => note.id !== id),
});
