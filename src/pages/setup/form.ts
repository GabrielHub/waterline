import type { SetupAnswers } from "../../domain/recommend";
import { DEFAULT_ANSWERS, withinLitres } from "../../domain/recommend";
import type { Stone, Wood } from "../../domain/layout";
import type {
  EquipmentSpec,
  Experience,
  Goals,
  LightLevel,
  Livestock,
  Planting,
  PlantLevel,
  TankSpec,
  WaterSpec,
  WaterTest,
  WaterValue,
} from "../../domain/types";
import { sourceOf, WATER_VALUES } from "../../domain/water";

/** What the questionnaire has been told so far. Null means "not answered", which is not the same as "not sure". */

export type Dims = Pick<TankSpec, "lengthCm" | "widthCm" | "heightCm">;
export type Support = "floor" | "upstairs" | "furniture" | "unsure";
export type Daylight = "none" | "indirect" | "direct";
export type Hardness = "soft" | "medium" | "hard";
export type Bed = SetupAnswers["substrate"] | "coral" | "bare";
export type FilterChoice = EquipmentSpec["filterType"] | "any";
export type Flow = "any" | "gentle" | "medium" | "strong";
export type Age = "weeks" | "months" | "year" | "years" | "unsure";
export type RoomLook = "any" | "mahogany" | "walnut" | "oak" | "marble" | "noir" | "pine";
export type Readings = Pick<WaterTest, "ammonia" | "nitrite" | "nitrate" | "ph" | "gh" | "kh">;

export interface SetupForm {
  start: SetupAnswers["start"] | null;
  sizeMode: "preset" | "custom" | "space";
  /** Inside dimensions of the tank itself. */
  tank: Dims | null;
  /** The largest tank that would fit, when the size is still open. */
  space: Dims | null;
  lid: boolean;
  room: Goals["room"] | null;
  support: Support | null;
  furnitureKg: number | null;
  daylight: Daylight | null;
  tap: Hardness | "measured" | "unsure" | null;
  measured: Partial<Record<"ph" | "gh" | "kh" | "nitrate", number>>;
  treatment: WaterSpec["tapTreatment"] | null;
  temperature: SetupAnswers["temperature"] | null;
  tempC: number | null;
  heater: boolean;
  bed: Bed | null;
  /** A substrate picked by name. It wins over `bed`. */
  substrateId: string | null;
  plants: PlantLevel | null;
  light: LightLevel | null;
  co2: boolean;
  planted: Planting[];
  filter: FilterChoice | null;
  flow: Flow;
  airStone: boolean;
  looks: SetupAnswers["looks"];
  activity: number | null;
  favourites: string[];
  avoid: string[];
  invertebrates: SetupAnswers["invertebrates"];
  stock: Livestock[];
  age: Age | null;
  readings: Readings;
  experience: Experience | null;
  minutes: number | null;
  /** What is there already, by the id of its line in the costs: "tank", "stand". */
  owned: readonly string[];
  /** The starter kit to buy the tank as, by its equipment record. It is of one size, and its light is a basic one. */
  kit: string | null;
  budgetUsd: number | null;
  monthlyUsd: number | null;
  style: Goals["style"] | null;
  stone: Stone | "none" | null;
  wood: Wood | null;
  roomLook: RoomLook;
  roomId: string | null;
}

export const EMPTY_FORM: SetupForm = {
  start: null,
  sizeMode: "preset",
  tank: null,
  space: null,
  lid: true,
  room: null,
  support: null,
  furnitureKg: null,
  daylight: null,
  tap: null,
  measured: {},
  treatment: null,
  temperature: null,
  tempC: null,
  heater: true,
  bed: null,
  substrateId: null,
  plants: null,
  light: null,
  co2: false,
  planted: [],
  filter: null,
  flow: "any",
  airStone: false,
  looks: [],
  activity: null,
  favourites: [],
  avoid: [],
  invertebrates: [],
  stock: [],
  age: null,
  readings: {},
  experience: null,
  minutes: null,
  owned: [],
  kit: null,
  budgetUsd: null,
  monthlyUsd: null,
  style: null,
  stone: null,
  wood: null,
  roomLook: "any",
  roomId: null,
};

