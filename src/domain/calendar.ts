/** The jobs of a tank as a calendar file (RFC 5545) that phones and computers can open. */
import type { Kb } from "../data/kb";
import { dayNumber, dayText } from "./days";
import { ADD_ANIMALS_JOB } from "./readings";
import { schedule } from "./schedule";
import type { Task } from "./schedule";
import type { Preferences, TankDesign } from "./types";

/** Lines may hold this many octets, without the line break. */
const LINE_OCTETS = 75;
/** Jobs of a filter that is starting up end with it. Without a date for that, they are not written down for longer. */
const LONGEST_START_DAYS = 56;
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
/** When a phone may ring for a job that is not daily. */
const REMIND_AT = "PT9H";

const escaped = (text: string): string =>
  text
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");

/** Long lines go on after a break and a space. A break never falls inside a character. */
function folded(line: string): string {
  const encoder = new TextEncoder();
  let out = "";
  let used = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (used + size > LINE_OCTETS) {
      out += "\r\n ";
      used = 1;
    }
    out += character;
    used += size;
  }
  return out;
}

const dateOf = (day: number): string => dayText(day).replaceAll("-", "");
const momentOf = (at: Date): string => `${at.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
/** Day 0 was a Thursday. */
const weekdayOf = (day: number): string => WEEKDAYS[(((day + 4) % 7) + 7) % 7];

/** How a job comes back, or null for one that does not. */
function ruleOf({ everyDays, basedOn }: Task, day: number, last: number | null): string | null {
  // What a test asks for is over with the next good one.
  if (everyDays === null || basedOn) return null;
  const until = last === null ? "" : `;UNTIL=${dateOf(last)}`;
  if (everyDays === 3.5) return `FREQ=WEEKLY;BYDAY=${weekdayOf(day)},${weekdayOf(day + 3)}${until}`;
  const days = Math.max(1, Math.round(everyDays));
  return days % 7 === 0
    ? `FREQ=WEEKLY;INTERVAL=${days / 7}${until}`
    : `FREQ=DAILY;INTERVAL=${days}${until}`;
}

/** The last day on which a job of a filter that is starting up makes sense, or null for jobs that go on. */
function lastDayOf({ id }: Task, design: TankDesign, tasks: readonly Task[], today: number) {
  const starting = id.startsWith("cycle-") || id === "water-change";
  if (design.status !== "cycling" || !starting) return null;
  // Ammonia in a tank with animals would kill them, so these never run on past the day they arrive.
  const ends = tasks.flatMap((t) =>
    t.due && (t.id === "setup-flush" || t.id.startsWith(ADD_ANIMALS_JOB)) ? [dayNumber(t.due)] : [],
  );
  return ends.length ? Math.min(...ends) - 1 : today + LONGEST_START_DAYS;
}

/**
 * An .ics file. Its events keep their ids, so importing it again updates them instead of adding them twice. Empty while
 * no job has a date, as in a tank that is only a plan.
 */
export function calendarFile(design: TankDesign, kb: Kb, prefs: Preferences, now: Date): string {
  const tasks = schedule(design, kb, { now, prefs });
  const today = dayNumber(now);
  const events = tasks.flatMap((task): string[][] => {
    if (task.due === null) return [];
    // A late job waits for today.
    const day = Math.max(today, dayNumber(task.due));
    const last = lastDayOf(task, design, tasks, today);
    if (last !== null && last < day) return [];
    const rule = ruleOf(task, day, last);
    return [
      [
        "BEGIN:VEVENT",
        `UID:${design.id}-${task.id}@waterline`,
        `DTSTAMP:${momentOf(now)}`,
        // A later file counts as the newer version of the same event.
        `SEQUENCE:${Math.floor(now.getTime() / 60_000)}`,
        `DTSTART;VALUE=DATE:${dateOf(day)}`,
        `DTEND;VALUE=DATE:${dateOf(day + 1)}`,
        ...(rule ? [`RRULE:${rule}`] : []),
        `SUMMARY:${escaped(`${design.name}: ${task.title}`)}`,
        `DESCRIPTION:${escaped(task.why)}`,
        "TRANSP:TRANSPARENT",
        ...(task.everyDays === 1
          ? []
          : [
              "BEGIN:VALARM",
              "ACTION:DISPLAY",
              `DESCRIPTION:${escaped(task.title)}`,
              `TRIGGER:${REMIND_AT}`,
              "END:VALARM",
            ]),
        "END:VEVENT",
      ],
    ];
  });
  if (!events.length) return "";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Waterline//Tank jobs//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escaped(design.name)}`,
    ...events.flat(),
    "END:VCALENDAR",
  ]
    .map((line) => `${folded(line)}\r\n`)
    .join("");
}
