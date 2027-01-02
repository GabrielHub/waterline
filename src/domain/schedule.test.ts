import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { FILTER_READY, FILTER_READY_WITH_ANIMALS } from "../copy/chemistry";
import { SCHEDULE_COPY } from "../copy/schedule";
import articles from "../data/kb/articles.json";
import { FLUSH_PERCENT, forecast } from "./chemistry";
import { fixtureKb, runningTank } from "./planning.fixtures";
import { schedule, scheduleSummary, stockingOrder } from "./schedule";
import type { Task } from "./schedule";
import type { EquipmentSpec, TankDesign, WaterTest } from "./types";

const kb = fixtureKb();
/** Half past nine where the reader is, wherever that may be. */
const now = new Date("2026-06-15T09:30:00");
const plan = (over: Partial<TankDesign> = {}): Task[] => schedule(runningTank(over), kb, { now });
const find = (tasks: Task[], id: string): Task => {
  const task = tasks.find((t) => t.id === id);
  if (!task) throw new Error(`No task ${id}`);
  return task;
};
const ids = (tasks: Task[]): string[] => tasks.map((t) => t.id);
const gear = (over: Partial<EquipmentSpec>): Partial<TankDesign> => ({
  equipment: { ...runningTank().equipment, ...over },
});

describe("after a bad test", () => {
  const at = "2026-06-15T08:00:00";
  const bad = (over: Partial<TankDesign> = {}, values: Partial<WaterTest> = {}): Task[] =>
    plan({ tests: [{ id: "a", at, ammonia: 1, nitrite: 0, ...values }], ...over });

  test("the water change comes first, once, with the date of the test", () => {
    const [first, ...others] = bad({ tasksDone: { "water-change": "2026-05-01" } });
    expect(first).toMatchObject({ id: "urgent-change", frequency: "Once", dueIn: 0, basedOn: at });
    expect(first.title).toMatch(/^Change 50% of the water today \(\d+ L\)$/);
    expect(first.why).toContain("Your last test read 1 ppm ammonia.");
    // It takes the place of the regular one, which was late as well.
    expect(find(others, "water-change")).toMatchObject({ overdue: false, lastDone: "2026-05-01" });
    expect(find(others, "water-change").dueIn).toBeGreaterThan(0);
  });

  test("a change from before the test does not count, one from after it does", () => {
    const early = bad({ tasksDone: { "urgent-change": "2026-06-15T07:00:00" } });
    expect(early[0]).toMatchObject({ id: "urgent-change", lastDone: null });
    const late = bad({ tasksDone: { "urgent-change": "2026-06-15T09:00:00" } });
    expect(find(late, "urgent-change")).toMatchObject({ due: null });
    expect(find(late, "water-change").lastDone).toBe("2026-06-15T09:00:00");
  });

  test("feeding stops until the test reads zero, not every day", () => {
    expect(find(bad(), "feed").frequency).toBe("Until ammonia reads 0");
    expect(find(bad({}, { nitrite: 1 }), "feed").frequency).toBe(
      "Until ammonia and nitrite read 0",
    );
    const clean = find(bad({}, { ammonia: 0 }), "feed");
    expect(clean).toMatchObject({ title: "Feed the animals", frequency: "Every day" });
  });

  test("ammonia in a tank without animals asks for nothing", () => {
    const tasks = bad({ status: "cycling", startedAt: "2026-06-01", livestock: [] });
    expect(ids(tasks)).not.toContain("urgent-change");
  });
});

describe("a tank that holds water", () => {
  test("was filled on the day it was started", () => {
    const tasks = plan({ status: "cycling", startedAt: "2026-06-13" });
    expect(find(tasks, "setup-fill")).toMatchObject({ lastDone: "2026-06-13", due: null });
    expect(ids(plan({ status: "cycling", startedAt: null }))).not.toContain("setup-fill");
    expect(find(plan({ status: "planning" }), "setup-fill").lastDone).toBeNull();
  });
});

