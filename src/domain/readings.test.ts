import { describe, expect, it } from "vite-plus/test";
import {
  animalsInside,
  newestReadings,
  notReady,
  readiness,
  recentReadings,
  toxinState,
} from "./readings";
import { fixtureKb } from "../data/fixtures";
import { fixtureTank } from "./testing";
import type { TankDesign, WaterTest } from "./types";

const kb = fixtureKb();
const now = new Date("2026-06-15T12:00:00Z");
const test = (at: string, values: Partial<WaterTest>): WaterTest => ({ id: at, at, ...values });
const tested = (...tests: WaterTest[]): TankDesign => fixtureTank({ tests });

describe("newest readings", () => {
  const tests = [
    test("2026-06-14T09:00:00Z", { ph: 7.2 }),
    test("2026-06-13T09:00:00Z", { ammonia: 1, nitrite: 0, ph: 7 }),
    test("2026-05-01T09:00:00Z", { nitrate: 40 }),
  ];

  it("come from each value's own newest test, in whatever order they were saved", () => {
    expect(newestReadings(tests)).toEqual({
      ammonia: { value: 1, at: "2026-06-13T09:00:00Z" },
      nitrite: { value: 0, at: "2026-06-13T09:00:00Z" },
      ph: { value: 7.2, at: "2026-06-14T09:00:00Z" },
      nitrate: { value: 40, at: "2026-05-01T09:00:00Z" },
    });
    expect(newestReadings(tests, Date.parse("2026-06-01"))).not.toHaveProperty("nitrate");
  });

  it("compare dates by time, not by how they are written", () => {
    const zones = [
      test("2026-06-14T01:00:00+02:00", { ammonia: 0 }),
      test("2026-06-13T23:30:00Z", { ammonia: 1 }),
      test("no date", { ammonia: 3 }),
    ];
    expect(newestReadings(zones).ammonia?.value).toBe(1);
  });

  it("leave out what is too old or was never tested, but keep ammonia that no test has cleared", () => {
    const old = test("2026-04-01T09:00:00Z", { ammonia: 1, nitrite: 0, nitrate: 30 });
    expect(recentReadings(tested(old), now)).toEqual({ ammonia: 1 });
    const cleared = test("2026-04-03T09:00:00Z", { ammonia: 0 });
    expect(recentReadings(tested(old, cleared), now)).toBeNull();
    expect(recentReadings(tested(...tests), now)).toEqual({ ammonia: 1, nitrite: 0, ph: 7.2 });
  });
});

describe("toxinState", () => {
  it("does not let a test of one toxin hide the other", () => {
    const state = toxinState(
      tested(
        test("2026-06-13T09:00:00Z", { ammonia: 0, nitrite: 2 }),
        test("2026-06-14T09:00:00Z", { ammonia: 0 }),
      ),
    );
    expect(state).toMatchObject({ ammonia: 0, nitrite: 2 });
    expect(state.response).toMatchObject({ percent: 50, shows: ["nitrite"] });
  });

  it("takes pH and temperature from around the same time, or else from the plan", () => {
    const ammonia = test("2026-06-14T09:00:00Z", { ammonia: 6 });
    const near = toxinState(tested(test("2026-06-12T09:00:00Z", { ph: 6.4 }), ammonia));
    expect(near).toMatchObject({ ph: 6.4, tempC: 25, measuredPh: true });
    expect(near.response?.trapped).toBe(true);
    const far = toxinState(tested(test("2026-01-12T09:00:00Z", { ph: 6.4 }), ammonia));
    expect(far).toMatchObject({ ph: 7, measuredPh: false });
    expect(far.response?.trapped).toBe(false);
  });

  it("has nothing to say without tests", () => {
    expect(toxinState(tested()).response).toBeNull();
  });
});

