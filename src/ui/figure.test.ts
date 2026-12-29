import { describe, expect, it } from "vite-plus/test";
import { dropAt, pullDrop } from "./drop";
import { amountIn, figureCells } from "./figure";

const keyOf = (text: string, char: string) =>
  figureCells(text).find((cell) => cell.text === char)?.key;

describe("a figure taken apart", () => {
  it("gives back the same text", () => {
    for (const text of ["65%", "$1,468", "7.25", "18 to 22 °C", "none", "", "1,200,000.5"])
      expect(
        figureCells(text)
          .map((cell) => cell.text)
          .join(""),
      ).toBe(text);
  });
  it("keeps every digit at its place when the figure gets longer", () => {
    expect(keyOf("9%", "9")).toBe(keyOf("19%", "9"));
    expect(keyOf("$968", "6")).toBe(keyOf("$1,468", "6"));
    expect(keyOf("7.5", "5")).toBe(keyOf("12.53", "5"));
  });
  it("never gives two places the same key", () => {
    const keys = figureCells("1,234,567.89 to 1,234,567.89 L").map((cell) => cell.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("rolls digits and single signs, not words", () => {
    expect(figureCells("9 animals").map((cell) => cell.rolls)).toEqual([true, false]);
  });
  it("knows more from less", () => {
    expect(amountIn("$1,468")).toBe(1468);
    expect(amountIn("−3.5 °C")).toBe(-3.5);
    expect(amountIn("none")).toBeNaN();
  });
});

describe("the drop that marks a place", () => {
  it("stretches on the way and ends exactly on the new place", () => {
    const from = { left: 0, right: 40, top: 0, bottom: 5 };
    const to = { left: 300, right: 360, top: 0, bottom: 5 };
    const drop = dropAt(from);
    let longest = 0;
    let steps = 0;
    while (pullDrop(drop, to, 1 / 60) && steps < 200) {
      longest = Math.max(longest, drop.right.value - drop.left.value);
      steps += 1;
    }
    expect(longest).toBeGreaterThan(110);
    expect(steps).toBeLessThan(60);
    expect(drop.left.value).toBeCloseTo(300, 0);
    expect(drop.right.value).toBeCloseTo(360, 0);
  });
});
