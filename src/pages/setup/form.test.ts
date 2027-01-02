import { describe, expect, test } from "vite-plus/test";
import { fixtureKb } from "../../domain/planning.fixtures";
import { DEFAULT_ANSWERS, recommend } from "../../domain/recommend";
import {
  answer,
  answersFrom,
  assume,
  EMPTY_FORM,
  FURNITURE_KG,
  hasAnswers,
  isAnswered,
  questionsIn,
  RESULT,
  screenFor,
  sizeOf,
  stepsFor,
  TAP_WATER,
  tapWater,
  withReading,
} from "./form";
import type { SetupForm } from "./form";

const plan = (over: Partial<SetupForm> = {}): SetupForm => ({
  ...EMPTY_FORM,
  start: "new",
  ...over,
});
const own = (over: Partial<SetupForm> = {}): SetupForm => ({
  ...EMPTY_FORM,
  start: "existing",
  ...over,
});
const TANK = { lengthCm: 90, widthCm: 45, heightCm: 45 };

describe("the way through", () => {
  test("starts at the first question whatever the address says", () => {
    expect(screenFor(null, EMPTY_FORM)).toBe("start");
    expect(screenFor("budget", EMPTY_FORM)).toBe("start");
    expect(screenFor("nonsense", plan())).toBe("start");
  });

  test("lets a plan skip every question", () => {
    for (const step of stepsFor("new")) expect(screenFor(step, plan())).toBe(step);
    expect(screenFor(RESULT, plan())).toBe(RESULT);
  });

  test("asks for the size of a tank that exists before anything after it", () => {
    expect(screenFor("water", own())).toBe("size");
    expect(screenFor(RESULT, own())).toBe("size");
    expect(screenFor(RESULT, own({ tank: TANK }))).toBe(RESULT);
  });

  test("does not open a question that belongs to the other way through", () => {
    expect(screenFor("activity", own({ tank: TANK }))).toBe("start");
    expect(screenFor("stock", plan())).toBe("start");
  });

  test("says from the first question on how many there are", () => {
    for (const start of ["new", "existing"] as const)
      expect(questionsIn(start)).toBe(stepsFor(start).length - 1);
  });

  test("counts nothing as answered at first, and a cleared reading as not answered", () => {
    for (const start of ["new", "existing"] as const)
      for (const step of stepsFor(start).slice(1))
        expect(isAnswered(step, { ...EMPTY_FORM, start }), step).toBe(false);
    const typed = withReading(EMPTY_FORM.readings, "nitrate", 20);
    expect(isAnswered("tests", own({ readings: typed }))).toBe(true);
    expect(isAnswered("tests", own({ readings: withReading(typed, "nitrate", undefined) }))).toBe(
      false,
    );
  });
});

test("choosing the way through is nothing to lose yet", () => {
  expect(hasAnswers(EMPTY_FORM)).toBe(false);
  expect(hasAnswers(plan())).toBe(false);
  expect(hasAnswers(plan({ tank: TANK }))).toBe(true);
  expect(hasAnswers(own({ stock: [{ speciesId: "guppy", count: 3 }] }))).toBe(true);
});

