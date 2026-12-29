/** Calendar days in the reader's own time zone. Jobs and tests go by days, never by hours. */

const DAY_MS = 86_400_000;
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The calendar day of a moment as a whole number. Days are counted on this scale rather than in hours, because a day
 * with a time change has 23 or 25 of them. NaN for text that holds no date.
 */
export function dayNumber(at: string | Date): number {
  // "2026-06-01" already names a day. Read as a moment, it would be the evening before in America.
  if (typeof at === "string" && DAY_ONLY.test(at)) return Date.parse(at) / DAY_MS;
  const d = new Date(at);
  // Date.UTC would take the years 0 to 99 for 1900 to 1999.
  return new Date(0).setUTCFullYear(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS;
}

/** "2026-05-19" for a day number. */
export const dayText = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** The moment that day begins where the reader is. */
export function dayStart(day: number): Date {
  const d = new Date(day * DAY_MS);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** Calendar days between a moment and now. Negative when it is still to come. */
export const daysSince = (at: string, now = new Date()): number => dayNumber(now) - dayNumber(at);

/** Milliseconds until the next local midnight. */
export const untilTomorrow = (now = new Date()): number =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
