import { expect, test } from "vite-plus/test";
import { setupCopy as copy } from "../../copy/setup";
import { fixtureKb } from "../../domain/planning.fixtures";
import { DEFAULT_ANSWERS } from "../../domain/recommend";
import { METRIC } from "../../domain/units";
import { EMPTY_FORM, isAnswered, isMarked, stepsFor } from "./form";
import type { SetupForm, StepId } from "./form";
import { answerOf, fmtDims, plannedWith } from "./summary";

const kb = fixtureKb();
const said = (step: StepId, over: Partial<SetupForm>): string | null =>
  answerOf(step, { ...EMPTY_FORM, start: "new", ...over }, kb, METRIC, () => 700);
const { assumed } = copy.nav;

test("every open question says what is assumed, and calls it that", () => {
  for (const start of ["new", "existing"] as const)
    for (const step of stepsFor(start).slice(1)) {
      const form = { ...EMPTY_FORM, start };
      const words = plannedWith(step, form, kb, METRIC, () => 700);
      expect(words, `${start} ${step}`).toBeTruthy();
      expect(answerOf(step, form, kb, METRIC, () => 700)).toBe(assumed(words ?? ""));
      expect(isAnswered(step, form)).toBe(false);
    }
  expect(said("size", {})).toBe(
    assumed(copy.size.answerSpace(fmtDims(DEFAULT_ANSWERS.size, METRIC))),
  );
  expect(said("budget", {})).toBe(assumed(copy.budget.answer("$700", "$30")));
  expect(said("temperature", { start: "existing" })).toBe(assumed("25 °C"));
});

test("not being sure of the water is an assumption, a reading is not", () => {
  const medium = assumed(copy.water.answer.medium);
  expect(said("water", { tap: "unsure" })).toBe(medium);
  expect(said("water", { treatment: "chlorine" })).toBe(medium);
  expect(said("water", { tap: "measured" })).toBe(medium);
  expect(said("water", { tap: "measured", measured: { ph: 7 } })).toBe(copy.water.answer.measured);
  expect(said("water", { tap: "medium" })).toBe(copy.water.answer.medium);
  expect(said("substrate", { start: "existing", bed: "any" })).toBe(
    assumed(copy.substrate.options.sand),
  );
});

test("a question starts either with an answer marked or empty", () => {
  const empty = (start: "new" | "existing"): StepId[] =>
    stepsFor(start)
      .slice(1)
      .filter((step) => !isMarked(step, { ...EMPTY_FORM, start }));
  expect(empty("new")).toEqual(["size", "fish", "animals", "budget"]);
  expect(empty("existing")).toEqual(["size", "temperature", "stock", "budget"]);
});

test("a question answered in part says that part, not a default", () => {
  expect(said("place", { daylight: "direct" })).toBe(copy.place.daylights.direct);
  expect(said("place", { daylight: "direct", room: "office" })).toBe(copy.place.rooms.office);
  expect(said("filter", { flow: "strong" })).toBe(copy.filter.answerFlow(copy.filter.flows.strong));
  expect(said("you", { experience: "new" })).toBe(copy.you.levelShort.new);
  expect(said("you", { minutes: 30 })).toBe(copy.you.minutesValue(30));
  expect(said("budget", { monthlyUsd: 25 })).toBe(copy.budget.answerMonthly("$25"));
  expect(said("budget", { budgetUsd: 400 })).toBe("$400");
  expect(said("budget", { owned: ["tank", "stand"] })).toBe(
    copy.budget.answerOwned("tank and stand"),
  );
  expect(said("plants", { plants: "none" })).toBe(copy.plants.levels.none);
  expect(said("look", { roomLook: "walnut" })).toBe(copy.look.rooms.walnut);
});

test("a long list is cut to its first name", () => {
  const favourites = kb.species.slice(0, 3).map((s) => s.id);
  const more = copy.nav.more("", 2);
  expect(said("animals", { favourites })).toContain(more);
  expect(said("animals", { favourites: favourites.slice(0, 1) })).not.toContain(more);
  expect(said("animals", { avoid: favourites })).toContain(more);
});