describe("readiness", () => {
  const clean = test("2026-06-14T09:00:00Z", { ammonia: 0, nitrite: 0 });

  it("goes by the stage and the tests", () => {
    expect(readiness({ ...tested(clean), status: "planning" }, kb, now)).toEqual({
      state: "planned",
    });
    expect(readiness({ ...tested(clean), status: "cycling" }, kb, now)).toEqual({
      state: "cycling",
    });
    expect(readiness(tested(clean), kb, now)).toEqual({ state: "ready" });
    expect(readiness(tested(test(clean.at, { ammonia: 0 })), kb, now)).toEqual({
      state: "untested",
      missing: ["nitrite"],
    });
  });

  it("names the higher toxin, and holds animals back at any trace", () => {
    const both = test(clean.at, { ammonia: 0.5, nitrite: 1 });
    expect(readiness(tested(both), kb, now)).toEqual({ state: "toxic", toxin: "nitrite", ppm: 1 });
    const trace = test(clean.at, { ammonia: 0.24, nitrite: 0.1, ph: 8.7, tempC: 27 });
    expect(readiness(tested(trace), kb, now)).toEqual({
      state: "toxic",
      toxin: "ammonia",
      ppm: 0.24,
    });
  });
});

describe("animals inside", () => {
  const starting = (over: Partial<TankDesign> = {}): TankDesign => ({
    ...fixtureTank({ status: "cycling" }),
    livestock: [{ speciesId: "neon-tetra", count: 10 }],
    ...over,
  });

  it("is settled by a date or a finished job, not by the list alone", () => {
    expect(animalsInside(starting({ status: "running" }))).toBe("yes");
    expect(animalsInside(starting({ status: "planning" }))).toBe("no");
    expect(animalsInside(starting({ livestock: [] }))).toBe("no");
    expect(animalsInside(starting())).toBe("unsure");
    const dated = [{ speciesId: "neon-tetra", count: 10, addedAt: "2026-06-01" }];
    expect(animalsInside(starting({ livestock: dated }))).toBe("yes");
    expect(animalsInside(starting({ tasksDone: { "setup-animals-1": "2026-06-02" } }))).toBe("yes");
    expect(animalsInside(starting({ tasksDone: { "setup-fill": "2026-06-02" } }))).toBe("unsure");
  });

  it("keeps animals out while the water is toxic or the filter new, but not for lack of a test", () => {
    expect(notReady(starting(), kb)).toBe("cycling");
    expect(notReady(starting({ status: "planning" }), kb)).toBeNull();
    expect(notReady(starting({ status: "running", tests: [] }), kb)).toBeNull();
    const trace = [test("2026-06-14T09:00:00Z", { ammonia: 0, nitrite: 0.1 })];
    expect(notReady(starting({ status: "running", tests: trace }), kb)).toBe("unsafe");
  });

  it("counts any other recent reading that needs attention, until a newer one clears it", () => {
    const zero = { ammonia: 0, nitrite: 0 };
    const at = "2026-06-14T09:00:00Z";
    const stock = [{ speciesId: "neon-tetra", count: 10 }];
    const after = (values: Partial<WaterTest>) =>
      readiness({ ...tested(test(at, { ...zero, ...values })), livestock: stock }, kb, now);
    expect(after({ tempC: 34 })).toEqual({ state: "reading", measure: "tempC" });
    expect(after({ nitrate: 160 })).toEqual({ state: "reading", measure: "nitrate" });
    expect(after({ kh: 0 })).toEqual({ state: "reading", measure: "kh" });
    expect(after({ ph: 8.6 })).toEqual({ state: "reading", measure: "ph" });
    expect(after({ tempC: 25, nitrate: 20, kh: 3, ph: 7 })).toEqual({ state: "ready" });
    // Angelfish and goldfish share no temperature. Between their ranges nothing is gained by waiting.
    const clash = [
      { speciesId: "angelfish", count: 2 },
      { speciesId: "common-goldfish", count: 2 },
    ];
    const mixed = (tempC: number) =>
      readiness({ ...tested(test(at, { ...zero, tempC })), livestock: clash }, kb, now);
    expect(mixed(40)).toEqual({ state: "reading", measure: "tempC" });
    expect(mixed(10)).toEqual({ state: "reading", measure: "tempC" });
    expect(mixed(23)).toEqual({ state: "ready" });
    const old = test("2026-05-01T09:00:00Z", { tempC: 34 });
    expect(readiness({ ...tested(old, test(at, zero)), livestock: stock }, kb, now)).toEqual({
      state: "ready",
    });
  });
});
