import { beforeAll, describe, expect, test } from "vite-plus/test";
import { loadKb } from "../../data";
import type { Kb } from "../../data";
import { defaultDesign } from "../../domain/defaults";
import type { TankDesign, WaterTest } from "../../domain/types";
import { conditionsOf } from "./conditions";

// The forecast looks at the clock itself to see whether a test is recent.
const NOW = Date.now();
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const show = (patch: Partial<TankDesign>) => {
  const conditions = conditionsOf({ ...defaultDesign(), ...patch }, kb, NOW);
  if (!conditions) throw new Error("There is no forecast.");
  return conditions;
};
const withTest = (days: number, values: Partial<WaterTest>): Partial<TankDesign> => ({
  status: "running",
  startedAt: daysAgo(300),
  tests: [{ id: "t", at: daysAgo(days), ...values }],
});
const tested = (days: number, ammonia: number, nitrite: number): Partial<TankDesign> =>
  withTest(days, { ammonia, nitrite, nitrate: 10, ph: 7 });

describe("real conditions", () => {
  test("a plan that has not started is shown once it has settled", () => {
    const { look, basis } = show({ status: "planning", startedAt: null });
    expect(basis.type).toBe("planned");
    expect(look.cloudiness).toBeLessThan(0.04);
  });

  test("a tank in the middle of its cycle is cloudy and says why", () => {
    const { look, reasons } = show({ status: "cycling", startedAt: daysAgo(9) });
    expect(look.cloudiness).toBeGreaterThan(0.04);
    expect(reasons.map(({ type }) => type)).toContain("bloom");
  });

  test("a recent test decides, and an old one does not", () => {
    const bad = show(tested(2, 1.5, 2));
    expect(bad.basis).toEqual({ type: "test", days: 2, missing: [] });
    expect(bad.reasons).toContainEqual({ type: "bloom" });
    expect(bad.toxins).toEqual({
      ammonia: { ppm: expect.closeTo(1.5), source: "test" },
      nitrite: { ppm: expect.closeTo(2), source: "test" },
    });
    expect(show(tested(40, 1.5, 2)).basis.type).toBe("forecast");
  });

  test("a value that was left out of the test is not passed off as a reading", () => {
    const { basis, toxins } = show(withTest(1, { ammonia: 2 }));
    expect(basis).toEqual({ type: "test", days: 1, missing: ["nitrite", "nitrate"] });
    expect(toxins.ammonia.source).toBe("test");
    expect(toxins.nitrite.source).toBe("untested");
    const other = show(withTest(1, { ph: 7 }));
    expect(other.basis.type).toBe("forecast");
    expect(other.toxins.ammonia.source).toBe("forecast");
  });

  test("in a running tank each value comes from its own newest test", () => {
    const { basis, toxins } = show({
      ...withTest(0, {}),
      tests: [
        { id: "a", at: daysAgo(3), ammonia: 0, nitrite: 1, nitrate: 10 },
        { id: "b", at: daysAgo(1), ammonia: 0.5 },
      ],
    });
    expect(basis).toEqual({ type: "test", days: 1, missing: [] });
    expect(toxins).toEqual({
      ammonia: { ppm: expect.closeTo(0.5), source: "test" },
      nitrite: { ppm: expect.closeTo(1), source: "test" },
    });
  });

  test("while a filter matures, only a test from today is shown as a reading", () => {
    const cycling = (days: number) =>
      show({
        ...withTest(days, { ammonia: 4, nitrite: 3, nitrate: 10 }),
        status: "cycling",
        startedAt: daysAgo(9.7),
      });
    expect(cycling(0.1).toxins.ammonia).toEqual({ ppm: expect.closeTo(4), source: "test" });
    const older = cycling(3);
    expect(older.basis).toEqual({ type: "test", days: 3, missing: [] });
    expect(older.toxins.ammonia.source).toBe("forecast");
  });

  test("the background stays visible in the worst water", () => {
    expect(show(tested(0, 8, 8)).look.cloudiness).toBeLessThan(0.3);
  });
});
