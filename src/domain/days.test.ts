import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { dayNumber, daysSince, dayStart, dayText, untilTomorrow } from "./days";

const inZone = (zone: string): void => void vi.stubEnv("TZ", zone);
afterEach(() => void vi.unstubAllEnvs());

const HOUR_MS = 3_600_000;

describe("calendar days", () => {
  test("change at midnight where the reader is", () => {
    inZone("America/Los_Angeles");
    // Already the 28th in London.
    expect(dayText(dayNumber("2026-12-28T07:59:00Z"))).toBe("2026-12-27");
    expect(dayText(dayNumber("2026-12-28T08:00:00Z"))).toBe("2026-12-28");
    inZone("Pacific/Auckland");
    expect(dayText(dayNumber("2026-12-27T10:59:00Z"))).toBe("2026-12-27");
    expect(dayText(dayNumber("2026-12-27T11:00:00Z"))).toBe("2026-12-28");
  });

  test("a date without a time is that day everywhere", () => {
    for (const zone of ["America/Los_Angeles", "UTC", "Pacific/Auckland"]) {
      inZone(zone);
      expect(dayText(dayNumber("2026-06-01"))).toBe("2026-06-01");
      expect(daysSince("2026-06-01", new Date(2026, 5, 1, 0, 1))).toBe(0);
      expect(daysSince("2026-06-01", new Date(2026, 5, 1, 23, 59))).toBe(0);
    }
  });

  test("count a minute across midnight as a day, and most of a day as none", () => {
    inZone("America/New_York");
    const at = (day: number, hour: number, minute: number): Date =>
      new Date(2026, 4, day, hour, minute);
    expect(daysSince(at(19, 23, 59).toISOString(), at(20, 0, 0))).toBe(1);
    expect(daysSince(at(20, 0, 0).toISOString(), at(20, 23, 59))).toBe(0);
    expect(daysSince(at(21, 0, 0).toISOString(), at(20, 23, 59))).toBe(-1);
  });

  test("stay whole across a time change", () => {
    inZone("America/New_York");
    // The clocks go forward on 8 March and back on 1 November 2026.
    expect(daysSince(new Date(2026, 2, 7, 23, 30).toISOString(), new Date(2026, 2, 9, 0, 30))).toBe(
      2,
    );
    expect(
      daysSince(new Date(2026, 9, 31, 0, 30).toISOString(), new Date(2026, 10, 2, 23, 30)),
    ).toBe(2);
    expect(untilTomorrow(new Date(2026, 2, 8))).toBe(23 * HOUR_MS);
    expect(untilTomorrow(new Date(2026, 10, 1))).toBe(25 * HOUR_MS);
  });

  test("begin at midnight where the reader is", () => {
    for (const zone of ["America/Los_Angeles", "UTC", "Pacific/Auckland"]) {
      inZone(zone);
      const start = dayStart(dayNumber("2026-06-01"));
      expect([start.getDate(), start.getHours()]).toEqual([1, 0]);
      expect(dayText(dayNumber(start.toISOString()))).toBe("2026-06-01");
    }
  });

  test("tell the first century from the twentieth", () => {
    expect(dayText(dayNumber("0006-12-20T12:00:00"))).toBe("0006-12-20");
  });

  test("text without a date has no day", () => {
    expect(dayNumber("soon")).toBeNaN();
  });
});
