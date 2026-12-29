import { describe, expect, it } from "vite-plus/test";
import { defaultDesign } from "../../domain/defaults";
import { FIRST_PICTURE } from "../../sim/api";
import { advance, expectedFiles, FILES_SHARE, loadingStart } from "./progress";
import type { LoadingState } from "./progress";

const design = defaultDesign();
const { substrate, stand, items } = design.scene;
const bed = `materials/${substrate.asset}/albedo.webp`;

/** Plays reports the way the simulator sends them: every file once when asked for and once when it is there. */
function play(steps: readonly (readonly ["ask" | "get", string])[]): LoadingState[] {
  let loaded = 0;
  let total = 0;
  let state = loadingStart;
  return steps.map(([step, label]) => {
    if (step === "ask") total += 1;
    else loaded += 1;
    state = advance(state, { loaded, total, label }, design);
    return state;
  });
}

describe("loading progress", () => {
  it("names the first thing still missing, in the order a tank is built", () => {
    const states = play([
      ["ask", items[0].asset],
      ["ask", "room"],
      ["ask", "cardinal-tetra"],
      ["get", "cardinal-tetra"],
      ["get", "room"],
      ["get", items[0].asset],
      ["ask", `materials/${stand.material}/albedo.webp`],
      ["get", `materials/${stand.material}/albedo.webp`],
      ["ask", bed],
    ]);
    expect(states.map(({ stage }) => stage)).toEqual([
      "items",
      "room",
      "room",
      "room",
      "items",
      "items",
      "stand",
      "stand",
      "ground",
    ]);
  });

  it("starts low, never goes back and leaves the end to the first picture", () => {
    // Rooms differ in how many files they need, so the estimate can be far off either way.
    for (const count of [expectedFiles(design) * 0.4, expectedFiles(design) + 5]) {
      const files = Array.from({ length: count }, (_, n) => `file-${n}`);
      const states = play([
        ["ask", files[0]],
        ["get", files[0]],
        ...files.slice(1).map((label) => ["ask", label] as const),
        ["ask", bed],
        ["get", bed],
        ...files.slice(1).map((label) => ["get", label] as const),
      ]);
      const shares = states.map(({ share }) => share);
      expect(shares[1]).toBeLessThan(0.05);
      expect(shares).toEqual(shares.toSorted((a, b) => a - b));
      expect(states.at(-2)?.stage).toBe("animals");
      const last = states.at(-1) ?? loadingStart;
      expect(last).toMatchObject({ share: FILES_SHARE, stage: "light" });
      const half = advance(last, { loaded: 1, total: 2, label: FIRST_PICTURE }, design);
      expect(half.share).toBeCloseTo((1 + FILES_SHARE) / 2);
    }
  });
});
