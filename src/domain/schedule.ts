import { waterNowCopy } from "../copy/compatibility";
import { SCHEDULE_COPY } from "../copy/schedule";
import type { Kb } from "../data/kb";
import {
  dailyFood,
  evaporationLitres,
  FLUSH_PERCENT,
  freshSoil,
  plannedNitrate,
  plannedWaterChange,
  readyDay,
  startMethod,
  substrateOf,
} from "./chemistry";
import { dayNumber, dayText } from "./days";
import { hasBed, waterLitres } from "./geometry";
import { nitrateTarget } from "./limits";
import { countName, listNames, pluralName } from "./names";
import { animalsPresent, arrivalDay, stockingOrder } from "./order";
import { ADD_ANIMALS_JOB, animalsInside, newestReadings, toxinState } from "./readings";
import { stocking } from "./stocking";
import { DIRT_ID } from "./substrate";
import { SMALL_CHANGE } from "./toxins";
import type { Preferences, TankDesign, WaterTest } from "./types";
import { fmtWater, METRIC } from "./units";

export { stockingOrder } from "./order";
export type { StockingStage } from "./order";

export interface Task {
  /** Stable key, also used in TankDesign.tasksDone. */
  id: string;
  title: string;
  /** "Every week", "Once". */
  frequency: string;
  /** Null for a one-off job. */
  everyDays: number | null;
  minutes: number;
  why: string;
  lastDone: string | null;
  /** Calendar day of the next time, or null while the tank is only a plan, or once a one-off job is done. */
  due: string | null;
  /** Calendar days from today until it is due: 0 today, negative when it is late. Null without a date. */
  dueIn: number | null;
  overdue: boolean;
  /** For a job that a water test asks for: when that test was taken. */
  basedOn?: string;
  /** Ids of the articles that explain it step by step. */
  guides?: readonly string[];
}

export interface ScheduleOptions {
  now?: Date;
  prefs?: Preferences;
}

/** The one place that decides whether a job is due. Everything that shows a due date reads these. */
function dueOn(at: number | null, today: number): Pick<Task, "due" | "dueIn" | "overdue"> {
  if (at === null || !Number.isFinite(at)) return { due: null, dueIn: null, overdue: false };
  // Twice a week is every three and a half days.
  const day = Math.floor(at);
  return { due: dayText(day), dueIn: day - today, overdue: day < today };
}

/** The later of two dates. */
const latest = (a: string | null, b: string | null): string | null =>
  a && b ? (Date.parse(b) > Date.parse(a) ? b : a) : (a ?? b);

/** Minutes to swap a volume of water: getting everything out, then about 6 litres a minute. */
const waterChangeMinutes = (litres: number): number => Math.round(8 + litres / 6);

const DAY_FOR_FILTER = {
  sponge: 30,
  hob: 30,
  internal: 30,
  canister: 60,
  matten: 180,
  sump: 30,
  none: 0,
};

/** Animals eat about half their usual ration while they start a filter (article fish-in-cycling: feed lightly). */
export const LIGHT_RATION = 0.5;

/** Grams of food for a sentence. A betta or a brood of fry needs less than a tenth of a gram. */
export const gramsText = (grams: number): string =>
  grams < 0.095
    ? Math.max(0.01, grams).toFixed(2)
    : grams < 10
      ? grams.toFixed(1)
      : String(Math.round(grams));

/** The change that a bad test calls for. Always the first job. */
export const URGENT_CHANGE_JOB = "urgent-change";

/** The day on which the filter of this plan is ready. No date at all is better than one it is unlikely to meet. */
export const filterReadyDay = (design: TankDesign, kb: Kb): number | null =>
  readyDay(design, kb, true);

/** Plants go in while the tank is being filled, which is the first job of every plan. */
export const PLANTING_DAY: number = 0;

/** Plants that feed through their roots, in a bed that holds nothing for them. */
export const needsRootTabs = (design: TankDesign, kb: Kb): boolean =>
  design.plantLevel !== "none" &&
  hasBed(design) &&
  !substrateOf(design, kb)?.nutrientRich &&
  design.plants.some(
    ({ plantId, count }) => count > 0 && kb.plantsById.get(plantId)?.richSubstrate,
  );

