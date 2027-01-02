import { describe, expect, it } from "vite-plus/test";
import { nearestIndex, niceTicks, placeLabels, spreadLabels } from "./chartMath";
import { placePanel } from "./floating";
import { parseNumber } from "./numbers";
import { overlapOf } from "./ranges";

const view = { width: 1000, height: 800 };
const panel = { width: 300, height: 200 };

describe("placePanel", () => {
  it("opens below and lines up with the anchor", () => {
    expect(
      placePanel({ left: 600, top: 100, width: 100, height: 40 }, panel, view, "bottom-end"),
    ).toMatchObject({ left: 400, top: 146 });
  });
  it("flips up when there is no room below", () => {
    expect(
      placePanel({ left: 100, top: 700, width: 100, height: 40 }, panel, view, "bottom-start").top,
    ).toBe(494);
  });
  it("stays on screen sideways", () => {
    expect(
      placePanel({ left: 950, top: 100, width: 40, height: 40 }, panel, view, "bottom-start").left,
    ).toBe(692);
    expect(
      placePanel({ left: 0, top: 100, width: 40, height: 40 }, panel, view, "bottom-end").left,
    ).toBe(8);
  });
});

describe("parseNumber", () => {
  it("reads both decimal marks", () => {
    expect(parseNumber("7.5")).toBe(7.5);
    expect(parseNumber(" 7,5 ")).toBe(7.5);
    expect(parseNumber("-2")).toBe(-2);
    expect(parseNumber(".5")).toBe(0.5);
  });
  it("reads a comma before three digits as thousands", () => {
    expect(parseNumber("1,200")).toBe(1200);
    expect(parseNumber("12,000.5")).toBe(12000.5);
    expect(parseNumber("1,200,000")).toBe(1200000);
    expect(parseNumber("0,186")).toBe(0.186);
    expect(parseNumber("1,25")).toBe(1.25);
  });
  it("rejects anything else", () => {
    for (const text of ["", "abc", "1e5", "7.5.1", "0x10", "-", "1,20,000", "1,200,5"])
      expect(parseNumber(text)).toBeNaN();
  });
});

describe("chart helpers", () => {
  it("picks round axis steps that cover the data", () => {
    expect(niceTicks(0, 4.6)).toEqual([0, 2, 4, 6]);
    expect(niceTicks(6.4, 7.2)).toEqual([6.4, 6.6, 6.8, 7, 7.2]);
    expect(niceTicks(0, 0.4)).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
  });
  it("spreads labels without changing their order", () => {
    const placed = spreadLabels([50, 52, 10], 16, 0, 100);
    expect(placed[2]).toBe(10);
    expect(placed[1] - placed[0]).toBeGreaterThanOrEqual(16);
    expect(Math.max(...spreadLabels([99, 100, 98], 16, 0, 100))).toBeLessThanOrEqual(100);
  });
  it("finds the nearest point", () => {
    expect(nearestIndex([0, 10, 20], 14)).toBe(1);
    expect(nearestIndex([0, 10, 20], 99)).toBe(2);
  });
});

describe("overlapOf", () => {
  it("returns the shared range or null", () => {
    expect(
      overlapOf([
        [20, 26],
        [23, 29],
      ]),
    ).toEqual([23, 26]);
    expect(
      overlapOf([
        [20, 24],
        [28, 31],
      ]),
    ).toBeNull();
    expect(overlapOf([])).toBeNull();
  });
});

it("labels of an axis never touch each other or the edge", () => {
  const dates = [0, 80, 160, 240, 320].map((at) => ({
    at: 40 + at,
    text: "22 Dec 2026",
    anchor: "middle" as const,
  }));
  expect(placeLabels(dates, 390).map(({ at }) => at)).toEqual([40, 200]);
  const days = dates.map((label) => ({ ...label, text: "Day 1" }));
  expect(placeLabels(days, 390)).toEqual(days);
});