describe("a running tank", () => {
  test("has daily, weekly and monthly work, each with minutes and a reason", () => {
    const tasks = plan();
    expect(ids(tasks)).toEqual(
      expect.arrayContaining(["feed", "check", "water-change", "glass", "filter", "trim"]),
    );
    expect(ids(tasks)).not.toContain("cycle-test");
    for (const t of tasks) {
      expect(t.minutes).toBeGreaterThan(0);
      expect(t.why.length).toBeGreaterThan(10);
      expect(t.title).not.toMatch(/[—!→]|undefined|NaN/);
      expect(t.why).not.toMatch(/[—!→]|undefined|NaN/);
    }
  });

  test("adds the work that CO2, open tops and shrimp bring", () => {
    expect(ids(plan(gear({ co2: "injected" })))).toEqual(
      expect.arrayContaining(["co2-check", "co2-bottle"]),
    );
    expect(ids(plan(gear({ co2: "none" })))).not.toContain("co2-check");
    const { tank } = runningTank();
    expect(ids(plan({ tank: { ...tank, lid: false } }))).toContain("top-up");
    expect(ids(plan({ tank: { ...tank, lid: true } }))).not.toContain("top-up");
    expect(ids(plan())).not.toContain("minerals");
    expect(ids(plan({ livestock: [{ speciesId: "cherry-shrimp", count: 10 }] }))).toContain(
      "minerals",
    );
  });

  describe("with a recent test", () => {
    const at = "2026-06-14T18:00:00";
    const after = (values: Partial<WaterTest>, over: Partial<TankDesign> = {}): Task[] =>
      plan({ tests: [{ id: "a", at, ...values }], ...over });
    const zero = { ammonia: 0, nitrite: 0 };

    test("stops the daily meal while ammonia or nitrite is high, and halves it for a trace", () => {
      expect(find(after(zero), "feed").title).toBe("Feed the animals");
      expect(find(after({ ammonia: 2, nitrite: 1 }), "feed").title).toBe(
        "Do not feed the animals today",
      );
      expect(find(after({ ammonia: 0, nitrite: 0.1 }), "feed").title).toBe("Feed lightly");
    });

    test("counts it as the job it does", () => {
      const full = { nitrate: 20, ph: 7, kh: 4 };
      const { lastDone, dueIn, everyDays } = find(after(full), "test-water");
      expect(lastDone).toBe(at);
      expect(dueIn).toBe((everyDays ?? 0) - 1);
      expect(find(after({ nitrate: 20 }), "test-water").lastDone).toBeNull();
      const done = { "test-water": "2026-06-15T08:00:00" };
      expect(find(after(full, { tasksDone: done }), "test-water").lastDone).toBe(
        done["test-water"],
      );
    });
  });

  test("names the tank's own nitrate target, and only where water changes can reach it", () => {
    const { water } = runningTank();
    const shrimp = [{ speciesId: "cherry-shrimp", count: 20 }];
    const why = (over: Partial<TankDesign>): string => find(plan(over), "water-change").why;
    expect(why({})).toContain("keep nitrate below 40 ppm");
    expect(why({ livestock: shrimp })).toContain("keep nitrate below 20 ppm");
    const highTap = why({ livestock: shrimp, water: { ...water, tapNitrate: 25 } });
    expect(highTap).toContain("already contains 25 ppm of nitrate");
    expect(highTap).not.toContain("help keep nitrate below");
  });

  test("an open tank loses the evaporation in the knowledge base", () => {
    // 90 x 45 cm at 25 C: 2.5 mm a day from 0.405 square metres.
    const { tank, water } = runningTank();
    const open = plan({
      tank: { ...tank, lengthCm: 90, widthCm: 45, lid: false },
      water: { ...water, tempC: 25 },
    });
    expect(find(open, "top-up").why).toContain("loses about 7.1 L a week");
  });

  test("explains chloramine only where the tap water has it", () => {
    const { water } = runningTank();
    const why = (tapTreatment: TankDesign["water"]["tapTreatment"]): string =>
      find(plan({ water: { ...water, tapTreatment } }), "water-change").why;
    expect(why("chloramine")).toMatch(/chloramine/i);
    expect(why("none")).not.toMatch(/chlor/i);
    // Not knowing is treated as the worse of the two.
    expect(why("unknown")).toContain("may contain chloramine");
    expect(why("chlorine")).not.toMatch(/chloramine/i);
  });

  test("does not tell everyone to skip a day of food", () => {
    const why = find(plan(), "feed").why;
    expect(why).toMatch(/healthy adult fish can skip/);
    expect(why).toMatch(/Do not skip days for fry, young fish/);
  });

  test("says what to do when the drop checker turns yellow", () => {
    const why = find(plan(gear({ co2: "injected" })), "co2-check").why;
    expect(why).toMatch(/turn it down now/);
    expect(why).toMatch(/one to three hours late/);
  });

  test("leaves plant care out of a tank without plants", () => {
    const tasks = ids(plan({ plantLevel: "none", plants: [] }));
    for (const id of ["trim", "fertilise", "root-tabs"]) expect(tasks).not.toContain(id);
  });

  test("offers root tabs for root feeders in plain sand, not in soil", () => {
    const plants = [{ plantId: "amazon-sword", count: 2 }];
    expect(ids(plan({ plants, substrateId: "natural-sand" }))).toContain("root-tabs");
    expect(ids(plan({ plants, substrateId: "aqua-soil" }))).not.toContain("root-tabs");
  });
});

