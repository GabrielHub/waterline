import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { byMonth, timeline, withNote, withoutNote } from "./diary";
import type { DiaryNote, WaterTest } from "./types";

const note = (id: string, at: string, over: Partial<DiaryNote> = {}): DiaryNote => ({
  id,
  at,
  kind: "note",
  text: id,
  ...over,
});
const test = (id: string, at: string): WaterTest => ({ id, at, ph: 7 });

afterEach(() => void vi.unstubAllEnvs());

describe("the timeline", () => {
  it("puts notes, tests and finished jobs in one order, newest first", () => {
    const entries = timeline({
      diary: [note("old", "2026-05-02T12:00:00"), note("new", "2026-05-20T12:00:00")],
      tests: [test("t", "2026-05-10T12:00:00")],
      tasksDone: { "water-change": "2026-05-11T12:00:00", glass: "2026-04-30T12:00:00" },
    });
    expect(entries.map(({ id }) => id)).toEqual([
      "note:new",
      "job:water-change",
      "test:t",
      "note:old",
      "job:glass",
    ]);
  });

  it("opens a tank that was saved before there was a diary", () => {
    expect(timeline({ tests: [], tasksDone: {} })).toEqual([]);
    expect(timeline({ tests: [test("t", "2026-05-10")], tasksDone: {} })).toHaveLength(1);
  });

  it("leaves out what has no proper date", () => {
    const tasksDone = { glass: "soon", vacuum: "2026-05-10" };
    expect(timeline({ tests: [], tasksDone }).map(({ id }) => id)).toEqual(["job:vacuum"]);
  });

  it("goes by the reader's calendar, in months too", () => {
    for (const zone of ["America/Los_Angeles", "UTC", "Pacific/Auckland"]) {
      vi.stubEnv("TZ", zone);
      const lateInMay = new Date(2026, 4, 31, 23, 30).toISOString();
      const entries = timeline({
        // A day without an hour is that day everywhere.
        diary: [note("may", lateInMay), note("june", "2026-06-01")],
        tests: [],
        tasksDone: {},
      });
      expect(
        byMonth(entries).map(({ month, entries: rows }) => [month, rows.map(({ id }) => id)]),
        zone,
      ).toEqual([
        ["2026-06", ["note:june"]],
        ["2026-05", ["note:may"]],
      ]);
    }
  });
});

describe("notes", () => {
  const first = note("a", "2026-05-02T12:00:00");
  const second = note("b", "2026-05-03T12:00:00");

  it("are added, corrected and deleted by their id", () => {
    const one = withNote({}, first);
    expect(one).toEqual({ diary: [first] });
    const two = withNote(one, second);
    const corrected = { ...first, kind: "death", text: "One neon tetra" } as const;
    expect(withNote(two, corrected)).toEqual({ diary: [corrected, second] });
    expect(withoutNote(two, "a")).toEqual({ diary: [second] });
    expect(two).toEqual({ diary: [first, second] });
  });

  it("have nothing to delete in a tank without a diary", () => {
    expect(withoutNote({}, "a")).toEqual({ diary: [] });
  });
});
