import { describe, expect, it } from "vite-plus/test";
import type { Preferences } from "./types";
import {
  fmt,
  fmtLength,
  fmtMoney,
  fmtMoneyRange,
  fmtRange,
  fmtTemp,
  fmtTempStep,
  fmtVolume,
  fmtWeight,
  fromDisplay,
  METRIC,
  toDisplay,
} from "./units";

const US: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };

describe("formatting", () => {
  it("uses the reader's units", () => {
    expect(fmtVolume(75.7, METRIC)).toBe("76 L");
    expect(fmtVolume(75.7, US)).toBe("20 gal");
    expect(fmtVolume(1500, METRIC)).toBe("1,500 L");
    expect(fmtLength(90, METRIC)).toBe("90 cm");
    expect(fmtLength(3.5, US)).toBe("1.4 in");
    expect(fmtTemp(25, METRIC)).toBe("25 °C");
    expect(fmtTemp(25, US)).toBe("77 °F");
    expect(fmtWeight(100, US)).toBe("220 lb");
    expect(fmt("ph", 7, METRIC)).toBe("pH 7.0");
    expect(fmt("gh", 4, METRIC)).toBe("4 dGH");
  });

  it("writes a temperature step without the 32 degree offset", () => {
    expect(fmtTempStep(2, METRIC)).toBe("2 °C");
    expect(fmtTempStep(1.5, METRIC)).toBe("1.5 °C");
    expect(fmtTempStep(2, US)).toBe("4 °F");
    // A limit is rounded down: 3.6 °F must not become 4.
    expect(fmtTempStep(2, US, { atMost: true })).toBe("3 °F");
    expect(fmtTempStep(0.5, US, { atMost: true })).toBe("0.9 °F");
    expect(fmtTempStep(5, US, { atMost: true })).toBe("9 °F");
  });

  it("writes ranges once with one unit", () => {
    expect(fmtRange("temp", [22, 26], METRIC)).toBe("22 to 26 °C");
    expect(fmtRange("temp", [22, 26], US)).toBe("72 to 79 °F");
    expect(fmtRange("temp", [25, 25], METRIC)).toBe("25 °C");
    expect(fmtRange("ph", [6, 7.5], METRIC)).toBe("pH 6.0 to 7.5");
    expect(fmtRange("money", [5, 30], METRIC)).toBe("$5 to $30");
  });

  it("writes estimates in whole dollars, and in cents only below one", () => {
    expect([2.45, 4, 12.4, 1250, -8, 0.45, 0.999, 0].map(fmtMoney)).toEqual([
      "$2",
      "$4",
      "$12",
      "$1,250",
      "-$8",
      "$0.45",
      "$1",
      "$0",
    ]);
    expect(fmtMoneyRange(2.45, 7.34)).toBe("$2 to $7");
    expect(fmtMoneyRange(0.4, 0.9)).toBe("$0.40 to $0.90");
    expect(fmtMoneyRange(0.7, 2.6)).toBe("$1 to $3");
    expect(fmtMoneyRange(0.2, 2.6)).toBe("up to $3");
    expect(fmtMoneyRange(1.6, 2.4)).toBe("$2");
  });
});

describe("input conversion", () => {
  it("rounds for display and converts back to what the user typed", () => {
    expect(toDisplay("length", 90, US)).toBe(35.43);
    expect(toDisplay("temp", 25, US)).toBe(77);
    for (const typed of [20, 23.6, 55]) {
      expect(toDisplay("volume", fromDisplay("volume", typed, US), US)).toBe(typed);
      expect(toDisplay("length", fromDisplay("length", typed, US), US)).toBe(typed);
      expect(toDisplay("temp", fromDisplay("temp", typed, US), US)).toBe(typed);
    }
  });

  it("leaves metric values alone", () => {
    expect(toDisplay("volume", 60, METRIC)).toBe(60);
    expect(fromDisplay("temp", 25, METRIC)).toBe(25);
  });

  it("keeps the digits of a price below a cent, without the noise of adding to it", () => {
    expect(toDisplay("money", 0.186, METRIC)).toBe(0.186);
    expect(toDisplay("money", 0.1 + 0.2, METRIC)).toBe(0.3);
  });
});