describe("due dates", () => {
  test("follow the last time a job was done", () => {
    const tasks = plan({
      startedAt: "2026-01-01",
      tasksDone: { "water-change": "2026-06-14T18:00:00", glass: "2026-06-01T18:00:00" },
    });
    const change = find(tasks, "water-change");
    expect(change.lastDone).toBe("2026-06-14T18:00:00");
    expect(change.due).toBe(
      new Date(Date.parse("2026-06-14") + (change.everyDays ?? 0) * 86_400_000)
        .toISOString()
        .slice(0, 10),
    );
    expect(change.overdue).toBe(false);
    expect(find(tasks, "glass")).toMatchObject({
      due: "2026-06-08",
      dueIn: -7,
      overdue: true,
    });
  });

  test("count from the start of the tank for jobs never done, and never fall in the past", () => {
    const tasks = plan({ startedAt: "2026-06-01" });
    expect(find(tasks, "glass").due).toBe("2026-06-15");
    for (const t of tasks.filter((x) => x.everyDays)) expect(t.overdue).toBe(false);
  });

  test("are spread out when nothing is known, and come soonest first", () => {
    const tasks = plan({ startedAt: null });
    expect(find(tasks, "check").due).toBe("2026-06-15");
    expect(find(tasks, "glass").due).toBe("2026-06-19");
    const due = tasks.flatMap((t) => t.due ?? []);
    expect(due).toEqual([...due].sort());
  });
});

describe("the day a job is due", () => {
  afterEach(() => void vi.unstubAllEnvs());
  const inZone = (zone: string): void => void vi.stubEnv("TZ", zone);
  /** A job in a tank that has run for long, last done and looked at in the reader's own time. */
  const seen = (id: string, at: Date, done?: Date): Task =>
    find(
      schedule(
        runningTank({
          startedAt: null,
          tasksDone: done ? { [id]: done.toISOString() } : {},
        }),
        kb,
        { now: at },
      ),
      id,
    );

  test("is today for daily work nobody has ticked off, at any hour and in any time zone", () => {
    for (const zone of ["America/Los_Angeles", "UTC", "Asia/Kolkata", "Pacific/Auckland"]) {
      inZone(zone);
      for (const at of [new Date(2026, 11, 27, 0, 1), new Date(2026, 11, 27, 23, 59)])
        expect(seen("feed", at), zone).toMatchObject({
          due: "2026-12-27",
          dueIn: 0,
          overdue: false,
        });
    }
  });

  test("moves on at midnight, not a day after the job was done", () => {
    inZone("America/Los_Angeles");
    const late = new Date(2026, 11, 27, 23, 50);
    expect(seen("feed", new Date(2026, 11, 27, 23, 55), late).dueIn).toBe(1);
    expect(seen("feed", new Date(2026, 11, 28, 0, 5), late)).toMatchObject({
      dueIn: 0,
      overdue: false,
    });
    expect(seen("feed", new Date(2026, 11, 29, 0, 5), late)).toMatchObject({
      dueIn: -1,
      overdue: true,
    });
  });

  test("keeps to whole days when the clocks change", () => {
    inZone("America/New_York");
    // Forward on 8 March and back on 1 November 2026.
    for (const [month, day] of [
      [2, 6],
      [9, 30],
    ]) {
      const done = new Date(2026, month, day, 23, 30);
      for (const [after, dueIn] of [
        [2, 5],
        [7, 0],
        [8, -1],
      ])
        for (const hour of [0, 23])
          expect(seen("glass", new Date(2026, month, day + after, hour, 30), done).dueIn).toBe(
            dueIn,
          );
    }
  });

  test("has no day when the record of the job holds no date", () => {
    const tasks = plan({ tasksDone: { glass: "last week" } });
    expect(find(tasks, "glass")).toMatchObject({ due: null, dueIn: null, overdue: false });
  });
});

