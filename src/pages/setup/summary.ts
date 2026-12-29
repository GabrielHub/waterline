import { setupCopy } from "../../copy/setup";
import type { Kb } from "../../data";
import { listNames, lowerName, pluralName, sentence } from "../../domain/names";
import { DEFAULT_ANSWERS } from "../../domain/recommend";
import type { Preferences } from "../../domain/types";
import { fmtMoney, fmtTemp, toDisplay, unitLabel } from "../../domain/units";
import { TYPICAL_C } from "./design";
import { assume, isAnswered, isMarked, MARKS, OWNABLE } from "./form";
import type { Dims, SetupForm, StepId } from "./form";

/** "90 x 45 x 45 cm", with the unit said once. */
export function fmtDims({ lengthCm, widthCm, heightCm }: Dims, prefs: Preferences): string {
  const n = (cm: number): string => String(Math.round(toDisplay("length", cm, prefs) * 2) / 2);
  return `${setupCopy.size.dims(n(lengthCm), n(widthCm), n(heightCm))} ${unitLabel("length", prefs)}`;
}

const speciesNames = (ids: readonly string[], kb: Kb | null): string[] =>
  ids.flatMap((id) => pluralName(kb?.speciesById.get(id)?.name ?? "") || []);

/** The first of several names and how many follow, short enough for one line of the list. */
const firstOf = ([first, ...rest]: readonly string[]): string =>
  sentence(setupCopy.nav.more(first, rest.length));

/** The kind of tap water as far as it is known. Test results count once there is at least one. */
const tapOf = ({ tap, measured }: SetupForm): "soft" | "medium" | "hard" | "measured" | null =>
  tap === "unsure" || (tap === "measured" && !Object.keys(measured).length) ? null : tap;

/** Whether the plan has to assume the answer, because there is none or it is "not sure". */
const isAssumed = (step: StepId, form: SetupForm): boolean =>
  !isAnswered(step, form) ||
  (step === "water" && tapOf(form) === null) ||
  (step === "substrate" && form.start === "existing" && form.bed === "any");

/** What is assumed when a question without marked answers is skipped. `spend` is the setup budget. */
function openAnswer(
  step: StepId,
  form: SetupForm,
  prefs: Preferences,
  spend: () => number,
): string | null {
  const c = setupCopy;
  const d = DEFAULT_ANSWERS;
  switch (step) {
    case "size":
      return c.size.answerSpace(fmtDims(d.size, prefs));
    case "temperature":
      return fmtTemp(TYPICAL_C, prefs);
    case "fish":
      return firstOf(d.looks.map((look) => c.fish.looks[look]));
    case "animals":
      return c.animals.answerNone;
    case "stock":
      return c.stock.answerNone;
    case "budget":
      return form.start === "existing"
        ? c.budget.answerNone
        : c.budget.answer(fmtMoney(spend()), fmtMoney(d.monthlyUsd));
    default:
      return null;
  }
}

/** What the plan works with for one question, in a few words: the answer, or else what is assumed. */
export function plannedWith(
  step: StepId,
  form: SetupForm,
  kb: Kb | null,
  prefs: Preferences,
  spend: () => number,
): string | null {
  if (isAnswered(step, form)) return wordsFor(step, form, kb, prefs);
  return isMarked(step, form)
    ? wordsFor(step, assume(form, [step]), kb, prefs)
    : openAnswer(step, form, prefs, spend);
}

/** The same for the list of answers, which tells assumptions from answers. */
export function answerOf(...known: Parameters<typeof plannedWith>): string | null {
  const [step, form] = known;
  const words = plannedWith(...known);
  return words && isAssumed(step, form) ? setupCopy.nav.assumed(words) : words;
}

function wordsFor(step: StepId, form: SetupForm, kb: Kb | null, prefs: Preferences): string | null {
  const c = setupCopy;
  const d = DEFAULT_ANSWERS;
  switch (step) {
    case "start":
      return form.start === "existing" ? c.start.existingAnswer : c.start.planningAnswer;
    case "size":
      if (form.sizeMode === "space")
        return form.space && c.size.answerSpace(fmtDims(form.space, prefs));
      return form.tank && fmtDims(form.tank, prefs);
    case "place":
      if (form.room !== null) return c.place.rooms[form.room];
      return form.support === null
        ? c.place.daylights[form.daylight ?? "none"]
        : c.place.supports[form.support];
    case "water":
      return c.water.answer[tapOf(form) ?? "medium"];
    case "temperature":
      return form.start === "existing"
        ? form.tempC === null
          ? c.temperature.options.unheated
          : fmtTemp(form.tempC, prefs)
        : c.temperature.options[form.temperature ?? "any"];
    case "substrate": {
      const named = form.substrateId ? kb?.materialsById.get(form.substrateId) : undefined;
      if (named) return sentence(lowerName(named.name));
      if (form.bed !== null && form.bed !== "any") return c.substrate.options[form.bed];
      return form.start === "existing" ? c.substrate.options.sand : c.substrate.answerAny;
    }
    case "plants":
      // Without plants the light is not asked about.
      if (MARKS.plants(form).plants === "none") return c.plants.levels.none;
      return c.plants.answer(
        c.plants.levels[MARKS.plants(form).plants],
        c.plants.efforts[MARKS.plants(form).light],
      );
    case "planted": {
      const names = form.planted.flatMap(
        ({ plantId }) => lowerName(kb?.plantsById.get(plantId)?.name ?? "") || [],
      );
      return names.length ? firstOf(names) : c.planted.levels[form.plants ?? "none"];
    }
    case "filter":
      if (form.filter !== null) return c.filter.options[form.filter];
      return form.flow === "any" ? c.filter.air : c.filter.answerFlow(c.filter.flows[form.flow]);
    case "fish":
      return firstOf(form.looks.map((look) => c.fish.looks[look]));
    case "activity":
      return c.activity.levels[(form.activity ?? d.activity) - 1];
    case "animals": {
      const wanted = [
        ...speciesNames(form.favourites, kb),
        ...form.invertebrates.map((kind) => c.animals[kind].toLowerCase()),
      ];
      if (wanted.length) return firstOf(wanted);
      const [unwanted, ...more] = speciesNames(form.avoid, kb);
      return unwanted
        ? c.animals.answerAvoid(c.nav.more(unwanted, more.length))
        : c.animals.answerNone;
    }
    case "stock":
      return c.stock.answer(
        form.stock.length,
        form.stock.reduce((sum, { count }) => sum + count, 0),
      );
    case "tests":
      return c.tests.answer(Object.values(form.readings).filter((v) => v !== undefined).length);
    case "you": {
      const level = form.experience && c.you.levelShort[form.experience];
      const minutes = form.minutes === null ? null : c.you.minutesValue(form.minutes);
      return level && minutes ? c.you.answer(level, minutes) : (level ?? minutes);
    }
    case "budget": {
      const monthly = form.monthlyUsd === null ? null : fmtMoney(form.monthlyUsd);
      if (form.budgetUsd === null)
        return monthly
          ? c.budget.answerMonthly(monthly)
          : c.budget.answerOwned(
              listNames(
                OWNABLE.filter((id) => form.owned.includes(id)).map((id) =>
                  c.budget.parts[id].toLowerCase(),
                ),
              ),
            );
      const setup = fmtMoney(form.budgetUsd);
      return monthly ? c.budget.answer(setup, monthly) : setup;
    }
    case "look":
      if (form.style !== null) return c.look.styles[form.style];
      return form.roomLook === "any" ? c.look.answerOther : c.look.rooms[form.roomLook];
  }
}
