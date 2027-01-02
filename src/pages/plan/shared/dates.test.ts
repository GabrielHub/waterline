import { expect, test } from "vite-plus/test";
import { dayBefore, dayOf, fromDay } from "./dates";

const now = new Date("2026-12-28T09:30:00");

test("takes whole days up to today", () => {
  expect(dayOf(fromDay("2026-12-20", now) ?? "")).toBe("2026-12-20");
  expect(fromDay("2026-12-28", now)).toBe(now.toISOString());
  expect(fromDay("2026-12-29", now)).toBeNull();
});

test("knows yesterday, also over the turn of a year", () => {
  expect(dayOf(dayBefore(now))).toBe("2026-12-27");
  expect(dayOf(dayBefore(new Date("2027-01-01T00:10:00")))).toBe("2026-12-31");
});

test("waits for the rest of a year that is being typed", () => {
  for (const day of ["", "0002-12-20", "0020-12-20", "0202-12-20"])
    expect(fromDay(day, now), day).toBeNull();
});
