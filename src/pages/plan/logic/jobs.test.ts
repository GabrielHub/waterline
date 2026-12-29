import { describe, expect, it } from "vite-plus/test";
import type { BudgetLine } from "../../../domain/budget";
import { budget } from "../../../domain/budget";
import { fixtureKb, runningTank } from "../../../domain/planning.fixtures";
import { schedule } from "../../../domain/schedule";
import { groupOf, nextJob, rhythmOf } from "./jobs";
import { costsOf } from "./sizing";
import { ownedNames, sumsOf } from "./sums";

const kb = fixtureKb();
const now = new Date("2026-05-20T12:00:00Z");
const poisoned = runningTank({
  tests: [{ id: "1", at: "2026-05-19T09:00:00Z", ammonia: 0.5, nitrite: 0 }],
});

describe("jobs", () => {
  const tasks = schedule(poisoned, kb, { now });
  const urgent = tasks.find((t) => t.id === "urgent-change");

  it("puts what a bad test asks for first, with the day of that test", () => {
    expect(urgent && groupOf(urgent, true)).toBe("due");
    expect(urgent && rhythmOf(urgent)).toMatch(/from your test on 19 May/);
  });

  it("has nothing due in a tank without water", () => {
    expect(tasks.map((t) => groupOf(t, false))).not.toContain("due");
  });

  it("names the nearest job that is not a daily one", () => {
    const next = nextJob(tasks);
    const later = tasks.filter((t) => t.everyDays !== 1 && (t.dueIn ?? 0) > 0);
    expect(next?.dueIn).toBe(Math.min(...later.map((t) => t.dueIn ?? 0)));
    expect(nextJob([])).toBeUndefined();
  });

  it("gives no time for leaving out a meal", () => {
    const feed = tasks.find((t) => t.id === "feed");
    expect(feed && rhythmOf(feed)).not.toMatch(/ min/);
  });
});

describe("the parts of the setup costs", () => {
  const { oneOff, setup } = budget(poisoned, kb, costsOf(poisoned));

  it("add up to the total and leave nothing out", () => {
    const sums = sumsOf(oneOff);
    expect(sums.flatMap((s) => s.lines)).toHaveLength(oneOff.length);
    expect(sums.reduce((all, s) => all + s.low, 0)).toBeCloseTo(setup.low, 5);
    expect(sums.reduce((all, s) => all + s.high, 0)).toBeCloseTo(setup.high, 5);
  });

  it("names what is there already", () => {
    const owned = oneOff.map((l): BudgetLine => ({ ...l, owned: l.id === "tank" }));
    expect(ownedNames(owned)).toHaveLength(1);
    expect(ownedNames(oneOff.map((l) => ({ ...l, owned: false })))).toEqual([]);
  });
});
