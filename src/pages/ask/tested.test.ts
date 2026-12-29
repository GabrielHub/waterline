import { describe, expect, it } from "vite-plus/test";
import { runningTank } from "../../domain/planning.fixtures";
import type { TankDesign, WaterTest } from "../../domain/types";
import { testedWater } from "./tested";

const { water } = runningTank();
const tank = (source: TankDesign["water"]["source"], ...tests: Partial<WaterTest>[]): TankDesign =>
  runningTank({
    water: { ...water, ph: 7, gh: 8, kh: 4, source },
    tests: tests.map((test, i) => ({ id: String(i), at: `2026-01-0${i + 1}T00:00:00Z`, ...test })),
  });

describe("which water values were tested", () => {
  it("does not let one reading vouch for the others", () => {
    expect(testedWater(tank("measured", { ph: 7 }))).toEqual({
      state: "partly",
      tested: ["ph"],
      rest: ["gh", "kh"],
    });
  });

  it("puts readings from several tests together", () => {
    const design = tank("measured", { gh: 8, kh: 4 }, { ph: 7 });
    expect(testedWater(design).state).toBe("tested");
    expect(testedWater(tank("measured", { ph: 7, gh: 8 }), ["ph", "gh"]).state).toBe("tested");
  });

  it("goes by the newest reading of each value", () => {
    expect(testedWater(tank("measured", { ph: 7 }, { ph: 6.5 })).tested).toEqual([]);
    expect(testedWater(tank("measured", { ph: 6.5 }, { ph: 7 })).tested).toEqual(["ph"]);
  });

  it("claims no measurement that no test shows", () => {
    expect(testedWater(tank("measured")).state).toBe("unclear");
    expect(testedWater(tank("estimated", { nitrate: 20 })).state).toBe("estimated");
  });
});