/** The form with new answers in it. Another size or light is the end of a starter kit that was chosen before. */
export function answer(form: SetupForm, patch: Partial<SetupForm>): SetupForm {
  const next = { ...form, ...patch };
  const same = (["sizeMode", "tank", "light"] as const).every((key) => next[key] === form[key]);
  return same || patch.kit ? next : { ...next, kit: null };
}

/* ---------------------------------------------------------------- steps */

const NEW_STEPS = [
  "start",
  "size",
  "place",
  "water",
  "temperature",
  "substrate",
  "plants",
  "filter",
  "fish",
  "activity",
  "animals",
  "you",
  "budget",
  "look",
] as const;
const EXISTING_STEPS = [
  "start",
  "size",
  "place",
  "water",
  "temperature",
  "substrate",
  "stock",
  "planted",
  "filter",
  "tests",
  "you",
  "budget",
  "look",
] as const;

export type StepId = (typeof NEW_STEPS)[number] | (typeof EXISTING_STEPS)[number];
/** The last screen: suggestions for a plan, a check-up for a tank that exists. */
export const RESULT = "result";
export type ScreenId = StepId | typeof RESULT;

export const stepsFor = (start: SetupForm["start"]): readonly StepId[] =>
  start === "existing" ? EXISTING_STEPS : NEW_STEPS;

const some = (record: object): boolean => Object.values(record).some((v) => v !== undefined);

const ANSWERED: Record<StepId, (f: SetupForm) => boolean> = {
  start: (f) => f.start !== null,
  size: (f) => (f.sizeMode === "space" ? f.space : f.tank) !== null,
  place: (f) => f.room !== null || f.support !== null || f.daylight !== null,
  water: (f) =>
    (f.tap !== null && (f.tap !== "measured" || some(f.measured))) || f.treatment !== null,
  temperature: (f) =>
    f.start === "existing" ? f.tempC !== null || !f.heater : f.temperature !== null,
  substrate: (f) => f.bed !== null || f.substrateId !== null,
  plants: (f) => f.plants !== null || f.light !== null,
  planted: (f) => f.plants !== null || f.planted.length > 0,
  filter: (f) => f.filter !== null || f.flow !== "any" || f.airStone,
  fish: (f) => f.looks.length > 0,
  activity: (f) => f.activity !== null,
  animals: (f) => f.favourites.length + f.avoid.length + f.invertebrates.length > 0,
  stock: (f) => f.stock.length > 0,
  tests: (f) => f.age !== null || some(f.readings),
  you: (f) => f.experience !== null || f.minutes !== null,
  budget: (f) => f.budgetUsd !== null || f.monthlyUsd !== null || f.owned.length > 0,
  look: (f) =>
    f.style !== null ||
    f.roomLook !== "any" ||
    f.roomId !== null ||
    f.stone !== null ||
    f.wood !== null,
};

export const isAnswered = (step: StepId, form: SetupForm): boolean => ANSWERED[step](form);

/** Whether there is anything to lose: the first question only chooses the way through. */
export const hasAnswers = (form: SetupForm): boolean =>
  stepsFor(form.start).some((step) => step !== "start" && isAnswered(step, form));

/** The kind of aquarium has no default, and neither has the size of a tank that already exists. */
export const isRequired = (step: StepId, form: SetupForm): boolean =>
  step === "start" || (step === "size" && form.start === "existing");

/** How many questions there are after the first screen, which only asks what the visit is about. */
export const questionsIn = (start: SetupForm["start"]): number => stepsFor(start).length - 1;

/** How far along a screen is. The result comes after the last question. */
export const positionOf = (screen: ScreenId, start: SetupForm["start"]): number =>
  screen === RESULT ? stepsFor(start).length : stepsFor(start).indexOf(screen);

