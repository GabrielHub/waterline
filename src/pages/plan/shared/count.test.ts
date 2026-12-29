import { describe, expect, it } from "vite-plus/test";
import { toDoCount } from "./count";

describe("the number in the title", () => {
  it("counts each job of a day, which the steps tell in one line", () => {
    const steps = [{ place: "equipment" }, { place: "jobs" }, { place: "jobs" }] as const;
    const tasks = [
      { overdue: true, dueIn: -3 },
      { overdue: false, dueIn: 0 },
      { overdue: false, dueIn: 0 },
      { overdue: false, dueIn: 4 },
      { overdue: false, dueIn: null },
    ];
    expect(toDoCount(steps, tasks)).toBe(4);
  });

  it("counts the steps of a tank that has no jobs yet", () => {
    expect(toDoCount([{ place: "water" }], null)).toBe(1);
    expect(toDoCount([{ place: "costs" }, { place: "jobs" }], null)).toBe(2);
    expect(toDoCount([], null)).toBe(0);
  });
});
