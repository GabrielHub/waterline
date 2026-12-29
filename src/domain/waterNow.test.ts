import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import { fixtureTank } from "./testing";
import type { Preferences, TankDesign, WaterTest } from "./types";
import { waterNow } from "./waterNow";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});
const US: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };
const now = new Date("2026-06-20T12:00:00Z");
const daysAgo = (n: number): string => new Date(now.getTime() - n * 86_400_000).toISOString();
const tank = (test: Partial<WaterTest> | null, over: Partial<TankDesign> = {}): TankDesign =>
  fixtureTank({
    livestock: [{ speciesId: "neon-tetra", count: 10 }],
    status: "running",
    startedAt: daysAgo(200),
    tests: test ? [{ id: "t", at: daysAgo(0), ...test }] : [],
    ...over,
  });
const see = (design: TankDesign) => waterNow(design, kb, US, now);

describe("waterNow", () => {
  it("starts with a dangerous test, and says what it read and where to go", () => {
    const found = see(tank({ tempC: 28, ammonia: 1, nitrite: 0.5 }));
    expect(found).toMatchObject({
      state: "unsafe",
      headline: "Not safe right now.",
      alert: "Ammonia and nitrite are dangerous.",
      link: { to: "/plan#water", label: "See what to do" },
    });
    expect(found.detail).toContain("82 °F");
    expect(found.detail).toContain("1 ppm ammonia");
  });

  it("compares the measured temperature and not the one that the heater is set to", () => {
    const hot = see(tank({ tempC: 34, ammonia: 0, nitrite: 0 }, {}));
    expect(hot).toMatchObject({ state: "unsafe", tempC: 34, tempMeasured: true });
    expect(see(tank({ ammonia: 0, nitrite: 0 }))).toMatchObject({ tempC: 25, tempMeasured: false });
  });

  it("does not call water safe that nobody has tested", () => {
    expect(see(tank(null)).state).toBe("untested");
    expect(see(tank({ ph: 7 })).state).toBe("untested");
    expect(see(tank({ ammonia: 0, nitrite: 0 }))).toMatchObject({ state: "safe", link: null });
  });

  it("is not ready while the tank is planned or its filter grows", () => {
    for (const status of ["planning", "cycling"] as const)
      expect(see(tank(null, { status, startedAt: null, livestock: [] }))).toMatchObject({
        state: "not-ready",
        alert: null,
      });
  });

  it("says what the test shows while a filter starts up for the animals on the list", () => {
    const over = { status: "cycling", startedAt: daysAgo(9) } as const;
    expect(see(tank({ ammonia: 1.5, nitrite: 0.5 }, over))).toMatchObject({
      state: "toxic",
      headline: "Not ready for animals yet.",
      detail: "Your last test read 1.5 ppm ammonia and 0.5 ppm nitrite.",
      link: { to: "/plan#water" },
      alert: null,
    });
    expect(see(tank({ ammonia: 0, nitrite: 0 }, over)).state).toBe("not-ready");
    // Without animals on the list that is only how a filter starts up.
    expect(see(tank({ ammonia: 1.5 }, { ...over, livestock: [] })).state).toBe("not-ready");
  });

  it("tells a value that needs attention from one that harms", () => {
    expect(see(tank({ ammonia: 0, nitrite: 0, nitrate: 160 }))).toMatchObject({
      state: "off",
      alert: null,
    });
  });
});
