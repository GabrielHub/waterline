import { describe, expect, it } from "vite-plus/test";
import type { SharedRange } from "../../../domain/limits";
import { gaugeFor, LAYER } from "./gauge";

const range = (low: number, high: number): SharedRange => ({
  low,
  high,
  overlaps: low <= high,
  lowFrom: "warm",
  highFrom: "cool",
});
const WINDOW = { tempC: range(23, 26), ph: range(6.5, 7), gh: range(4, 10) };

describe("the scales of the water values", () => {
  it("puts what suits the tank at the same height in every scale", () => {
    const ph = gaugeFor("ph", WINDOW, 20);
    const gh = gaugeFor("gh", WINDOW, 20);
    const nitrate = gaugeFor("nitrate", WINDOW, 20);
    for (const at of [ph.at(6.5), gh.at(4), nitrate.at(0)]) expect(at).toBeCloseTo(LAYER.low);
    for (const at of [ph.at(7), gh.at(10), nitrate.at(20)]) expect(at).toBeCloseTo(LAYER.high);
  });

  it("keeps every value on the scale and in order", () => {
    const values = [0, 0.1, 0.25, 0.5, 1, 2, 3, 5, 8, 14, 30, 60, 500];
    for (const measure of ["ammonia", "nitrite", "nitrate", "ph", "kh", "gh", "tempC"] as const) {
      const places = values.map(gaugeFor(measure, WINDOW, 20).at);
      expect(places.every((p) => p >= 0 && p <= 1)).toBe(true);
      expect(places).toEqual(places.toSorted((a, b) => a - b));
    }
  });

  it("lets only zero ammonia and nitrite into the layer", () => {
    const { at } = gaugeFor("ammonia", WINDOW, 20);
    expect(at(0)).toBeGreaterThan(LAYER.low);
    expect(at(0)).toBeLessThan(LAYER.high);
    expect(at(0.1)).toBeGreaterThan(LAYER.high);
  });

  it("marks the gap between two animals that share no range", () => {
    const clash = gaugeFor("tempC", { ...WINDOW, tempC: range(26, 24) }, 20);
    expect(clash).toMatchObject({ layer: "clash", low: 24, high: 26 });
    // The cool one sets the lower edge, because it is unwell above it.
    expect(clash).toMatchObject({ lowFrom: "cool", highFrom: "warm" });
  });

  it("has no layer while nothing lives in the tank", () => {
    const empty = gaugeFor("ph", { tempC: null, ph: null, gh: null }, 40);
    expect(empty).toMatchObject({ layer: "none", low: null, high: null });
    expect(empty.at(7)).toBeCloseTo((LAYER.low + LAYER.high) / 2);
  });

  it("sets its marks apart", () => {
    const { at, ticks } = gaugeFor("gh", WINDOW, 20);
    const gaps = ticks.slice(1).map((tick, i) => at(tick) - at(ticks[i]));
    expect(Math.min(...gaps)).toBeGreaterThan(0.01);
    expect(ticks.length).toBeGreaterThan(8);
  });
});