describe("starting a tank", () => {
  const start: Partial<TankDesign> = { status: "cycling", startedAt: "2026-06-13" };

  test("tops ammonia up two days after the first dose, never together with it", () => {
    const fresh = { status: "cycling", startedAt: "2026-06-11" } as const;
    const waiting = plan({ ...fresh, tasksDone: {} });
    expect(find(waiting, "setup-ammonia").overdue).toBe(true);
    expect(find(waiting, "cycle-dose").dueIn).toBe(2);
    const dosed = plan({ ...fresh, tasksDone: { "setup-ammonia": "2026-06-14" } });
    expect(find(dosed, "cycle-dose").dueIn).toBe(1);
  });

  test("asks for no more ammonia on a day when the test shows enough of it", () => {
    const tested = (ammonia: number, nitrite: number) =>
      find(
        plan({
          status: "cycling",
          startedAt: "2026-06-01",
          tasksDone: { "setup-ammonia": "2026-06-02" },
          tests: [{ id: "a", at: "2026-06-15T08:00:00", ammonia, nitrite }],
        }),
        "cycle-dose",
      ).dueIn;
    expect(tested(0, 1)).toBeLessThanOrEqual(0);
    expect(tested(2, 0)).toBe(1);
    expect(tested(0, 4)).toBe(1);
  });

  test("asks nobody to count animals before they are in the tank", () => {
    const daily = (over: Partial<TankDesign>) =>
      find(plan({ status: "cycling", tasksDone: {}, ...over }), "check").title;
    expect(daily({})).toBe(SCHEDULE_COPY.tasks.checkEmpty.title);
    expect(daily({ tasksDone: { "setup-animals-1": "2026-06-14" } })).toBe(
      SCHEDULE_COPY.tasks.check.title,
    );
  });

  test("lists the setup in order, with animals only after the filter is ready", () => {
    const tasks = plan(start);
    expect(ids(tasks)).toEqual(expect.arrayContaining(["setup-fill", "cycle-test", "cycle-dose"]));
    expect(ids(tasks)).not.toContain("feed");
    const flush = find(tasks, "setup-flush").due ?? "";
    const first = find(tasks, "setup-animals-1").due ?? "";
    expect(first > flush).toBe(true);
    expect(first >= "2026-06-27").toBe(true);
    expect((find(tasks, "setup-animals-2").due ?? "") > first).toBe(true);
  });

  test("puts the conditions in the titles, because a printed plan has only those", () => {
    const tasks = plan(start);
    for (const id of ["setup-ammonia", "cycle-dose"])
      expect(find(tasks, id).title).toMatch(/only if the tank has no animals$/);
    expect(find(tasks, "setup-animals-1").title).toMatch(
      /^Add .* if ammonia and nitrite both read 0$/,
    );
    expect(find(tasks, "setup-flush").title).toBe(
      `Change ${FLUSH_PERCENT}% of the water once the filter is ready`,
    );
    for (const id of ["setup-flush", "cycle-test"])
      expect(find(tasks, id).why).toContain(FILTER_READY);
  });

  test("says how new animals move in, and that later groups are better kept apart first", () => {
    const say = SCHEDULE_COPY.setup.addAnimals.arrive;
    const [one, two] = ["setup-animals-1", "setup-animals-2"];
    const tasks = plan(start);
    expect(find(tasks, one).why).toContain(say.first);
    expect(find(tasks, one).guides).toEqual(["acclimation-methods"]);
    expect(find(tasks, two).why).toContain(say.joining);
    expect(find(tasks, two).guides).toEqual(["quarantine-tank", "acclimation-methods"]);
    for (const guide of find(tasks, two).guides ?? [])
      expect(articles.map((a) => a.id)).toContain(guide);
    expect(tasks.filter((t) => t.guides).every((t) => t.id.startsWith("setup-animals-"))).toBe(
      true,
    );
  });

  test("gives no date for animals when the filter never gets ready", () => {
    const { water } = runningTank();
    const tasks = plan({
      ...start,
      ...gear({ filterType: "none" }),
      water: { ...water, tempC: 6 },
    });
    expect(find(tasks, "setup-run").due).not.toBeNull();
    for (const id of ["setup-flush", "setup-animals-1"]) expect(find(tasks, id).due).toBeNull();
  });

  describe("with animals already in it", () => {
    const [first, ...others] = runningTank().livestock;
    const dated = (more: Partial<TankDesign> = {}): Partial<TankDesign> => ({
      ...start,
      livestock: [{ ...first, addedAt: "2026-06-13" }, ...others],
      ...more,
    });

    test("asks for daily tests and light feeding, and never for ammonia", () => {
      const tasks = plan(dated());
      for (const id of ["setup-fill", "setup-run", "setup-ammonia", "setup-flush", "cycle-dose"])
        expect(ids(tasks), id).not.toContain(id);
      const test = find(tasks, "cycle-test");
      expect(test).toMatchObject({ everyDays: 1, due: "2026-06-15" });
      expect(test.why).toContain(FILTER_READY_WITH_ANIMALS);
      expect(test.why).toMatch(/shows at all, change 25%.*0.5 ppm, change 50%/);
      expect(find(tasks, "feed")).toMatchObject({ title: "Feed lightly", everyDays: 1 });
      for (const t of tasks) expect(`${t.title} ${t.why}`).not.toMatch(/add(ing)? ammonia/i);
    });

    test("gives half the usual food to the ones that are in", () => {
      const grams = (tasks: Task[]): number =>
        Number(
          /About ([\d.]+) g|Allow about ([\d.]+) g/
            .exec(find(tasks, "feed").why)
            ?.slice(1)
            .find(Boolean),
        );
      const many = [{ speciesId: "cardinal-tetra", count: 200 }];
      const usual = grams(plan({ livestock: many }));
      const light = grams(
        plan(dated({ livestock: [{ ...many[0], addedAt: "2026-06-13" }, ...others] })),
      );
      expect(light).toBeGreaterThan(0);
      expect(light / usual).toBeCloseTo(0.5, 1);
    });

    test("lets the others in two weeks after the filter keeps up", () => {
      const design = runningTank(dated());
      const ready = forecast(design, kb, { days: 120 }).find((p) => p.phase !== "cycling")?.day;
      const next = find(plan(dated()), "setup-animals-1");
      expect(next.title).not.toContain(kb.speciesById.get(first.speciesId)?.name);
      expect(Date.parse(next.due ?? "")).toBe(
        Date.parse("2026-06-13") + ((ready ?? NaN) + 1 + 14) * 86_400_000,
      );
    });

    test("keeps the dates of a fishless start once its first group is in", () => {
      const before = plan({ ...start, startedAt: "2026-05-01" });
      const done = { "setup-ammonia": "2026-05-02", "setup-animals-1": "2026-06-10" };
      const after = plan({ ...start, startedAt: "2026-05-01", tasksDone: done });
      expect(find(after, "setup-animals-1")).toMatchObject({ lastDone: "2026-06-10", due: null });
      expect(find(after, "setup-animals-2").due).toBe(find(before, "setup-animals-2").due);
      expect(find(after, "setup-ammonia").lastDone).toBe("2026-05-02");
      expect(ids(after)).not.toContain("cycle-dose");
      expect(find(after, "cycle-test").everyDays).toBe(1);
      expect(find(after, "feed").title).toBe("Feed the animals");
    });
  });

  test("starts only the equipment that is there", () => {
    const run = (over: Partial<EquipmentSpec>) =>
      plan({ ...start, ...gear(over) }).find((t) => t.id === "setup-run")?.title;
    expect(run({ heater: true })).toBe("Start the filter and heater");
    expect(run({ heater: false })).toBe("Start the filter");
    expect(run({ heater: true, filterType: "none" })).toBe("Start the heater");
    expect(run({ heater: false, filterType: "none" })).toBeUndefined();
    const check = (heater: boolean) => find(plan(gear({ heater })), "equipment");
    expect(check(true).title).toContain("heater");
    expect(`${check(false).title} ${check(false).why}`).not.toMatch(/heater/);
  });

  test("a plan has no dates yet", () => {
    for (const t of plan({ status: "planning", startedAt: null })) expect(t.due).toBeNull();
  });
});

