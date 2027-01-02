import { dayNumber, dayStart, dayText } from "../../../domain/days";

/** The local calendar day of a moment, as a date field wants it: "2026-05-19". */
export function dayOf(iso: string): string {
  const day = dayNumber(iso);
  return Number.isNaN(day) ? "" : dayText(day);
}

/** Earlier dates are slips of the keyboard. A year passes through 0002, 0020 and 0202 while it is typed. */
export const FIRST_DAY = "1950-01-01";

/**
 * A moment on the chosen day: now for today, noon for any other. Null for a date that is unfinished, still to come or
 * before anyone's tank.
 */
export function fromDay(day: string, now = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < FIRST_DAY) return null;
  if (day === dayOf(now.toISOString())) return now.toISOString();
  const noon = new Date(`${day}T12:00:00`);
  return Number.isNaN(noon.getTime()) || noon > now ? null : noon.toISOString();
}

/** Noon of yesterday. */
export function dayBefore(now = new Date()): string {
  const noon = new Date(dayStart(dayNumber(now) - 1));
  noon.setHours(12);
  return noon.toISOString();
}

const withYear = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const thisYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "19 May 2026" */
export const fmtDate = (iso: string): string => withYear.format(new Date(iso));

/** "19 May", with the year when it is another one. */
export function fmtDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return (d.getFullYear() === now.getFullYear() ? thisYear : withYear).format(d);
}

const monthOnly = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

/** "May 2026" for "2026-05". */
export const fmtMonth = (month: string): string =>
  monthOnly.format(new Date(`${month}-01T12:00:00`));