/** All jobs for this tank in its present stage, soonest first. */
export function schedule(design: TankDesign, kb: Kb, options: ScheduleOptions = {}): Task[] {
  const { now = new Date(), prefs = METRIC } = options;
  const say = SCHEDULE_COPY.tasks;
  const today = dayNumber(now);
  const { status, water, equipment, startedAt, tasksDone } = design;
  const started = startedAt ? dayNumber(startedAt) : NaN;
  const ageDays = Number.isFinite(started)
    ? Math.max(0, today - started)
    : status === "running"
      ? Infinity
      : 0;
  const animals = design.livestock.flatMap(({ speciesId, count }) => {
    const species = kb.speciesById.get(speciesId);
    return species && count > 0 ? [{ species, count }] : [];
  });
  const plants = design.plants.flatMap(({ plantId, count }) => {
    const plant = kb.plantsById.get(plantId);
    return plant && count > 0 ? [plant] : [];
  });
  const planted = design.plantLevel !== "none";
  const hasShrimp = animals.some(({ species }) => species.kind === "shrimp");
  const litres = waterLitres(design);
  const { percent: stocked } = stocking(design, kb);
  const substrate = substrateOf(design, kb);
  const bed = hasBed(design);
  const soil = substrate?.nutrientRich ?? false;
  const dirted = substrate?.id === DIRT_ID;
  const cycling = status !== "running";
  const toxins = toxinState(design);
  // In a tank without animals ammonia is there on purpose.
  const response = animalsInside(design) === "yes" ? toxins.response : null;
  const shows = response?.shows ?? [];
  const newest = newestReadings(design.tests);
  const badTest = shows.reduce<string | null>(
    (a, name) => latest(a, newest[name]?.at ?? null),
    null,
  );
  const changed = tasksDone[URGENT_CHANGE_JOB] ?? null;
  /** The change that this test asks for was made. One from before the test does not count. */
  const isChanged = Boolean(changed && badTest && Date.parse(changed) >= Date.parse(badTest));
  const tasks: Task[] = [];

  /** The day of the newest saved test that covers what a job asks for. It does the job, ticked off or not. */
  const testedOn = (covers: (test: WaterTest) => boolean): string | null =>
    design.tests.filter(covers).reduce<string | null>((a, { at }) => latest(a, at), null);
  const repeat = (
    id: string,
    title: string,
    everyDays: number,
    minutes: number,
    why: string,
    tested: string | null = null,
  ): void => {
    const done = latest(tasksDone[id] ?? null, tested);
    let due: number | null = null;
    if (status !== "planning") {
      if (done) due = dayNumber(done) + everyDays;
      else if (everyDays === 1) due = today;
      else if (Number.isFinite(started))
        // The next turn counted from the day the tank was started, never in the past.
        due = started + Math.max(1, Math.ceil((today - started) / everyDays)) * everyDays;
      // No history at all: half an interval is the average wait, and it spreads the jobs out.
      else due = today + Math.ceil(everyDays / 2);
    }
    tasks.push({
      id,
      title,
      frequency: SCHEDULE_COPY.every.days(everyDays),
      everyDays,
      minutes,
      why,
      lastDone: done,
      ...dueOn(due, today),
    });
  };
  const once = (
    id: string,
    title: string,
    minutes: number,
    why: string,
    day: number | null,
  ): void => {
    const done = tasksDone[id] ?? null;
    const at = !done && day !== null && Number.isFinite(started) ? started + day : null;
    tasks.push({
      id,
      title,
      frequency: SCHEDULE_COPY.every.once,
      everyDays: null,
      minutes,
      why,
      lastDone: done,
      ...dueOn(at, today),
    });
  };

  if (response) {
    const share = (percent: number): string => fmtWater((litres * percent) / 100, prefs);
    const text = say.urgentChange;
    const reading = listNames(
      shows.map((name) =>
        waterNowCopy.toxin(name, String(Math.round((toxins[name] ?? 0) * 100) / 100)),
      ),
    );
    tasks.push({
      id: URGENT_CHANGE_JOB,
      title: response.trapped
        ? text.trapped
        : text.title(response.percent, share(response.percent)),
      frequency: SCHEDULE_COPY.every.once,
      everyDays: null,
      minutes: waterChangeMinutes((litres * response.percent) / 100),
      why: response.trapped
        ? text.trappedWhy(reading, `${SMALL_CHANGE}% (${share(SMALL_CHANGE)})`)
        : text.why(reading),
      lastDone: isChanged ? changed : null,
      ...dueOn(isChanged ? null : today, today),
      ...(badTest ? { basedOn: badTest } : {}),
    });
  }

  const feed = (grams: number, light = false): void => {
    // Food is waste a few hours later, so a bad test comes before the daily meal.
    if (response?.percent === 50) {
      repeat("feed", say.feedStop.title, 1, 0, say.feedStop.why);
      const stop = tasks[tasks.length - 1];
      stop.frequency = SCHEDULE_COPY.every.until(listNames(shows));
      if (badTest) stop.basedOn = badTest;
      return;
    }
    const lightly = light || response !== null;
    const { title, why } = lightly ? say.feedLightly : say.feed;
    repeat("feed", title, 1, 2, why(gramsText(lightly ? grams * LIGHT_RATION : grams)));
  };
  const toxinsTested = testedOn((t) => t.ammonia !== undefined && t.nitrite !== undefined);

  if (cycling) {
    const setup = SCHEDULE_COPY.setup;
    const inside = animalsInside(design) === "yes";
    // With animals in the water, nothing that comes before them is still to do. Ammonia would even kill them.
    const before: typeof once = (id, ...job) => {
      if (!inside || tasksDone[id]) once(id, ...job);
    };
    const ready = filterReadyDay(design, kb);
    // Once the tank holds water, this was done on the day it was filled. Without that day there is nothing to show.
    const filled = tasksDone["setup-fill"] ?? (inside ? null : startedAt);
    const fill = dirted ? setup.dirted : setup.fill;
    if (status === "planning") before("setup-fill", fill.title, 180, fill.why, 0);
    else if (filled) {
      once("setup-fill", fill.title, 180, fill.why, null);
      tasks[tasks.length - 1].lastDone = filled;
    }
    const filtered = equipment.filterType !== "none";
    const run = equipment.heater ? (filtered ? setup.run : setup.runHeater) : setup.runFilter;
    if (filtered || equipment.heater) before("setup-run", run.title, 20, run.why, 0);
    if (!dirted) before("setup-ammonia", setup.seed.title, 5, setup.seed.why, 1);
    if (planted) once("setup-light", setup.light.title, 2, setup.light.why, 1);
    const flushed = (litres * FLUSH_PERCENT) / 100;
    const stages = stockingOrder(design, kb);
    // The large change removes what the dosing left behind, so it waits for the day before the first animals.
    const wait = stages.length ? arrivalDay(stages[0]) - 1 : 0;
    const flush = wait > 0 ? setup.lateFlush : setup.flush;
    before(
      "setup-flush",
      flush.title(FLUSH_PERCENT),
      waterChangeMinutes(flushed),
      flush.why(fmtWater(flushed, prefs)),
      ready === null ? null : ready + wait,
    );
    const { arrive } = setup.addAnimals;
    stages.forEach((stage, i) => {
      // There is nobody yet whom the first group could make ill.
      const joining = inside || i > 0;
      const names = stage.animals.flatMap(({ speciesId, count }) => {
        const species = kb.speciesById.get(speciesId);
        return species ? [countName(species, count)] : [];
      });
      once(
        `${ADD_ANIMALS_JOB}${i + 1}`,
        setup.addAnimals.title(listNames(names)),
        60,
        [dirted ? setup.growth : "", stage.why, joining ? arrive.joining : arrive.first]
          .filter(Boolean)
          .join(" "),
        ready === null ? null : ready + arrivalDay(stage),
      );
      tasks[tasks.length - 1].guides = joining
        ? ["quarantine-tank", "acclimation-methods"]
        : ["acclimation-methods"];
    });
    if (inside) {
      const food = dailyFood({ ...design, livestock: animalsPresent(design, kb) }, kb).foodGPerDay;
      const test = say.cycleTestWithAnimals;
      repeat("cycle-test", test.title, 1, 5, test.why, toxinsTested);
      feed(food, startMethod(design, kb) === "fish-in");
    } else if (dirted) {
      const settling = freshSoil(design, now);
      const test = settling ? say.soilTest : say.soilProof;
      repeat("cycle-test", test.title, 1, 5, test.why, toxinsTested);
      if (settling) {
        const change = plannedWaterChange(design, kb);
        const volume = (litres * change.percent) / 100;
        repeat(
          "water-change",
          say.waterChange.title(change.percent),
          change.everyDays,
          waterChangeMinutes(volume),
          say.soilChange(fmtWater(volume, prefs)),
        );
      }
    } else {
      repeat("cycle-test", say.cycleTest.title, 2, 5, say.cycleTest.why, toxinsTested);
      const seeded = tasksDone["setup-ammonia"] ?? null;
      repeat("cycle-dose", say.cycleDose.title, 2, 1, say.cycleDose.why, seeded);
      // It tops up the first dose, so both are never due together.
      const waits = !seeded && !tasksDone["cycle-dose"];
      // A test from today or yesterday that already shows enough ammonia, or nitrite that has to fall first.
      const fed = [
        (newest.ammonia?.value ?? 0) >= 0.5 && newest.ammonia,
        (newest.nitrite?.value ?? 0) > 2 && newest.nitrite,
      ].some((reading) => reading && today - dayNumber(reading.at) < 2);
      if (status === "cycling" && (waits || fed))
        Object.assign(tasks[tasks.length - 1], dueOn(today + (waits ? 2 : 1), today));
    }
  } else {
    if (animals.length) feed(dailyFood(design, kb).foodGPerDay);
    const change = plannedWaterChange(design, kb);
    const volume = (litres * change.percent) / 100;
    const target = nitrateTarget(design, kb);
    const amount = fmtWater(volume, prefs);
    const notes = [
      plannedNitrate(design, kb) > target
        ? say.waterChange.highTap(amount, Math.round(water.tapNitrate), target)
        : say.waterChange.why(amount, target),
      water.tapTreatment === "none" ? "" : say.waterChange[water.tapTreatment],
      hasShrimp ? say.waterChange.shrimp : "",
    ].filter(Boolean);
    repeat(
      "water-change",
      say.waterChange.title(change.percent),
      change.everyDays,
      waterChangeMinutes(volume),
      notes.join(" "),
      // The change that a bad test asked for takes the place of a regular one.
      changed,
    );
    if (response && !isChanged)
      Object.assign(tasks[tasks.length - 1], dueOn(today + change.everyDays, today));
    const grain = substrate?.grainMm?.[1] ?? 1;
    repeat(
      "vacuum",
      dirted ? say.vacuum.capTitle : bed ? say.vacuum.title : say.vacuum.bareTitle,
      soil ? 14 : stocked > 90 ? 7 : 14,
      Math.round(4 + litres / 40),
      dirted
        ? say.vacuum.cap
        : !bed
          ? say.vacuum.bare
          : soil
            ? say.vacuum.soil
            : grain > 2.1
              ? say.vacuum.gravel
              : say.vacuum.sand,
    );
    const soft = water.kh < 3;
    repeat(
      "test-water",
      say.test.title,
      ageDays < 90 || soft || stocked > 100 ? 7 : 30,
      10,
      soft ? say.test.soft : say.test.why,
      testedOn(
        (t) => t.nitrate !== undefined && t.ph !== undefined && (t.kh ?? t.gh) !== undefined,
      ),
    );
  }

  const check = cycling && animalsInside(design) !== "yes" ? say.checkEmpty : say.check;
  repeat("check", check.title, 1, 1, check.why);
  repeat("glass", say.glass.title, 7, Math.round(3 + design.tank.lengthCm / 40), say.glass.why);
  if (equipment.co2 === "injected") {
    repeat("co2-check", say.coCheck.title, 1, 1, say.coCheck.why);
    repeat("co2-bottle", say.co2Bottle.title, 30, 10, say.co2Bottle.why);
  } else if (equipment.co2 === "liquid") {
    repeat("liquid-carbon", say.liquidCarbon.title, 1, 1, say.liquidCarbon.why);
  }
  if (!design.tank.lid) {
    const lost = fmtWater(evaporationLitres(design, kb) * 7, prefs);
    repeat(
      "top-up",
      say.topUp.title,
      7,
      4,
      hasShrimp ? `${say.topUp.why(lost)} ${say.topUp.shrimp}` : say.topUp.why(lost),
    );
  }
  if (planted) {
    const fast = equipment.co2 === "injected" || equipment.lightLevel === "high";
    if (dirted) repeat("growth", say.growth.title, 7, 2, say.growth.why);
    else repeat("fertilise", say.fertilise.title, fast ? 2 : 7, 1, say.fertilise.why);
    const stems = plants.some((p) => p.growth === "fast");
    const scale = { none: 0, light: 5, moderate: 10, heavy: 20 }[design.plantLevel];
    repeat(
      "trim",
      say.trim.title,
      fast ? 7 : stems ? 14 : 30,
      Math.round(scale * (0.6 + litres / 400)),
      say.trim.why,
    );
    if (needsRootTabs(design, kb)) {
      const hungry = plants.filter((p) => p.richSubstrate).map((p) => pluralName(p.name));
      repeat("root-tabs", say.rootTabs.title, 90, 10, say.rootTabs.why(listNames(hungry, 3)));
    }
  }
  if (equipment.filterType !== "none") {
    const base = DAY_FOR_FILTER[equipment.filterType];
    const full = stocked > 90 && base > 30;
    repeat(
      "filter",
      say.filter.title,
      full ? base / 2 : base,
      equipment.filterType === "canister" ? 30 : 12,
      full ? `${say.filter.why} ${say.filter.full}` : say.filter.why,
    );
  }
  const gear = equipment.heater ? say.equipment : say.equipmentNoHeater;
  repeat("equipment", gear.title, 30, 5, gear.why);
  if (hasShrimp && !cycling)
    repeat(
      "minerals",
      say.minerals.title,
      14,
      5,
      say.minerals.why,
      testedOn((t) => t.gh !== undefined),
    );
  if (substrate?.activeMonths && substrate.hardness === "lowers")
    once(
      "soil",
      say.soil.title,
      120,
      say.soil.why(substrate.activeMonths),
      substrate.activeMonths * 30,
    );

  const order = (t: Task): string =>
    t.id === URGENT_CHANGE_JOB && t.due ? "" : (t.due ?? (t.lastDone ? "9999-2" : "9999-1"));
  return tasks.sort(
    (a, b) => order(a).localeCompare(order(b)) || (a.everyDays ?? 0) - (b.everyDays ?? 0),
  );
}

export interface ScheduleSummary {
  /** Average over a year of ordinary running, without one-off jobs. */
  minutesPerWeek: number;
  goalMinutes: number;
  fits: boolean;
  text: string;
}

/** Weekly time against what the user said they have. */
export function scheduleSummary(design: TankDesign, tasks: Task[]): ScheduleSummary {
  const weekly = (t: Task): number => (t.everyDays ? (t.minutes * 7) / t.everyDays : 0);
  const minutesPerWeek = Math.round(tasks.reduce((sum, t) => sum + weekly(t), 0));
  const goalMinutes = design.goals.minutesPerWeek;
  const biggest = tasks.reduce<Task | null>((a, b) => (a && weekly(a) >= weekly(b) ? a : b), null);
  // Ten percent either way is within the error of any such estimate.
  const fits = minutesPerWeek <= goalMinutes * 1.1;
  const say = SCHEDULE_COPY.summary;
  return {
    minutesPerWeek,
    goalMinutes,
    fits,
    text: fits
      ? say.fits(minutesPerWeek, goalMinutes)
      : say.over(minutesPerWeek, goalMinutes, (biggest?.title ?? "").toLowerCase()),
  };
}