describe("answers for the planner", () => {
  test("an empty form gives the planner's own defaults", () => {
    expect(answersFrom(plan())).toEqual(DEFAULT_ANSWERS);
  });

  test("are the ones the screens mark", () => {
    const filled = assume(plan(), stepsFor("new"));
    expect(answersFrom(filled)).toEqual(DEFAULT_ANSWERS);
    const some = plan({ plants: "heavy", daylight: "direct", bed: "gravel" });
    expect(assume(some, stepsFor("new"))).toMatchObject({
      plants: "heavy",
      light: DEFAULT_ANSWERS.light,
      daylight: "direct",
      bed: "gravel",
    });
    expect(assume(plan(), ["place"]).plants).toBeNull();
    expect(assume(own({ planted: [{ plantId: "java-fern", count: 2 }] }), ["planted"]).plants).toBe(
      "light",
    );
  });

  test("passes on what was answered", () => {
    const answers = answersFrom(
      plan({
        tank: TANK,
        tap: "measured",
        measured: { ph: 7.9, nitrate: 25 },
        treatment: "chloramine",
        bed: "sand",
        activity: 5,
        favourites: ["guppy"],
        minutes: 90,
      }),
    );
    expect(answers.size).toEqual({ kind: "tank", ...TANK });
    expect(answers.tap).toEqual({
      kind: "measured",
      ph: 7.9,
      gh: 9,
      kh: 5,
      nitrate: 25,
      measured: ["ph"],
    });
    expect(answers).toMatchObject({
      tapTreatment: "chloramine",
      substrate: "sand",
      activity: 5,
      mustHave: ["guppy"],
      minutesPerWeek: 90,
    });
  });

  test("takes chosen but empty test results as not measured", () => {
    expect(answersFrom(plan({ tap: "measured" })).tap).toEqual(DEFAULT_ANSWERS.tap);
  });

  test("calls water measured only when both pH and hardness are known", () => {
    expect(tapWater(plan({ tap: "measured", measured: { ph: 7 } })).source).toBe("estimated");
    expect(tapWater(plan({ tap: "measured", measured: { ph: 7, gh: 6 } })).source).toBe("measured");
  });

  test("draws the tap water the planner plans with", () => {
    for (const hardness of ["soft", "medium", "hard"] as const) {
      const [best] = recommend(
        { ...DEFAULT_ANSWERS, budgetUsd: 1500, tap: { kind: "estimate", hardness } },
        fixtureKb(),
      );
      expect(best.design.water).toMatchObject(TAP_WATER[hardness]);
    }
  });
});

describe("weight", () => {
  const space = { lengthCm: 120, widthCm: 50, heightCm: 60 };

  test("draws a tank of an ordinary shape that the furniture can carry", () => {
    for (const furnitureKg of [30, 60, 120, 250]) {
      const { lengthCm, widthCm, heightCm } = sizeOf(
        plan({ sizeMode: "space", space, support: "furniture", furnitureKg }),
      );
      expect(((lengthCm * widthCm * heightCm) / 1000) * 1.3).toBeLessThanOrEqual(furnitureKg);
      expect(lengthCm).toBeGreaterThan(widthCm * 1.8);
    }
  });

  test("tells the planner the whole space and what may stand in it", () => {
    const { size } = answersFrom(plan({ sizeMode: "space", space, support: "furniture" }));
    expect(size).toMatchObject({ kind: "space", ...space });
    expect(size.maxL).toBeLessThan(FURNITURE_KG);
    expect(answersFrom(plan({ sizeMode: "space", space })).size).toEqual({
      kind: "space",
      ...space,
    });
  });

  test("applies to a shelf, not to a stand or to a tank that already stands", () => {
    const form = { sizeMode: "space", space, support: "furniture" } as const;
    expect(sizeOf(plan(form))).not.toMatchObject(space);
    expect(sizeOf(plan({ ...form, furnitureKg: 900 }))).toMatchObject(space);
    expect(sizeOf(plan({ ...form, support: "floor" }))).toMatchObject(space);
    expect(FURNITURE_KG).toBeLessThan(100);
  });
});

describe("answers that follow from others", () => {
  test("the temperature follows the animals that were asked for, unless one was chosen", () => {
    const usual = DEFAULT_ANSWERS.temperature;
    expect(answersFrom(plan()).temperature).toBe(usual);
    expect(answersFrom(plan({ favourites: ["white-cloud-mountain-minnow"] })).temperature).toBe(
      "any",
    );
    const chosen = plan({ favourites: ["discus"], temperature: "unheated" });
    expect(answersFrom(chosen).temperature).toBe("unheated");
  });

  test("furniture that carries the tank takes the place of a stand", () => {
    expect(answersFrom(plan({ support: "furniture" })).owned).toEqual(["stand"]);
    expect(answersFrom(plan({ support: "floor" })).owned).toEqual([]);
  });
});

describe("a starter kit that was chosen", () => {
  const tank = { lengthCm: 51, widthCm: 25, heightCm: 30 };
  const form = plan({ sizeMode: "preset", tank, light: "low", kit: "tank-kit-38" });

  test("stays while the answers leave it alone", () => {
    expect(answer(form, { experience: "new" }).kit).toBe("tank-kit-38");
  });

  test("goes with another tank or a stronger light", () => {
    expect(answer(form, { tank: { ...tank, lengthCm: 76 } }).kit).toBeNull();
    expect(answer(form, { light: "high" }).kit).toBeNull();
    expect(answer(form, { sizeMode: "space" }).kit).toBeNull();
  });
});
