import { describe, expect, it } from "vite-plus/test";
import { METRIC } from "../domain/units";
import type { Preferences } from "../domain/types";
import { inUnits, recordsInUnits } from "./measures";

const US: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };
const us = (text: string): string => inUnits(text, US);

describe("measures inside a sentence", () => {
  it.each([
    ["Keep 6 or more in 75 L.", "Keep 6 or more in 20 gal."],
    ["A 200 litre tank can weigh over 240 kg.", "A 53 gal tank can weigh over 529 lb."],
    ["A base of 90 x 30 cm is enough.", "A base of 35 x 12 in is enough."],
    ["Tanks of 151, 208, 284 and 341 L.", "Tanks of 40, 55, 75 and 90 gal."],
    ["It passes 2 m and needs 15,000 litres.", "It passes 6.6 ft and needs 3,960 gal."],
    ["About 1.2 kg per litre.", "About 10 lb per gallon."],
    ["It is 60 to 200 litres.", "It is 15 to 55 gal."],
    ["Between 54 to 75 litres.", "Between 14 to 20 gal."],
    ["Use 5 mL per 200 L of new water.", "Use 5 mL per 53 gal of new water."],
    ["Gravel of 2 to 5 mm.", "Gravel of 2 to 5 mm."],
  ])("%s", (text, expected) => expect(us(text)).toBe(expected));

  it.each([
    ["Keep it at 22 to 26 C.", "Keep it at 72 to 79 \u00b0F."],
    ["At pH 8.0 and 25 C it is toxic.", "At pH 8.0 and 77 \u00b0F it is toxic."],
    ["Cool by about 1 C per hour.", "Cool by about 2 \u00b0F per hour."],
    ["Swings of more than 3 or 4 C in a day.", "Swings of more than 5 or 7 \u00b0F in a day."],
    ["A rise of 10 C roughly doubles it.", "A rise of 18 \u00b0F roughly doubles it."],
    ["About 5 degrees C above the room.", "About 9 \u00b0F above the room."],
    ["Raise KH by 1 to 2 degrees per day.", "Raise KH by 1 to 2 degrees per day."],
    ["About 3 g gives roughly 6 degrees.", "About 3 g gives roughly 6 degrees."],
    ["One unit cools 76 L by about 2 degrees.", "One unit cools 20 gal by about 4 \u00b0F."],
    ["Double it for a 10 degree gap.", "Double it for an 18 \u00b0F gap."],
  ])("tells a temperature from a difference: %s", (text, expected) =>
    expect(us(text)).toBe(expected),
  );

  it.each([
    ["It gives about 360 L per hour, not 550.", "It gives about 95 gal per hour, not 145."],
    ["Nearer 45 L than 57.", "Nearer 12 gal than 15."],
    ["About 10,800 L, not 17,900 L: ask.", "About 2,850 gal, not 4,730 gal: ask."],
  ])("converts a second figure without a unit: %s", (text, expected) =>
    expect(us(text)).toBe(expected),
  );

  it.each([
    ["It suits an 80 cm tank.", "It suits a 31 in tank."],
    ["Plan for a 20 cm fish.", "Plan for an 8 in fish."],
    ["Buy a 45 cm tank.", "Buy an 18 in tank."],
  ])("keeps a and an right: %s", (text, expected) => expect(us(text)).toBe(expected));

  it("uses the exact size a text already gives", () => {
    expect(us("Glass tank, 150 to 210 L (40 to 55 US gallons)")).toBe("Glass tank, 40 to 55 gal");
    expect(us("A 1.1 kg (2.5 lb) cylinder")).toBe("A 2.5 lb cylinder");
  });

  it("does not touch sums, floor loads or decimals", () => {
    const sum = "For a 90 by 45 cm tank that is 90 x 45 x 6 / 1000 = 24 litres.";
    expect(us(sum)).toBe(sum);
    const load = "40 pounds per square foot (about 195 kg per square metre).";
    expect(us(load)).toBe(load);
    expect(us("It holds 3.8 litres. Fill it.")).toBe("It holds 1 gal. Fill it.");
  });

  it("writes degrees and feet the metric way for metric readers", () => {
    expect(inUnits("Keep 40 L at 25 C.", METRIC)).toBe("Keep 40 L at 25 \u00b0C.");
    expect(inUnits("Give it a 4 ft tank.", METRIC)).toBe("Give it a 120 cm tank.");
  });
});

it("leaves ids, sources and model constants alone", () => {
  const source = { title: "Tanks of 40 L", url: "https://example.org/40 L" };
  const term = {
    id: "tank-40 L",
    term: "Tank",
    definition: "Holds 40 L.",
    related: [],
    sources: [source],
  };
  const rows = recordsInUnits("glossary", [term as never], US);
  expect(rows[0]).toEqual({ ...term, definition: "Holds 11 gal." });
  const constants = [{ derivation: "at 25 C" } as never];
  expect(recordsInUnits("parameters", constants, US)).toBe(constants);
});
