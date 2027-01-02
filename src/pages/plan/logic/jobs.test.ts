import { describe, expect, it } from "vite-plus/test";
import { fixtureKb, runningTank } from "../../../domain/planning.fixtures";
import { schedule } from "../../../domain/schedule";
import { shoppingList } from "../../../domain/shopping";
import type { TankDesign } from "../../../domain/types";
import { METRIC } from "../../../domain/units";
import { dayBefore } from "../shared/dates";
import { dueJobs, groupOf, nextJob, rhythmOf, todayText } from "./jobs";
import { isBought, nextTrip, toStart } from "./shopping";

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

describe("the jobs of the day", () => {
  const late = schedule(
    runningTank({ tasksDone: { "water-change": "2026-05-01T12:00:00Z" } }),
    kb,
    { now },
  );

  it("are those of today and those that are late", () => {
    const due = dueJobs(late);
    expect(due.map((t) => t.id)).toContain("water-change");
    expect(due.every((t) => t.dueIn !== null && t.dueIn <= 0)).toBe(true);
    expect(due).toHaveLength(late.filter((t) => t.overdue || t.dueIn === 0).length);
  });

  it("say how late they are and how long they take", () => {
    const change = late.find((t) => t.id === "water-change");
    expect(change && todayText(change)).toMatch(/^\d+ days overdue, \d+ min$/);
    const feed = late.find((t) => t.id === "feed");
    expect(feed && todayText(feed)).toMatch(/^\d+ min$/);
  });

  it("move their next turn with the day they were done", () => {
    const on = (day: string) =>
      schedule(runningTank({ tasksDone: { "water-change": day } }), kb, { now }).find(
        (t) => t.id === "water-change",
      )?.dueIn;
    expect(on(now.toISOString())).toBe((on(dayBefore(now)) ?? 0) + 1);
  });
});

describe("the trips to the shop", () => {
  const plan: TankDesign = { ...runningTank(), status: "planning", startedAt: null };
  const list = shoppingList(plan, kb, METRIC);

  it("start with the first that is not done", () => {
    const [first, second] = list.trips;
    expect(nextTrip(list)?.id).toBe(first.id);
    const done = { ...first, items: first.items.map((item) => ({ ...item, owned: true })) };
    expect(isBought(first)).toBe(false);
    expect(isBought(done)).toBe(true);
    expect(nextTrip({ trips: [done, second] })?.id).toBe(second.id);
    expect(nextTrip({ trips: [done] })).toBeNull();
  });

  it("ask nothing more of a tank that only waits for its animals and their food", () => {
    const [first, ...later] = list.trips;
    expect(toStart(list)).toEqual({ low: first.low, high: first.high });
    expect(later.some(({ high }) => high > 0)).toBe(true);
    expect(toStart({ trips: [{ ...first, low: 0, high: 0 }, ...later] }).high).toBe(0);
  });
});
