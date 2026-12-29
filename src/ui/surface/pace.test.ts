import { describe, expect, it } from "vite-plus/test";
import { Pace } from "./pace";

/** Runs for some seconds on a screen of so many Hz, on a computer that needs `work` seconds for the full picture. */
function run(pace: Pace, seconds: number, hz: number, work = 0): number[] {
  const seen: number[] = [];
  for (let t = 0; t < seconds;) {
    const frame = Math.max(1 / hz, work * pace.detail ** 2);
    pace.frame(frame);
    seen.push(pace.detail);
    t += frame;
  }
  return seen;
}

describe("how fine the water is drawn", () => {
  it("stays fine on fast screens", () => {
    for (const hz of [60, 90, 104]) expect(Math.min(...run(new Pace(), 10, hz))).toBe(1);
  });

  it("is fine again within two seconds on a screen of 30 Hz, and stays so", () => {
    const pace = new Pace();
    run(pace, 2, 30);
    expect(Math.min(...run(pace, 60, 30))).toBe(1);
  });

  it("gets coarser where that helps, and no coarser than needed", () => {
    const pace = new Pace();
    run(pace, 5, 60, 0.04);
    expect(pace.detail).toBeLessThan(0.75);
    expect(0.04 * pace.detail ** 2).toBeLessThan(1.45 / 60);
  });

  it("recovers after a busy time", () => {
    const pace = new Pace();
    run(pace, 4, 60, 0.05);
    expect(pace.detail).toBeLessThan(1);
    run(pace, 40, 60);
    expect(pace.detail).toBe(1);
  });

  it("notices when a screen gets faster again", () => {
    const pace = new Pace();
    run(pace, 3, 30);
    run(pace, 2, 60);
    run(pace, 4, 60, 0.05);
    expect(pace.detail).toBeLessThan(1);
  });
});