/** The screen to show: the one asked for, or the first question that must be answered before it. */
export function screenFor(wanted: string | null, form: SetupForm): ScreenId {
  const steps = stepsFor(form.start);
  const target = wanted === RESULT ? steps.length : steps.indexOf(wanted as StepId);
  if (target < 0) return "start";
  const open = steps.slice(0, target).find((s) => isRequired(s, form) && !isAnswered(s, form));
  return open ?? steps[target] ?? RESULT;
}

/** A reading typed in or cleared again. Cleared ones are removed, so they do not count as answers. */
export function withReading<T extends object, K extends keyof T>(
  readings: T,
  key: K,
  value: T[K] | undefined,
): T {
  const { [key]: _old, ...rest } = readings;
  return (value === undefined ? rest : { ...rest, [key]: value }) as T;
}

/* ---------------------------------------------------------------- defaults */

/**
 * The questions that ask to choose one of a few. Their screens always have an answer marked: the user's, or
 * else the one that the plan assumes. The other questions start empty and say what skipping them means.
 */
export const MARKS = {
  place: (f) => ({
    room: f.room ?? DEFAULT_ANSWERS.room,
    daylight: f.daylight ?? "none",
    support: f.support ?? "unsure",
  }),
  water: (f) => ({ tap: f.tap ?? "unsure", treatment: f.treatment ?? "unknown" }),
  temperature: (f) => ({ temperature: f.temperature ?? DEFAULT_ANSWERS.temperature }),
  substrate: (f) => ({ bed: f.bed ?? (f.substrateId ? null : DEFAULT_ANSWERS.substrate) }),
  plants: (f) => ({
    plants: f.bed === "walstad" ? "heavy" : (f.plants ?? DEFAULT_ANSWERS.plants),
    light:
      f.bed === "walstad"
        ? f.light === "low"
          ? "low"
          : "medium"
        : (f.light ?? DEFAULT_ANSWERS.light),
  }),
  planted: (f) => ({
    plants: f.plants ?? (f.planted.length ? "light" : "none"),
    light: f.light ?? "low",
  }),
  filter: (f) =>
    f.start === "existing"
      ? { filter: f.filter ?? "hob", flow: f.flow === "any" ? "medium" : f.flow }
      : { filter: f.filter ?? "any", flow: f.flow },
  activity: (f) => ({ activity: f.activity ?? DEFAULT_ANSWERS.activity }),
  tests: (f) => ({ age: f.age ?? "unsure" }),
  you: (f) => ({
    experience: f.experience ?? DEFAULT_ANSWERS.experience,
    minutes: f.minutes ?? DEFAULT_ANSWERS.minutesPerWeek,
  }),
  look: (f) => ({ style: f.style ?? DEFAULT_ANSWERS.style }),
} satisfies Partial<Record<StepId, (form: SetupForm) => Partial<SetupForm>>>;

/** Whether a screen always has an answer marked. The temperature of a tank that exists is typed in. */
export const isMarked = (step: StepId, form: SetupForm): step is keyof typeof MARKS =>
  step in MARKS && !(step === "temperature" && form.start === "existing");

/** The form with everything that is marked on these screens filled in, chosen or not. */
export const assume = (form: SetupForm, steps: readonly StepId[]): SetupForm =>
  steps.reduce(
    (next, step) => (isMarked(step, next) ? { ...next, ...MARKS[step](next) } : next),
    form,
  );

/** Typical mains water of each kind, the same figures src/domain/recommend.ts plans with. */
export const TAP_WATER: Record<Hardness, Pick<WaterSpec, "ph" | "gh" | "kh">> = {
  soft: { ph: 6.8, gh: 4, kh: 2 },
  medium: { ph: 7.4, gh: 9, kh: 5 },
  hard: { ph: 7.8, gh: 17, kh: 10 },
};
const TAP_NITRATE = 5;

/** Which of pH, GH and KH have a value. */
export const testedOf = (values: Partial<Record<WaterValue, number>>): WaterValue[] =>
  WATER_VALUES.filter((key) => values[key] !== undefined);

