import { describe, expect, it } from "vite-plus/test";
import { BANK_PX, bankAt, bankShape } from "./bank";

const bed = (frontCm: number, backCm: number) => ({
  asset: "natural-sand",
  frontCm,
  backCm,
  sculpt: [],
});

describe("the tank bottom in section", () => {
  it("rises from the front glass to the back glass", () => {
    expect(bankAt(bed(3, 8), 0)).toBeLessThan(bankAt(bed(3, 8), 0.5));
    expect(bankAt(bed(3, 8), 0.5)).toBeLessThan(bankAt(bed(3, 8), 1));
  });

  it("gets deeper with every centimetre and stays in its room", () => {
    const heights = [0, 1, 4, 10, 40, 100].map((cm) => bankAt(bed(cm, cm), 0.5));
    expect(heights[0]).toBe(0);
    expect(heights).toEqual(heights.toSorted((a, b) => a - b));
    expect(heights.at(-1)).toBeLessThan(BANK_PX);
  });

  it("keeps the number of points, so that one shape can become the other", () => {
    const points = (shape: string) => shape.split(",").length;
    expect(points(bankShape(bed(0, 0)))).toBe(points(bankShape(bed(2, 12))));
  });
});
