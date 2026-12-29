import { describe, expect, it } from "vite-plus/test";
import { sloshRate, surfacePath } from "./waterline";

describe("sloshRate", () => {
  it("matches the known period of a 90 cm tank filled to 42 cm", () => {
    // T = 2 pi / sqrt(g k tanh(k h)) with k = pi / L gives about 1.13 s.
    expect((2 * Math.PI) / sloshRate(1, 90, 42)).toBeCloseTo(1.13, 1);
  });
  it("is quicker in a small tank", () => {
    expect(sloshRate(1, 30, 26)).toBeGreaterThan(sloshRate(1, 120, 50));
  });
});

describe("surfacePath", () => {
  const points = (d: string) =>
    d
      .slice(1)
      .split("L")
      .map((p) => p.split(" ").map(Number));
  it("runs from pane to pane, level in the middle and climbing at the glass", () => {
    const path = points(surfacePath(90, 42, () => 0));
    expect(path[0][0]).toBe(0);
    expect(path[path.length - 1][0]).toBe(90);
    expect(path[Math.floor(path.length / 2)][1]).toBeCloseTo(-42, 2);
    expect(path[0][1]).toBeLessThan(-42.15);
  });
});