export function tapWater(form: SetupForm): Omit<WaterSpec, "tempC"> {
  const { tap, measured, treatment } = form;
  const typical = TAP_WATER[tap === "soft" || tap === "hard" ? tap : "medium"];
  const known = tap === "measured" ? measured : {};
  const tested = testedOf(known);
  return {
    ph: known.ph ?? typical.ph,
    gh: known.gh ?? typical.gh,
    kh: known.kh ?? typical.kh,
    tapNitrate: known.nitrate ?? TAP_NITRATE,
    tapTreatment: treatment ?? "unknown",
    source: sourceOf(tested),
    measured: tested,
  };
}

/** Furniture of unknown strength is not asked to carry more than a small tank, kg. */
export const FURNITURE_KG = 60;
export const furnitureLimit = (form: SetupForm): number | null =>
  form.start === "new" && form.support === "furniture" ? (form.furnitureKg ?? FURNITURE_KG) : null;

/** What somebody may have already, by the id of its line in the costs. */
export const OWNABLE = ["tank", "stand"] as const;

/** Cost lines that are there already: furniture that carries the tank takes the place of a stand. */
export const ownedIn = ({ start, support, owned }: SetupForm): readonly string[] =>
  start === "existing"
    ? []
    : support === "furniture"
      ? [...owned.filter((id) => id !== "stand"), "stand"]
      : owned;

/** Water, glass, bed and stone together, kg per litre of tank. */
const KG_PER_L = 1.3;

/** The size to plan with, whether or not the question has been answered. */
function plannedSize(form: SetupForm): SetupAnswers["size"] {
  if (form.sizeMode !== "space" && form.tank) return { kind: "tank", ...form.tank };
  const { lengthCm, widthCm, heightCm } = DEFAULT_ANSWERS.size;
  const space = form.space ?? { lengthCm, widthCm, heightCm };
  const limit = furnitureLimit(form);
  return { kind: "space", ...space, ...(limit === null ? {} : { maxL: limit / KG_PER_L }) };
}

/** The size to draw: the tank, or the largest one that fits the space and that the furniture can carry. */
export function sizeOf(form: SetupForm): Dims & Pick<SetupAnswers["size"], "kind"> {
  const { kind, maxL = Infinity, ...size } = plannedSize(form);
  return { kind, ...withinLitres(size, maxL) };
}

/** Complete answers for the planner: what was said, with defaults for the rest. */
export function answersFrom(form: SetupForm): SetupAnswers {
  const d = DEFAULT_ANSWERS;
  const water = tapWater(form);
  return {
    start: form.start ?? d.start,
    size: plannedSize(form),
    room: form.room ?? d.room,
    tap:
      form.tap === "measured" && some(form.measured)
        ? {
            kind: "measured",
            ph: water.ph,
            gh: water.gh,
            kh: water.kh,
            nitrate: water.tapNitrate,
            measured: water.measured,
          }
        : {
            kind: "estimate",
            hardness: form.tap === "soft" || form.tap === "hard" ? form.tap : "medium",
          },
    tapTreatment: water.tapTreatment,
    // Animals somebody asks for by name say more about the temperature than an answer that was never given.
    temperature: form.temperature ?? (form.favourites.length ? "any" : d.temperature),
    substrate: !form.bed || form.bed === "bare" || form.bed === "coral" ? d.substrate : form.bed,
    ...MARKS.plants(form),
    looks: form.looks.length ? form.looks : d.looks,
    activity: form.activity ?? d.activity,
    mustHave: form.favourites,
    avoid: form.avoid,
    invertebrates: form.invertebrates,
    experience: form.experience ?? d.experience,
    minutesPerWeek: form.minutes ?? d.minutesPerWeek,
    budgetUsd: form.budgetUsd ?? d.budgetUsd,
    monthlyUsd: form.monthlyUsd ?? d.monthlyUsd,
    style: form.style ?? d.style,
    owned: ownedIn(form),
  };
}
