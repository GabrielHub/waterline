import { describe, expect, it } from "vite-plus/test";
import { filterStage, stageText } from "./stage";
import { tankInSentence, tankSizeName, waterHeld, waterShare } from "./tankSize";
import { fixtureTank } from "./testing";
import type { Preferences, TankSpec } from "./types";
import { CM_PER_IN, fmtWater, L_PER_US_GAL, METRIC } from "./units";

const US: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };
const inches = (length: number, width: number, height: number): Partial<TankSpec> => ({
  lengthCm: length * CM_PER_IN,
  widthCm: width * CM_PER_IN,
  heightCm: height * CM_PER_IN,
});

describe("the size of a tank and of its water", () => {
  const long = fixtureTank({ tank: inches(30, 12, 12) });

  it("names a tank as the shop does, and any other by its outer volume", () => {
    expect(tankSizeName(long.tank, US)).toBe("20-gallon long");
    expect(tankInSentence(long.tank, US)).toBe("a 20-gallon long tank");
    const odd = fixtureTank({ tank: inches(33, 14, 24) });
    expect(tankSizeName(odd.tank, US)).toBe("48 gal");
    expect(tankSizeName(long.tank, METRIC)).toBe("71 L");
  });

  it("gives the water that is in it with one decimal, and shares of it alike", () => {
    expect(waterHeld(long, US)).toMatch(/^1\d\.\d gal of water$/);
    const held = Number.parseFloat(waterHeld(long, US));
    expect(Number.parseFloat(waterShare(long, 50, US))).toBeCloseTo(held / 2, 0);
    expect(fmtWater(15.4 * L_PER_US_GAL, US)).toBe("15.4 gal");
    expect(fmtWater(120 * L_PER_US_GAL, US)).toBe("120 gal");
    expect(fmtWater(58.3, METRIC)).toBe("58 L");
  });
});

describe("the stage of the filter", () => {
  const now = new Date("2026-06-20T12:00:00Z");
  it("claims nothing about a running tank without a date", () => {
    expect(filterStage({ status: "running", startedAt: null }, now)).toBe("unknown");
    expect(stageText({ status: "running", startedAt: null }, now)).not.toMatch(/mature|ready/i);
    expect(filterStage({ status: "running", startedAt: "2026-06-10" }, now)).toBe("young");
    expect(filterStage({ status: "running", startedAt: "2026-01-10" }, now)).toBe("mature");
    expect(filterStage({ status: "cycling", startedAt: null }, now)).toBe("growing");
  });
});
