import { describe, expect, it } from "vite-plus/test";
import { fixtureTank } from "./testing";
import type { TankDesign, WaterSpec, WaterTest } from "./types";
import { isMeasured, measuredList, measuredWater, sourceOf, withoutTest, withTest } from "./water";

const at = "2026-06-14T09:00:00Z";
const tank = (water: Partial<WaterSpec>, tests: WaterTest[] = []): TankDesign =>
  fixtureTank({ water, tests });

describe("measured water", () => {
  it("keeps to the known values and their order", () => {
    expect(measuredList(["kh", "ph", "nitrate", "ph"])).toEqual(["ph", "kh"]);
    expect(sourceOf(["ph", "gh"])).toBe("measured");
    expect(sourceOf(["ph", "kh"])).toBe("estimated");
  });

  it("names the values that were measured", () => {
    const some = tank({ source: "estimated", measured: ["ph"] });
    expect(measuredWater(some)).toEqual({ known: ["ph"], unclear: false });
    expect(isMeasured(some, "ph")).toBe(true);
    expect(isMeasured(some, "gh")).toBe(false);
  });

  it("counts every value of an older design that calls its water measured", () => {
    const old = tank({ source: "measured" });
    expect(measuredWater(old)).toEqual({ known: [], unclear: true });
    expect(isMeasured(old, "kh")).toBe(true);
    expect(isMeasured(tank({ source: "estimated" }), "kh")).toBe(false);
  });

  it("takes a value in the plan as measured when a saved test gave it", () => {
    const tests = [{ id: "a", at, kh: 6 }];
    expect(isMeasured(tank({ source: "estimated", kh: 6 }, tests), "kh")).toBe(true);
    expect(isMeasured(tank({ source: "estimated", kh: 4 }, tests), "kh")).toBe(false);
  });
});

describe("withTest", () => {
  const saved = (design: TankDesign, values: Partial<WaterTest>, when = at): TankDesign => ({
    ...design,
    ...withTest(design, { id: when, at: when, ...values }),
  });

  it("puts readings in place of estimates, and says which", () => {
    const one = saved(tank({ source: "estimated", ph: 7.4, gh: 9 }), { ph: 7.9 });
    expect(one.water).toMatchObject({ ph: 7.9, gh: 9, source: "estimated", measured: ["ph"] });
    const both = saved(one, { gh: 14 }, "2026-06-15T09:00:00Z");
    expect(both.water).toMatchObject({
      ph: 7.9,
      gh: 14,
      source: "measured",
      measured: ["ph", "gh"],
    });
  });

  it("keeps the newest reading when an older test is added later", () => {
    const design = saved(saved(tank({}), { ph: 7.9 }), { ph: 6.5, kh: 3 }, "2026-05-01T09:00:00Z");
    expect(design.water).toMatchObject({ ph: 7.9, kh: 3 });
    expect(design.tests.map((t) => t.at)).toEqual(["2026-05-01T09:00:00Z", at]);
  });

  it("leaves the water alone after a test of something else", () => {
    expect(withTest(tank({}), { id: "a", at, nitrate: 20 })).not.toHaveProperty("water");
  });

  it("does not claim to know which values of an older design were measured", () => {
    const { water } = saved(tank({ source: "measured" }), { ph: 7.9 });
    expect(water).toMatchObject({ ph: 7.9, source: "measured" });
    expect(water.measured).toBeUndefined();
  });

  describe("undone by withoutTest", () => {
    const without = (design: TankDesign, id: string): TankDesign => ({
      ...design,
      ...withoutTest(design, id),
    });
    const next = "2026-06-15T09:00:00Z";
    const start = tank({ source: "estimated", measured: ["kh"], ph: 7.4, gh: 9, kh: 5 });

    it("brings back what the plan held before the first test", () => {
      const back = without(saved(start, { ph: 5.2, gh: 1, kh: 0 }), at);
      expect(back.tests).toEqual([]);
      expect(back.water).toMatchObject({ ph: 7.4, gh: 9, kh: 5, measured: ["kh"] });
      expect(back.water.source).toBe("estimated");
    });

    it("goes back to the newest test that is left", () => {
      const both = saved(saved(start, { ph: 7.8 }), { ph: 5.2 }, next);
      const one = without(both, next);
      expect(one.water).toMatchObject({ ph: 7.8, measured: ["ph", "kh"] });
      // The tests can go in any order.
      expect(without(one, at).water).toMatchObject({ ph: 7.4, measured: ["kh"] });
      expect(without(without(both, at), next).water).toMatchObject({ ph: 7.4 });
    });

    it("leaves a value alone that was changed since, and one that it never touched", () => {
      const tested = saved(start, { ph: 5.2 });
      const changed = { ...tested, water: { ...tested.water, ph: 6.8 } };
      expect(without(changed, at).water).toMatchObject({ ph: 6.8, gh: 9 });
      expect(withoutTest(saved(start, { nitrate: 20 }), at)).not.toHaveProperty("water");
    });

    it("calls a value an estimate when nothing says what stood there before", () => {
      const imported = tank({ source: "estimated", measured: ["ph"], ph: 5.2 }, [
        { id: "a", at, ph: 5.2 },
      ]);
      expect(without(imported, "a").water).toMatchObject({ ph: 5.2, measured: [] });
    });
  });
});
