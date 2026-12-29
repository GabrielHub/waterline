import { describe, expect, it } from "vite-plus/test";
import { placeLabels } from "./marks";

const marks = [70, 90, 100].map((at) => ({ at, label: String(at) }));
const labels = (level: number, capPx: number) =>
  placeLabels(marks, { level, capPx }).map(({ mark }) => mark.label);

describe("placeLabels", () => {
  it("labels every mark on a tall figure", () => {
    expect(labels(65, 170).sort()).toEqual(["100", "70", "90"]);
  });

  it("keeps the next mark on a small one", () => {
    expect(labels(65, 60)[0]).toBe("70");
    expect(labels(74, 60)[0]).toBe("90");
  });

  it("never sets a label across the surface or another label", () => {
    for (let level = 0; level <= 130; level++) {
      const ups = placeLabels(marks, { level, capPx: 70 }).map(({ up }) => up);
      const water = 0.7 * level;
      for (const up of ups) expect(Math.abs(up - water)).toBeGreaterThanOrEqual(9 - 1e-9);
      const sorted = [...ups].sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i++)
        expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(15);
    }
  });
});