describe("stocking order", () => {
  const order = (livestock: TankDesign["livestock"]) =>
    stockingOrder(runningTank({ livestock }), kb);

  test("puts hardy animals first and territorial ones last", () => {
    const stages = order([
      { speciesId: "electric-yellow-cichlid", count: 6 },
      { speciesId: "cherry-shrimp", count: 10 },
      { speciesId: "zebra-danio", count: 10 },
      { speciesId: "cardinal-tetra", count: 20 },
    ]);
    const week = (id: string): number =>
      stages.find((s) => s.animals.some((a) => a.speciesId === id))?.week ?? -1;
    expect(week("zebra-danio")).toBe(0);
    expect(week("electric-yellow-cichlid")).toBe(stages[stages.length - 1].week);
    expect(week("cherry-shrimp")).toBeGreaterThan(0);
  });

  test("calls the first group hardy only when it is", () => {
    expect(order([{ speciesId: "zebra-danio", count: 10 }])[0].why).toMatch(/are hardy/);
    const sensitive = order([{ speciesId: "otocinclus", count: 6 }])[0].why;
    expect(sensitive).not.toMatch(/hardy/);
    expect(sensitive).toMatch(/Test every day/);
  });

  test("adds every animal once and never splits a school below its group size", () => {
    const livestock = [
      { speciesId: "cardinal-tetra", count: 40 },
      { speciesId: "bronze-corydoras", count: 6 },
    ];
    const added = order(livestock).flatMap((s) => s.animals);
    for (const { speciesId, count } of livestock) {
      const parts = added.filter((a) => a.speciesId === speciesId).map((a) => a.count);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(count);
      for (const part of parts)
        expect(part).toBeGreaterThanOrEqual(kb.speciesById.get(speciesId)?.minGroup ?? 0);
    }
  });

  test("handles an empty tank and unknown animals", () => {
    expect(order([])).toEqual([]);
    expect(order([{ speciesId: "not-in-the-library", count: 3 }])).toEqual([]);
  });
});

describe("weekly time", () => {
  test("adds repeating work up and compares it with the goal", () => {
    const relaxed = runningTank();
    const tasks = schedule(relaxed, kb, { now });
    const enough = scheduleSummary(
      { ...relaxed, goals: { ...relaxed.goals, minutesPerWeek: 200 } },
      tasks,
    );
    expect(enough.fits).toBe(true);
    expect(enough.minutesPerWeek).toBeGreaterThan(20);
    expect(enough.minutesPerWeek).toBeLessThan(120);
    const short = scheduleSummary(
      { ...relaxed, goals: { ...relaxed.goals, minutesPerWeek: 10 } },
      tasks,
    );
    expect(short.fits).toBe(false);
    expect(short.goalMinutes).toBe(10);
  });

  test("a high-tech tank takes more time than a simple one", () => {
    const minutes = (design: TankDesign): number =>
      scheduleSummary(design, schedule(design, kb, { now })).minutesPerWeek;
    expect(minutes(runningTank(gear({ co2: "injected", lightLevel: "high" })))).toBeGreaterThan(
      minutes(runningTank({ plantLevel: "none", plants: [] })),
    );
  });
});
