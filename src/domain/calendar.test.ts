import { describe, expect, test } from "vite-plus/test";
import { calendarFile } from "./calendar";
import { dayNumber } from "./days";
import { fixtureKb, runningTank } from "./planning.fixtures";
import { schedule } from "./schedule";
import type { TankDesign } from "./types";
import { METRIC } from "./units";

const kb = fixtureKb();
/** A Monday morning where the reader is. */
const now = new Date("2026-06-15T09:30:00");
const DAY_MS = 86_400_000;

/** Every new design gets an id of its own, and these are all the same tank. */
const tank = (over: Partial<TankDesign> = {}): TankDesign => runningTank({ id: "tank-1", ...over });
const file = (over: Partial<TankDesign> = {}): string => calendarFile(tank(over), kb, METRIC, now);
const tasksOf = (over: Partial<TankDesign> = {}) => schedule(tank(over), kb, { now });

type Fields = Record<string, string>;
/** Reads a file as a calendar app does: joins the folded lines, and takes the events apart. */
function read(text: string): { head: Fields; events: Fields[] } {
  const lines = text.replaceAll("\r\n ", "").split("\r\n");
  expect(lines.pop()).toBe("");
  const head: Fields = {};
  const events: Fields[] = [];
  const inside: string[] = [];
  for (const line of lines) {
    const at = line.indexOf(":");
    const [name, value] = [line.slice(0, at), line.slice(at + 1)];
    if (name === "BEGIN") {
      inside.push(value);
      if (value === "VEVENT") events.push({});
    } else if (name === "END") expect(inside.pop()).toBe(value);
    else if (inside.at(-1) === "VEVENT") {
      const event = events[events.length - 1];
      expect(event).not.toHaveProperty([name]);
      event[name] = value;
    } else if (inside.at(-1) === "VCALENDAR") head[name] = value;
  }
  expect(inside).toEqual([]);
  return { head, events };
}
const plain = (text: string): string =>
  text.replace(/\\(.)/g, (_, c: string) => (c === "n" ? "\n" : c));
const idOf = (event: Fields): string =>
  event.UID.slice(tank().id.length + 1).replace("@waterline", "");
const dayOf = (date: string): number =>
  dayNumber(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`);

/** The days on which an event falls within the first `days` days, by the rules for FREQ, INTERVAL, BYDAY and UNTIL. */
function daysOf(event: Fields, days: number): number[] {
  const start = dayOf(event["DTSTART;VALUE=DATE"]);
  if (!event.RRULE) return [0];
  const rule = Object.fromEntries(event.RRULE.split(";").map((p) => p.split("=")));
  const every = Number(rule.INTERVAL ?? 1);
  const names = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const weekday = (day: number): string => names[new Date(day * DAY_MS).getUTCDay()];
  const on = rule.BYDAY?.split(",") ?? [weekday(start)];
  return Array.from({ length: days }, (_, i) => i).filter(
    (i) =>
      (!rule.UNTIL || start + i <= dayOf(rule.UNTIL)) &&
      (rule.FREQ === "DAILY"
        ? i % every === 0
        : on.includes(weekday(start + i)) && (every === 1 || i % (7 * every) === 0)),
  );
}

describe("the calendar file", () => {
  test("has every job with a date, on its day, with its words", () => {
    const { head, events } = read(file());
    expect(head).toMatchObject({ VERSION: "2.0", METHOD: "PUBLISH" });
    expect(head.PRODID).toBeTruthy();
    const dated = tasksOf().filter((t) => t.due !== null);
    expect(dated.length).toBeGreaterThan(5);
    expect(events.map(idOf)).toEqual(dated.map((t) => t.id));
    events.forEach((event, i) => {
      const { title, why, due } = dated[i];
      expect(plain(event.SUMMARY)).toBe(`${tank().name}: ${title}`);
      expect(plain(event.DESCRIPTION)).toBe(why);
      const start = dayOf(event["DTSTART;VALUE=DATE"]);
      expect(start).toBe(Math.max(dayNumber(now), dayNumber(due ?? "")));
      expect(dayOf(event["DTEND;VALUE=DATE"])).toBe(start + 1);
      expect(event.DTSTAMP).toMatch(/^\d{8}T\d{6}Z$/);
    });
  });

  test("repeats a job as often as the schedule does", () => {
    const tasks = tasksOf();
    for (const event of read(file()).events) {
      const every = tasks.find((t) => t.id === idOf(event))?.everyDays;
      if (!every) expect(event.RRULE).toBeUndefined();
      else
        expect(daysOf(event, every * 4 + 1), event.RRULE).toEqual(
          [0, 1, 2, 3, 4].map((n) => n * every),
        );
    }
  });

  test("puts a job that comes twice a week on two weekdays", () => {
    const twice = { equipment: { ...runningTank().equipment, filterType: "sponge" as const } };
    const busy = { ...twice, livestock: [{ speciesId: "cardinal-tetra", count: 160 }] };
    expect(tasksOf(busy).find((t) => t.id === "water-change")?.everyDays).toBe(3.5);
    const event = read(file(busy)).events.find((e) => idOf(e) === "water-change");
    if (!event) throw new Error("No water change");
    expect(event.RRULE).toMatch(/^FREQ=WEEKLY;BYDAY=/);
    expect(daysOf(event, 15)).toEqual([0, 3, 7, 10, 14]);
  });

  test("keeps the id of an event when the file is made again", () => {
    const later = calendarFile(tank(), kb, METRIC, new Date("2026-06-22T09:30:00"));
    const [a, b] = [read(file()).events, read(later).events];
    expect(b.map((e) => e.UID)).toEqual(a.map((e) => e.UID));
    expect(new Set(a.map((e) => e.UID)).size).toBe(a.length);
    expect(Number(b[0].SEQUENCE)).toBeGreaterThan(Number(a[0].SEQUENCE));
    expect(read(file({ id: "another" })).events[0].UID).not.toBe(a[0].UID);
  });

  test("escapes what has a meaning in the format, and folds lines without cutting a letter", () => {
    const name = `Søren's tank; "big", 90 × 45\\45\nBEGIN:VEVENT ${"🐟 è".repeat(30)}`;
    const text = file({ name });
    for (const line of text.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
      expect(line).not.toMatch(/[\r\n]/);
      // Half a fish would not survive the trip to bytes and back.
      expect(new TextDecoder().decode(new TextEncoder().encode(line))).toBe(line);
    }
    const { head, events } = read(text);
    expect(plain(head["X-WR-CALNAME"])).toBe(name);
    expect(events).toHaveLength(read(file()).events.length);
    expect(plain(events[0].SUMMARY).startsWith(`${name}: `)).toBe(true);
  });

  test("is empty for a plan, whose jobs have no dates yet", () => {
    expect(file({ status: "planning" })).toBe("");
  });
});

describe("a filter that is starting up", () => {
  const start: Partial<TankDesign> = { status: "cycling", startedAt: "2026-06-13" };

  test("never has ammonia in the calendar once animals may be in", () => {
    const { events } = read(file(start));
    const first = events.find((e) => idOf(e) === "setup-animals-1");
    const dose = events.find((e) => idOf(e) === "cycle-dose");
    if (!first || !dose) throw new Error("No dose or no animals");
    const arrival = dayOf(first["DTSTART;VALUE=DATE"]);
    const from = dayOf(dose["DTSTART;VALUE=DATE"]);
    const days = daysOf(dose, 400).map((n) => from + n);
    expect(days.length).toBeGreaterThan(1);
    expect(Math.max(...days)).toBeLessThan(arrival);
    expect(first.RRULE).toBeUndefined();
  });

  test("leaves out what is done", () => {
    const done = { ...start, tasksDone: { "setup-ammonia": "2026-06-14" } };
    expect(read(file(done)).events.map(idOf)).not.toContain("setup-ammonia");
    expect(read(file(done)).events.map(idOf)).not.toContain("setup-fill");
  });
});
