/**
 * Turns the setup answers into complete tanks.
 *
 * 1. Tank size, water and temperature follow from the answers.
 * 2. The knowledge base is filtered to animals that suit that tank and that water.
 * 3. Each theme (a community in layers, one big shoal, a tank with a character ...) is a list of roles.
 *    A beam search fills the roles: it scores every candidate on its own merits and against the animals
 *    already chosen, and keeps the few best partial tanks at each step.
 * 4. Counts are set so the bioload lands on a target that depends on experience.
 * 5. Substrate, plants, equipment and scene are chosen to match, and checkTank has the last word.
 *    A tank with a "stop" issue is never returned.
 * The best theme wins, then the others are searched again with the animals already used marked down, so
 * the options differ.
 */
import { RECOMMEND_COPY } from "../copy/recommend";
import type { Kb } from "../data/kb";
import type { Material, Plant, Species } from "../data/schema";
import { budget } from "./budget";
import type { BudgetResult } from "./budget";
import { readyDay, staysClear } from "./chemistry";
import {
  checkTank,
  eatsShrimp,
  goesWith,
  isToWatch,
  outfeeds,
  pairIssues,
  ruleOf,
  UNHEATED_C,
} from "./compatibility";
import { defaultDesign, newId } from "./defaults";
import { flowNeedOf } from "./flow";
import { grossLitres } from "./geometry";
import { layoutScene, plantAsset, zoneOf } from "./layout";
import type { Stone, Wood } from "./layout";
import { copesWith, isPestControl, isStowaway, outside, RANGE_MARGIN } from "./limits";
import { countName, listNames, pluralName, sentence } from "./names";
import { arrivalDay, needsOldTank, oldTankGroup } from "./order";
import { coverOf, fillFloor, growsUnderWater, levelOfPlants, mostCover } from "./planting";
import { schedule, scheduleSummary, stockingOrder } from "./schedule";
import type { StockingStage } from "./schedule";
import { capacityLitres, fitReason, litresEach, mostKept, stocking, tankFit } from "./stocking";
import { DIRT_ID, disturbsCap, WALSTAD_BED } from "./substrate";
import { SHOP_TANKS } from "./tankSize";
import type {
  EquipmentSpec,
  Experience,
  Goals,
  Issue,
  LightLevel,
  Livestock,
  Planting,
  PlantLevel,
  Preferences,
  SceneSpec,
  TankDesign,
  TankSpec,
  WaterSpec,
  WaterValue,
} from "./types";
import { CM_PER_IN, fmt, fmtMoney, fmtRange, fmtTemp, METRIC } from "./units";
import { measuredList, sourceOf } from "./water";

export type Look = "colourful" | "natural" | "centrepiece" | "shoal" | "unusual" | "tiny" | "large";

export interface SetupAnswers {
  /** "existing" means tank, equipment, substrate and hardscape are there and do not count against the budget. */
  start: "new" | "existing";
  /** A known tank, or the largest outside size that fits the room. Centimetres. */
  size: {
    kind: "tank" | "space";
    lengthCm: number;
    widthCm: number;
    heightCm: number;
    /** The most litres a tank in this space may hold, because of what carries it. */
    maxL?: number;
  };
  room: Goals["room"];
  tap:
    | {
        kind: "measured";
        ph: number;
        gh: number;
        kh: number;
        nitrate?: number;
        /** The ones that were measured, when the others are typical values. Without it, all of them were. */
        measured?: WaterValue[];
      }
    | { kind: "estimate"; hardness: "soft" | "medium" | "hard" };
  tapTreatment: WaterSpec["tapTreatment"];
  temperature: "unheated" | "cool" | "tropical" | "warm" | "any";
  substrate: "soil" | "sand" | "gravel" | "walstad" | "any";
  plants: PlantLevel;
  /** How much light, and with it how much trimming and dosing, the user wants. */
  light: LightLevel;
  looks: Look[];
  /** 1 calm .. 5 lively */
  activity: number;
  mustHave: string[];
  avoid: string[];
  invertebrates: ("shrimp" | "snails")[];
  experience: Experience;
  minutesPerWeek: number;
  budgetUsd: number;
  monthlyUsd: number;
  style: Goals["style"];
  /** Cost lines that are paid for already, such as "stand" when a piece of furniture carries the tank. */
  owned?: readonly string[];
}

/** Starting values for the setup form: the most common first tank. */
export const DEFAULT_ANSWERS: SetupAnswers = {
  start: "new",
  size: { kind: "space", lengthCm: 90, widthCm: 45, heightCm: 50 },
  room: "living",
  tap: { kind: "estimate", hardness: "medium" },
  tapTreatment: "unknown",
  temperature: "tropical",
  substrate: "any",
  plants: "moderate",
  // Easy plants grow under a basic light. The next step up costs $180 or more.
  light: "low",
  looks: ["colourful"],
  activity: 3,
  mustHave: [],
  avoid: [],
  invertebrates: [],
  experience: "new",
  minutesPerWeek: 45,
  budgetUsd: 600,
  monthlyUsd: 30,
  style: "nature",
  owned: [],
};

/** A sentence that callers can find, drop or replace without comparing its words. */
export interface Line {
  /** What it is about: a key of RECOMMEND_COPY.reasons or cautions, with the animal's id where it is about one. */
  id: string;
  text: string;
}

export interface Recommendation {
  id: ThemeId;
  title: string;
  /** The animal that the title names first. */
  leadId: string;
  summary: string;
  design: TankDesign;
  /** Two to five short sentences. */
  reasons: Line[];
  /** What the user asked for and does not get, and what to watch. */
  cautions: Line[];
  issues: Issue[];
  stockedPercent: number;
  budget: BudgetResult;
  minutesPerWeek: number;
  order: StockingStage[];
}

export interface RecommendOptions {
  prefs?: Preferences;
}

type Range = readonly [number, number];
type ThemeId = "layers" | "shoal" | "character" | "micro" | "inverts" | "rift" | "lively" | "solo";
type RoleId = "wish" | "star" | "school" | "second" | "bottom" | "shrimp" | "snail";

const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));
/** Animals that a soil which softens and acidifies the water works against. */
const wantsHard = (s: Species): boolean => s.ph[0] >= 7 || s.flags.includes("hard-water");
const mid = ([low, high]: Range): number => (low + high) / 2;
const has = (s: Species, flag: Species["flags"][number]): boolean => s.flags.includes(flag);

/* ---------------------------------------------------------------- water and tank */

/** Typical mains water. Soft water has little buffer and runs slightly acidic. */
const TAP: Record<"soft" | "medium" | "hard", Pick<WaterSpec, "ph" | "gh" | "kh">> = {
  soft: { ph: 6.8, gh: 4, kh: 2 },
  medium: { ph: 7.4, gh: 9, kh: 5 },
  hard: { ph: 7.8, gh: 17, kh: 10 },
};

/** Lowest and highest acceptable temperature, and the one to aim for. */
const TEMPERATURE: Record<SetupAnswers["temperature"], { range: Range; aim: number }> = {
  unheated: { range: [UNHEATED_C, 22], aim: 20.5 },
  cool: { range: [18, 22.5], aim: 21 },
  tropical: { range: [23, 26.5], aim: 25 },
  warm: { range: [26, 29], aim: 27 },
  any: { range: [20, 27.5], aim: 24.5 },
};

/** The temperatures to plan with. Where the user leaves it open, it follows the animals they ask for. */
function temperatureFor(answers: SetupAnswers, kb: Kb): { range: Range; aim: number } {
  const usual = TEMPERATURE[answers.temperature];
  if (answers.temperature !== "any") return usual;
  const wishes = answers.mustHave.flatMap((id) => kb.speciesById.get(id) ?? []);
  const [low, high] = usual.range;
  return {
    range: [
      Math.min(low, ...wishes.map((s) => s.tempC[1] - 1)),
      Math.max(high, ...wishes.map((s) => s.tempC[0] + 1)),
    ],
    aim: usual.aim,
  };
}

function waterFor({ tap, tapTreatment }: SetupAnswers): WaterSpec {
  const values = tap.kind === "measured" ? tap : TAP[tap.hardness];
  return {
    tempC: 25,
    ph: values.ph,
    gh: values.gh,
    kh: values.kh,
    tapNitrate: tap.kind === "measured" ? (tap.nitrate ?? 5) : 5,
    tapTreatment,
    ...(tap.kind === "measured" && tap.measured
      ? { source: sourceOf(tap.measured), measured: measuredList(tap.measured) }
      : { source: tap.kind === "measured" ? "measured" : "estimated" }),
  };
}

type Sides = readonly [length: number, width: number, height: number];

/** Common sizes sold as all-glass tanks: length, width, height in cm. */
const SIZES: readonly Sides[] = [
  [30, 30, 30],
  [45, 27, 30],
  [60, 30, 36],
  [60, 45, 40],
  [76, 30, 46],
  [80, 35, 45],
  [90, 45, 45],
  [100, 40, 40],
  [100, 40, 50],
  [120, 40, 50],
  [120, 45, 60],
  [120, 60, 60],
  [150, 50, 60],
  [150, 60, 60],
  [180, 60, 60],
];
/** What shops in North America sell instead. */
const US_SIZES: readonly Sides[] = SHOP_TANKS.map(({ inches: [length, width, height] }) => [
  length * CM_PER_IN,
  width * CM_PER_IN,
  height * CM_PER_IN,
]);
/** A reader who counts in gallons buys by the gallon. */
const sizesSold = ({ volume }: Preferences): readonly Sides[] =>
  volume === "gal" ? US_SIZES : SIZES;

type Box = Pick<TankSpec, "lengthCm" | "widthCm" | "heightCm">;
const litresIn = ({ lengthCm, widthCm, heightCm }: Box): number =>
  (lengthCm * widthCm * heightCm) / 1000;

const inSpace = (tank: Box, space: Box): boolean =>
  tank.lengthCm <= space.lengthCm + 1 &&
  tank.widthCm <= space.widthCm + 1 &&
  tank.heightCm <= space.heightCm + 1;

/** The largest tank of an ordinary shape, twice as long as it is deep, that fits the space and holds this much at most. */
export function withinLitres(space: Box, maxL: number): Box {
  const { lengthCm, widthCm, heightCm } = space;
  if (litresIn(space) <= maxL) return { lengthCm, widthCm, heightCm };
  for (let depth = Math.max(lengthCm / 2, widthCm, heightCm / 1.1); ; depth -= 0.5) {
    const box = {
      lengthCm: Math.floor(Math.min(lengthCm, depth * 2)),
      widthCm: Math.floor(Math.min(widthCm, depth)),
      heightCm: Math.floor(Math.min(heightCm, depth * 1.1)),
    };
    if (litresIn(box) <= maxL) return box;
  }
}

/** Sizes to try, best first. Beginners do best in 60 to 200 L: stable, and still easy to carry water for. */
function tanksFor(
  answers: SetupAnswers,
  wishes: readonly Species[],
  prefs: Preferences,
): TankSpec[] {
  const { size, experience, budgetUsd, minutesPerWeek } = answers;
  const spec = ([lengthCm, widthCm, heightCm]: Sides): TankSpec => {
    // A rimless tank needs a flat cabinet and costs about twice as much in all as a framed one of the same size.
    const roomy = budgetUsd >= 800 + (lengthCm * widthCm * heightCm * 4.5) / 1000;
    const cube = lengthCm === widthCm && widthCm === heightCm;
    return {
      shape: cube ? "cube" : "rectangle",
      lengthCm,
      widthCm,
      heightCm,
      waterGapCm: heightCm < 35 ? 2 : 3,
      glass: roomy && budgetUsd >= 1000 ? "low-iron" : "standard",
      frame: roomy ? "rimless" : "black",
      lid: !roomy,
    };
  };
  const { maxL = Infinity } = size;
  if (size.kind === "tank") return [spec([size.lengthCm, size.widthCm, size.heightCm])];
  const wanted = Math.max(0, ...wishes.map((s) => s.minTankL));
  const busy = minutesPerWeek < 30 ? 0.7 : 1;
  const money = clamp(budgetUsd / 600, 0.35, 1.8);
  const ideal = Math.max(
    wanted * 1.15,
    { new: 125, some: 180, seasoned: 260 }[experience] * busy * money,
  );
  const fits = sizesSold(prefs).filter(
    ([l, w, h]) =>
      inSpace({ lengthCm: l, widthCm: w, heightCm: h }, size) && (l * w * h) / 1000 <= maxL,
  );
  const tanks = fits
    .map(spec)
    .sort(
      (a, b) =>
        Math.abs(Math.log(grossLitres(a) / ideal)) - Math.abs(Math.log(grossLitres(b) / ideal)),
    );
  // Made to measure: for less room than the smallest standard size, and as a last resort where the weight counts. Nobody
  // who buys by the gallon can find one of those, so there it is only for want of any other.
  const { lengthCm, widthCm, heightCm } = withinLitres(size, maxL);
  return !fits.length || (litresIn(size) > maxL && prefs.volume !== "gal")
    ? [...tanks, spec([lengthCm, widthCm, heightCm])]
    : tanks;
}

/* ---------------------------------------------------------------- which animals can be considered */

interface Context {
  answers: SetupAnswers;
  kb: Kb;
  prefs: Preferences;
  /** Takes animals whose water is a little off as well, because nothing else is left. */
  lenient: boolean;
  tank: TankSpec;
  litres: number;
  water: WaterSpec;
  temperature: { range: Range; aim: number };
  /** An empty design with this tank and water, for rules that need one. */
  base: TankDesign;
  scores: Map<string, number>;
  pairs: Map<string, number>;
  /** The animals of the options already found. */
  earlier: Choice[][];
  /** How often each animal, animal group and plant is already part of an earlier option. */
  used: Map<string, number>;
}

/** Never suggested: they outgrow homes, need salt or land, or can hurt people. A user can still ask for them. */
const NOT_SUGGESTED: readonly Species["flags"][number][] = [
  "not-recommended",
  "brackish",
  "semi-aquatic",
  "electric",
];
/** Suggested only when every shop has them, like corydoras and cherry shrimp. The checks name the spines or the law. */
const WITH_CARE: readonly Species["flags"][number][] = ["venomous", "invasive-regulated"];
const SKILL: Record<Experience, readonly Species["difficulty"][]> = {
  new: ["easy"],
  some: ["easy", "moderate"],
  seasoned: ["easy", "moderate", "advanced"],
};

const warmth = (s: Species, range: Range): Range => [
  Math.max(s.tempC[0], range[0]),
  Math.min(s.tempC[1], range[1]),
];

/** Without a heater the room sets the temperature, and it dips at night. */
const bearsRoom = ({ tempC }: Pick<Species, "tempC">, { answers }: Context): boolean =>
  answers.temperature !== "unheated" || tempC[0] <= UNHEATED_C;

/** Nothing that nobody asked for goes into a tank below its full minimum. */
const isLarge = (s: Species, c: Context): boolean => tankFit(c.base, s).shortfall === null;
/** There is room for one small group of these fish and for no others. */
const takesCare = (s: Species, c: Context): boolean => tankFit(c.base, s).shortfall === "warn";
const isWarm = (s: Species, c: Context): boolean => {
  const [low, high] = warmth(s, c.temperature.range);
  return low <= high && bearsRoom(s, c);
};
/**
 * Water that the checks only make a note of. Good enough for an animal somebody asks for, or for a small tank that
 * would stay empty otherwise, when the plan says so.
 */
const nearlySuits = (s: Species, { water }: Context): boolean =>
  outside(water.ph, s.ph) <= RANGE_MARGIN.ph && outside(water.gh, s.gh) <= RANGE_MARGIN.gh;

/** Physical fit: tank size, temperature and tap water. Shrimp that somebody asks for count as a wish. */
const suits = (s: Species, c: Context): boolean =>
  isLarge(s, c) &&
  isWarm(s, c) &&
  (c.lenient || (s.kind === "shrimp" && s.popular && c.answers.invertebrates.includes("shrimp"))
    ? nearlySuits(s, c)
    : copesWith(s, c.water));

function suggestible(s: Species, c: Context): boolean {
  const { answers } = c;
  return (
    !answers.avoid.includes(s.id) &&
    !(answers.substrate === "walstad" && disturbsCap(s)) &&
    (s.kind === "fish" || s.kind === "shrimp" || s.kind === "snail") &&
    !NOT_SUGGESTED.some((f) => has(s, f)) &&
    (s.popular || !WITH_CARE.some((f) => has(s, f))) &&
    !isStowaway(s) &&
    !isPestControl(s) &&
    SKILL[answers.experience].includes(s.difficulty) &&
    !(answers.plants !== "none" && s.plantSafe === "no") &&
    !(answers.invertebrates.includes("shrimp") && s.kind === "fish" && eatsShrimp(s)) &&
    suits(s, c)
  );
}

/* ---------------------------------------------------------------- scoring */

interface Colour {
  hue: number;
  chroma: number;
  light: number;
}

const colours = new Map<string, Colour>();

function colourOf(hex: string): Colour {
  const known = colours.get(hex);
  if (known) return known;
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  const chroma = high - low;
  let hue = 0;
  if (chroma > 0) {
    if (high === r) hue = ((g - b) / chroma + 6) % 6;
    else if (high === g) hue = (b - r) / chroma + 2;
    else hue = (r - g) / chroma + 4;
  }
  const colour = { hue: hue * 60, chroma, light: (high + low) / 2 };
  colours.set(hex, colour);
  return colour;
}

/** The livelier of the two body colours, 0 grey .. 1 vivid. */
const vividness = (s: Species): number =>
  Math.max(colourOf(s.look.primary).chroma, colourOf(s.look.secondary).chroma * 0.8);

/** 0 = look alike, 1 = clearly different at a glance. */
function contrast(a: Species, b: Species): number {
  const x = colourOf(a.look.primary);
  const y = colourOf(b.look.primary);
  const turn = Math.abs(x.hue - y.hue);
  const hue = (Math.min(turn, 360 - turn) / 180) * Math.min(1, 2 * Math.min(x.chroma, y.chroma));
  const pattern = a.look.pattern === b.look.pattern ? 0 : 0.25;
  const size = Math.min(1, Math.abs(Math.log(a.sizeCm / b.sizeCm))) * 0.3;
  return Math.min(1, hue * 0.7 + Math.abs(x.light - y.light) * 0.8 + pattern + size);
}

/** 1 in the middle of a range, 0 at the edge. */
const centred = (v: number, [low, high]: Range): number =>
  clamp(1 - Math.abs(v - (low + high) / 2) / Math.max((high - low) / 2, 0.01), 0, 1);

const UNUSUAL: ReadonlySet<Species["group"]> = new Set([
  "oddball",
  "puffer",
  "goby",
  "killifish",
  "pencilfish-hatchetfish",
  "loach",
  "small-catfish",
]);

/**
 * Money for animals. The rest of a first budget goes to the tank and its equipment. Next to what a large tank costs,
 * a proper school is cheap, so a low budget does not leave one nearly empty.
 */
const purseOf = ({ answers: { budgetUsd, start }, litres }: Context): number =>
  start === "existing"
    ? Math.max(40, budgetUsd * 0.6)
    : Math.max(40, budgetUsd * 0.25, litres * 0.8);

/** What it is worth that a shop nearby has an animal. Where nobody knows, it counts for nothing either way. */
const SOLD_AT: Record<Experience, Record<NonNullable<Species["soldAt"]>, number>> = {
  new: { chain: 1, specialist: -0.3, order: -1.5 },
  some: { chain: 0.3, specialist: 0, order: -0.6 },
  seasoned: { chain: 0, specialist: 0, order: 0 },
};

/** What an animal is worth in this tank before looking at its company. Roughly -2 to 4. */
function merit(s: Species, c: Context): number {
  const known = c.scores.get(s.id);
  if (known !== undefined) return known;
  const { answers, water, temperature, litres } = c;
  const { looks } = answers;
  const share = s.minTankL / litres;
  let score = 0;
  score +=
    0.5 * centred(water.ph, s.ph) +
    0.4 * centred(water.gh, s.gh) +
    0.4 * centred(temperature.aim, s.tempC);
  score += 1.1 * (1 - Math.abs(s.activity - answers.activity) / 2);
  score += { peaceful: 0.6, "semi-aggressive": 0, aggressive: -0.8 }[s.temperament];
  score += {
    new: { easy: 0.6, moderate: -0.6, advanced: -2 },
    some: { easy: 0.4, moderate: 0.2, advanced: -1 },
    seasoned: { easy: 0.1, moderate: 0.4, advanced: 0.3 },
  }[answers.experience][s.difficulty];
  // Tolerated water is second best to water inside the range.
  if (outside(water.ph, s.ph) > 0) score -= 0.7;
  if (outside(water.gh, s.gh) > 0) score -= 0.4;
  // Fish from cool water bear a tropical tank, but constant heat near their limit does not suit them.
  if (has(s, "cool-water") && temperature.aim > s.tempC[1] - 2) score -= 1.2;
  // An animal that only just fits is a poor choice, and a nano fish is lost in a large tank.
  if (share > 0.85) score -= 0.4;
  if (share < 0.12) score -= 0.4;

  const vivid = vividness(s);
  if (looks.includes("colourful")) score += vivid * 1.3;
  if (looks.includes("natural")) score += (1 - vivid) * 0.6 - (has(s, "hybrid") ? 1.5 : 0);
  if (looks.includes("tiny") && s.kind === "fish")
    score += s.sizeCm <= 3 ? 1 : s.sizeCm <= 4.5 ? 0.3 : -0.4;
  if (looks.includes("large")) score += clamp((s.sizeCm - 5) / 8, -0.3, 1);
  if (looks.includes("unusual")) score += UNUSUAL.has(s.group) ? 0.8 : 0;

  // Price of the smallest proper group against the money there is for animals.
  const purse = purseOf(c);
  score -= clamp((mid(s.priceUsd) * s.minGroup) / purse, 0, 2) * 0.9;

  // A plan is no use when no shop nearby has the animals. Those who know their way around can order them.
  if (s.popular)
    score +=
      { new: 1.8, some: 1.3, seasoned: 0.7 }[answers.experience] *
      (looks.includes("unusual") ? 0.4 : 1);
  if (s.soldAt) score += SOLD_AT[answers.experience][s.soldAt];
  // Months of an empty tank are hard on a first plan.
  if (isFish(s) && needsOldTank(s) && answers.experience === "new") score -= 0.5;
  if (has(s, "wild-caught")) score -= 0.5;
  if (has(s, "fin-nipper")) score -= 0.4;
  if (has(s, "hybrid")) score -= 0.4;
  if (has(s, "conspecific-aggression")) score -= 0.2;
  if (s.confidence === "low") score -= 0.5;
  if (answers.plants !== "none" && (s.plantSafe === "caution" || has(s, "digger")))
    score -=
      answers.plants === "heavy" || answers.style === "iwagumi" || answers.style === "dutch"
        ? 1.8
        : 0.7;
  if (answers.invertebrates.includes("shrimp") && s.shrimpSafe === "caution") score -= 0.4;
  if (answers.substrate === "soil" && wantsHard(s)) score -= 1.5;
  if (answers.substrate !== "sand" && answers.substrate !== "any" && has(s, "fine-sand"))
    score -= 0.5;
  c.scores.set(s.id, score);
  return score;
}

/** Tap water a little off for an animal. Only one that was asked for comes with this. */
const isOffWater = (i: Issue): boolean => /^water-(soft|hard)/.test(ruleOf(i));
const AVOID = 3;

/** A large hunter that comes out when the others sleep is no calm company, even for fish too large to swallow. */
const prowls = (hunter: Species, other: Species): boolean =>
  has(hunter, "predator") &&
  has(hunter, "nocturnal") &&
  hunter.sizeCm > other.sizeCm &&
  other.temperament === "peaceful";
/** Company that the planner never adds on its own. Somebody who asks for both gets both, and the checks say what to do. */
const isPoorCompany = (a: Species, b: Species): boolean =>
  prowls(a, b) || prowls(b, a) || outfeeds(a, b) || outfeeds(b, a);

/** Cost of keeping two species together: Infinity when they must not meet. */
function friction(a: Species, b: Species, c: Context): number {
  const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
  const known = c.pairs.get(key);
  if (known !== undefined) return known;
  let cost = 0;
  const shared: Range = [Math.max(a.tempC[0], b.tempC[0]), Math.min(a.tempC[1], b.tempC[1])];
  if (shared[1] - shared[0] < 1) cost = Infinity;
  else
    for (const i of pairIssues(a, b, c.base)) {
      if (i.severity !== "note") cost = Infinity;
      else cost += isToWatch(i) ? AVOID : 0.35;
    }
  // One of them tires in the current that the other depends on.
  if ([a.flow, b.flow].sort().join() === "high,low") cost += AVOID;
  c.pairs.set(key, cost);
  return cost;
}

/* ---------------------------------------------------------------- themes */

interface Role {
  id: Exclude<RoleId, "wish">;
  /** Share of the bioload, before counts are rounded to whole groups. */
  weight: number;
  optional?: boolean;
  fits: (s: Species, chosen: readonly Species[]) => boolean;
  /** Extra points for what this role is about. */
  bonus?: (s: Species, chosen: readonly Species[]) => number;
}

interface Theme {
  id: ThemeId;
  /** Points for how well the theme matches the answers, or null when it cannot work here. */
  appeal: (c: Context) => number | null;
  roles: (c: Context) => Role[];
}

const isFish = (s: Species): boolean => s.kind === "fish";
const swims = (s: Species): boolean => s.levels.some((l) => l !== "bottom");
const schools = (s: Species): boolean =>
  isFish(s) &&
  s.minGroup >= 5 &&
  swims(s) &&
  s.temperament === "peaceful" &&
  !has(s, "territorial") &&
  !has(s, "species-only");
const dwells = (s: Species): boolean =>
  isFish(s) &&
  s.levels[0] === "bottom" &&
  s.temperament !== "aggressive" &&
  !has(s, "species-only");
const stars = (s: Species): boolean =>
  isFish(s) &&
  s.minGroup <= 3 &&
  s.sizeCm >= 4.5 &&
  swims(s) &&
  s.temperament !== "aggressive" &&
  !has(s, "species-only");
/** Above zero for a centrepiece that suits the size of the tank, below for one that would be lost in it. */
const presence = (s: Species, { litres }: Context): number =>
  clamp(Math.log(s.minTankL / (litres * 0.4)), -1.2, 0.3) * 0.7;
const largest = (list: readonly Species[]): number => Math.max(0, ...list.map((s) => s.sizeCm));
/** Shrimp for a peaceful tank, without the ones that hunt or fight. */
const grazes = (s: Species): boolean =>
  s.kind === "shrimp" && s.temperament === "peaceful" && !has(s, "species-only");

const schoolRole = (weight: number, more: Partial<Role> = {}): Role => ({
  id: "school",
  weight,
  fits: schools,
  ...more,
});
const bottomRole = (weight: number): Role => ({
  id: "bottom",
  weight,
  optional: true,
  fits: (s, chosen) => dwells(s) && !chosen.some((o) => dwells(o) && has(o, "territorial")),
  // Groups that sift the floor are livelier than one shy animal under a root.
  bonus: (s) => (s.minGroup >= 4 ? 0.4 : 0) + (has(s, "nocturnal") ? -0.4 : 0),
});

const cleanupRoles = ({ answers }: Context): Role[] => [
  ...(answers.invertebrates.includes("shrimp")
    ? [
        {
          id: "shrimp",
          weight: 0,
          fits: grazes,
        } satisfies Role,
      ]
    : []),
  ...(answers.invertebrates.includes("snails")
    ? [
        {
          id: "snail",
          weight: 0,
          optional: true,
          fits: (s: Species) => s.kind === "snail",
        } satisfies Role,
      ]
    : []),
];

const THEMES: readonly Theme[] = [
  {
    id: "layers",
    appeal: ({ litres, answers }) =>
      litres < 50 ? null : 0.6 + (answers.looks.includes("centrepiece") ? 0.5 : 0),
    roles: (c) => [
      {
        id: "star",
        weight: 0.24,
        fits: stars,
        bonus: (s) => (s.levels.includes("top") ? 0.3 : 0) + presence(s, c),
      },
      schoolRole(0.4, {
        bonus: (s, chosen) => (s.sizeCm * 1.5 <= largest(chosen) ? 0.3 : -0.3),
      }),
      ...(c.litres >= 150
        ? [
            {
              id: "second",
              weight: 0.2,
              optional: true,
              fits: schools,
              bonus: (s: Species, chosen: readonly Species[]) =>
                chosen.some((o) => schools(o) && o.levels.join() !== s.levels.join()) ? 0.3 : -0.4,
            } satisfies Role,
          ]
        : []),
      bottomRole(0.22),
      ...cleanupRoles(c),
    ],
  },
  {
    id: "shoal",
    appeal: ({ litres, answers }) =>
      litres < 40 ? null : 0.5 + (answers.looks.includes("shoal") ? 0.6 : 0),
    roles: (c) => [
      schoolRole(0.72, {
        // Species that stay small and want larger groups show real shoaling.
        bonus: (s) => clamp((7 - s.sizeCm) / 6, -0.3, 0.6) + clamp((s.minGroup - 6) / 10, 0, 0.4),
      }),
      bottomRole(0.28),
      ...cleanupRoles(c),
    ],
  },
  {
    id: "character",
    appeal: ({ litres, answers }) =>
      litres < 28
        ? null
        : 0.45 +
          (answers.looks.includes("centrepiece") ? 0.4 : 0) +
          (answers.looks.includes("unusual") ? 0.3 : 0),
    roles: (c) => [
      {
        id: "star",
        weight: 0.3,
        fits: (s) =>
          isFish(s) &&
          s.minGroup <= 3 &&
          s.temperament !== "aggressive" &&
          !has(s, "species-only") &&
          [
            "dwarf-cichlid",
            "betta",
            "gourami",
            "goby",
            "killifish",
            "angelfish-discus",
            "american-cichlid",
            "oddball",
          ].includes(s.group),
        bonus: (s) =>
          (has(s, "territorial") || has(s, "conspecific-aggression") ? 0.5 : 0) +
          (s.group === "gourami" ? -0.3 : 0.2) +
          presence(s, c),
      },
      schoolRole(0.45, {
        // Company that keeps away from the star's part of the tank.
        bonus: (s, chosen) =>
          chosen.some((o) => o.levels.some((l) => s.levels.includes(l))) ? -0.2 : 0.4,
      }),
      {
        ...bottomRole(0.2),
        fits: (s, chosen) =>
          dwells(s) && !chosen.some((o) => !schools(o) && o.levels.includes("bottom")),
      },
      ...cleanupRoles(c),
    ],
  },
  {
    id: "micro",
    appeal: ({ litres, answers }) => {
      const tiny = answers.looks.includes("tiny");
      return litres > 130 && !tiny ? null : (tiny ? 1 : 0.2) + (litres < 70 ? 0.5 : 0);
    },
    roles: (c) => {
      const small = (s: Species): boolean => schools(s) && s.sizeCm <= 3.6;
      return [
        schoolRole(0.55, { fits: small }),
        ...(c.litres >= 40
          ? [
              {
                id: "second",
                weight: 0.35,
                optional: true,
                fits: (s: Species) => small(s) || (dwells(s) && s.sizeCm <= 4),
              } satisfies Role,
            ]
          : []),
        ...cleanupRoles(c),
      ];
    },
  },
  {
    id: "inverts",
    appeal: ({ litres, answers }) =>
      answers.invertebrates.includes("shrimp")
        ? litres <= 200
          ? 0.4 + (litres < 60 ? 0.8 : 0)
          : null
        : // Below the size of any fish it is the only plan there is, and in a small cube often the best one.
          litres < 28
          ? 1.2
          : litres < 60
            ? 0.2
            : null,
    roles: () => [
      { id: "shrimp", weight: 0, fits: grazes },
      { id: "snail", weight: 0, optional: true, fits: (s) => s.kind === "snail" },
      {
        id: "school",
        weight: 0.4,
        optional: true,
        fits: (s) => schools(s) && s.sizeCm <= 3.6 && s.shrimpSafe === "yes",
      },
    ],
  },
  {
    id: "rift",
    appeal: ({ litres, water, answers }) =>
      litres < 180 ||
      water.gh < 8 ||
      water.ph < 7.4 ||
      answers.plants === "heavy" ||
      answers.experience === "new" ||
      answers.invertebrates.includes("shrimp")
        ? null
        : 0.3 +
          (answers.looks.includes("colourful") ? 0.3 : 0) +
          (answers.plants === "none" ? 0.7 : 0) +
          (answers.activity >= 4 ? 0.3 : 0),
    roles: () => {
      const lake = (s: Species): boolean =>
        s.group === "malawi-cichlid" || s.group === "tanganyika-cichlid";
      const same = (s: Species, chosen: readonly Species[]): boolean =>
        lake(s) && chosen.every((o) => !lake(o) || o.group === s.group);
      return [
        { id: "star", weight: 0.4, fits: lake },
        { id: "school", weight: 0.35, optional: true, fits: same },
        { id: "second", weight: 0.25, optional: true, fits: same },
      ];
    },
  },
  {
    id: "lively",
    appeal: ({ tank, answers }) =>
      tank.lengthCm < 60 || answers.activity < 3 ? null : answers.activity >= 4 ? 0.9 : 0.1,
    roles: (c) => {
      const quick = (s: Species): boolean =>
        isFish(s) &&
        s.activity >= 4 &&
        s.minGroup >= 5 &&
        swims(s) &&
        s.temperament !== "aggressive";
      return [
        schoolRole(0.5, { fits: quick }),
        { id: "second", weight: 0.3, optional: true, fits: quick },
        bottomRole(0.2),
        ...cleanupRoles(c),
      ];
    },
  },
  {
    id: "solo",
    appeal: ({ answers, litres }) =>
      answers.looks.includes("unusual") || answers.looks.includes("large") || litres < 45
        ? 0.2
        : null,
    roles: (c) => [
      {
        id: "star",
        weight: 1,
        fits: (s) =>
          isFish(s) &&
          (has(s, "species-only") || s.sizeCm >= 14 || (c.litres < 45 && s.minGroup === 1)),
      },
      ...cleanupRoles(c),
    ],
  },
];

/* ---------------------------------------------------------------- filling the roles */

interface Choice {
  species: Species;
  role: RoleId;
  weight: number;
  /** One of the wishes. */
  asked?: true;
}
interface Selection {
  picks: Choice[];
  score: number;
}

const BEAM = 5;
const CANDIDATES = 14;

interface Scored {
  species: Species;
  score: number;
}
const byScore = (a: Scored, b: Scored): number =>
  b.score - a.score || (a.species.id < b.species.id ? -1 : 1);

/** The best candidates for a role beside the animals already chosen. */
function shortlist(
  role: Role,
  chosen: readonly Species[],
  pool: readonly Species[],
  c: Context,
): Scored[] {
  const ranked = pool
    .filter(
      (s) =>
        !chosen.includes(s) &&
        role.fits(s, chosen) &&
        goesWith(chosen, s) &&
        !chosen.some((o) => isPoorCompany(s, o)),
    )
    .map((species): Scored => {
      const variety = chosen.length
        ? chosen.reduce((sum, o) => sum + contrast(species, o), 0) / chosen.length
        : 0;
      const repeated = (c.used.get(species.id) ?? 0) * 1.6 + (c.used.get(species.group) ?? 0) * 0.3;
      const score =
        merit(species, c) + (role.bonus?.(species, chosen) ?? 0) + variety * 0.9 - repeated;
      return { species, score };
    })
    .sort(byScore);
  // The pair rules are the slow part and only ever lower a score, so they run from the top down and stop
  // once enough candidates have passed.
  const out: Scored[] = [];
  for (const { species, score } of ranked) {
    if (out.length === CANDIDATES) break;
    const against = chosen.reduce((sum, o) => sum + friction(species, o, c), 0);
    if (Number.isFinite(against)) out.push({ species, score: score - against });
  }
  return out;
}

function fillRoles(
  theme: Theme,
  wishes: readonly Species[],
  pool: readonly Species[],
  c: Context,
): Selection[] {
  const wished: Choice[] = wishes.map((species) => ({
    species,
    role: "wish",
    weight: 0.3,
    asked: true,
  }));
  const company = wishes.some((s) => takesCare(s, c)) ? pool.filter((s) => !isFish(s)) : pool;
  let beam: Selection[] = [{ picks: wished, score: 0 }];
  // Two kinds of fish that were asked for can fill a small tank on their own.
  let alone: Selection | null =
    wishes.filter(isFish).length >= 2 ? { picks: wished, score: 0 } : null;
  for (const role of theme.roles(c)) {
    const next: Selection[] = [];
    // An animal the user asked for already plays this part.
    const withOwn = ({ picks, score }: Selection): Selection | null => {
      const own = picks.find((p) => p.role === "wish" && role.fits(p.species, []));
      return own
        ? {
            picks: picks.map((p) => (p === own ? { ...p, role: role.id, weight: role.weight } : p)),
            score: score + 1,
          }
        : null;
    };
    alone = alone && (withOwn(alone) ?? alone);
    for (const state of beam) {
      const chosen = state.picks.map((p) => p.species);
      const own = withOwn(state);
      if (own) {
        next.push(own);
        continue;
      }
      const options = shortlist(role, chosen, company, c);
      for (const { species, score } of options)
        next.push({
          picks: [...state.picks, { species, role: role.id, weight: role.weight }],
          score: state.score + score,
        });
      if (role.optional || (!options.length && state.picks.length))
        next.push({ ...state, score: state.score + 0.4 });
    }
    beam = next.sort((a, b) => b.score - a.score).slice(0, BEAM);
  }
  const isAlone = (s: Selection): boolean => s.picks.length === wished.length;
  return [
    ...beam.filter((s) => s.picks.length > 0),
    ...(alone && !beam.some(isAlone) ? [alone] : []),
  ];
}

/** Bioload to aim for. New keepers get more margin, and so do people with little time. */
function targetPercent({ answers }: Context): number {
  // Leave room for changes in plant growth. This is a planning margin, not extra filter capacity.
  if (answers.substrate === "walstad") return 50;
  const base = { new: 68, some: 78, seasoned: 86 }[answers.experience];
  return base - (answers.minutesPerWeek < 30 ? 8 : 0);
}

/** Animals that defend a patch against their own kind: a pair or trio, not a group. */
const paired = (s: Species): boolean =>
  s.minGroup <= 3 && (has(s, "territorial") || has(s, "conspecific-aggression"));

function loner(s: Species): boolean {
  return (
    s.minGroup === 1 && (has(s, "conspecific-aggression") || has(s, "territorial") || s.sizeCm > 10)
  );
}

/** Large shrimp that catch their food from the current. The water feeds a few of them, not a colony. */
const fans = (s: Species): boolean => s.kind === "shrimp" && s.diet === "filter-feeder";

/** The largest school of one species: as many as the purse allows, and no more than reads as one group. */
const schoolLimit = (s: Species, c: Context): number =>
  clamp(
    Math.floor((purseOf(c) * 0.6) / mid(s.priceUsd)),
    s.minGroup,
    s.sizeCm > 6 ? Math.max(s.minGroup, 20) : Math.round(clamp(30 + c.litres / 8, 36, 80)),
  );

/**
 * Whole groups that together land near the target, or null when even the smallest groups are too much. With `early`,
 * animals that wait for an old tank come in the smallest group, and those that go in first get the room.
 */
function countsFor(
  picks: readonly Choice[],
  design: TankDesign,
  c: Context,
  early: boolean,
): Livestock[] | null {
  const capacity = capacityLitres(design);
  const goal = (capacity * targetPercent(c)) / 100;
  const total = picks.reduce((sum, p) => sum + p.weight, 0) || 1;
  const rows = picks.map(({ species: s, role, weight }) => {
    const each = litresEach(s, "bioload");
    const usual =
      s.kind === "shrimp"
        ? fans(s)
          ? 4
          : Math.max(s.minGroup, 30)
        : s.kind === "snail"
          ? Math.max(s.minGroup, 5)
          : loner(s)
            ? 1
            : paired(s) || (role === "star" && s.minGroup <= 3)
              ? Math.max(2, s.minGroup)
              : role === "bottom" || s.group === "algae-eater"
                ? Math.max(s.minGroup, s.sizeCm > 7 ? 6 : 10)
                : s.group === "gourami"
                  ? Math.max(s.minGroup, 6)
                  : schoolLimit(s, c);
    const most = Math.min(usual, mostKept(c.base, s));
    const wanted =
      s.kind === "shrimp"
        ? c.litres / (fans(s) ? 60 : 7)
        : s.kind === "snail"
          ? c.litres / 45
          : ((weight / total) * goal) / each;
    const few = early && needsOldTank(s);
    const flexible =
      !few && isFish(s) && role !== "star" && role !== "bottom" && !loner(s) && !paired(s);
    return {
      s,
      each,
      most,
      flexible,
      count: few ? s.minGroup : clamp(Math.round(wanted), Math.min(s.minGroup, most), most),
    };
  });
  const load = (): number => rows.reduce((sum, r) => sum + r.each * r.count, 0);
  // Too full: thin the groups that take most room, but never below a proper group.
  while (load() > goal * 1.03) {
    const row = rows
      .filter((r) => r.count > r.s.minGroup)
      .sort((a, b) => b.each * b.count - a.each * a.count)[0];
    if (!row) break;
    row.count -= 1;
  }
  if (load() > capacity * (c.answers.substrate === "walstad" ? 0.6 : 0.9)) return null;
  // Room left: one larger school looks better than an extra species.
  const school = rows.filter((r) => r.flexible).sort((a, b) => a.each - b.each)[0];
  while (school && school.count < school.most && load() + school.each <= goal) school.count += 1;
  return rows.map(({ s, count }) => ({ speciesId: s.id, count }));
}

/* ---------------------------------------------------------------- substrate, plants, equipment, scene */

type Bed = Exclude<SetupAnswers["substrate"], "any"> | "reef-sand";

function bedFor(theme: ThemeId, animals: readonly Species[], c: Context): Bed {
  const { substrate, plants, light } = c.answers;
  if (theme === "rift") return "reef-sand";
  if (substrate !== "any") return substrate;
  if (c.answers.start === "existing") return "sand";
  if (animals.some((s) => has(s, "fine-sand") || has(s, "burrower"))) return "sand";
  // Soil earns its price only where plants feed on it, and very hard water spends it within months.
  if (
    (plants === "heavy" || (plants === "moderate" && light !== "low")) &&
    c.water.kh < 8 &&
    c.answers.budgetUsd >= 450 &&
    !animals.some(wantsHard)
  )
    return "soil";
  return "sand";
}

const BED_RULE: Record<Bed, (m: Material) => boolean> = {
  walstad: (m) => m.id === DIRT_ID,
  soil: (m) => m.nutrientRich && m.hardness === "lowers",
  sand: (m) =>
    m.ph === "neutral" &&
    (m.grainMm?.[0] ?? 0) >= 0.3 &&
    (m.grainMm?.[1] ?? 9) <= 1.6 &&
    m.safeForBottomDwellers === "yes",
  gravel: (m) =>
    m.ph === "neutral" &&
    (m.grainMm?.[0] ?? 0) >= 1.5 &&
    (m.grainMm?.[1] ?? 9) <= 6 &&
    // Black gravel, which looks nothing like the one in the picture.
    !/^basalt/.test(m.id),
  "reef-sand": (m) =>
    m.hardness === "raises" && (m.grainMm?.[0] ?? 9) < 1 && m.safeForBottomDwellers !== "no",
};
const BED_ASSET: Record<Bed, readonly string[]> = {
  walstad: [WALSTAD_BED.asset],
  soil: ["aqua-soil"],
  // The bed on the shopping list is a pale sand, so no picture shows a black one.
  sand: ["natural-sand"],
  gravel: ["river-gravel"],
  "reef-sand": ["white-aragonite"],
};

function substrateFor(bed: Bed, option: number, kb: Kb): { id: string; asset: string } {
  const assets = BED_ASSET[bed];
  const perLitre = (m: Material): number => mid(m.priceUsdPerKg) * m.densityKgPerL;
  const best = kb.materials
    .filter((m) => m.type === "substrate" && BED_RULE[bed](m))
    .sort((a, b) => perLitre(a) - perLitre(b))[0];
  return { id: best?.id ?? assets[0], asset: assets[option % assets.length] };
}

const LIGHT_RANK: Record<LightLevel, number> = { low: 0, medium: 1, high: 2 };
const PLANT_RANK: Record<PlantLevel, number> = { none: 0, light: 1, moderate: 2, heavy: 3 };
/** Pots per square metre of floor. */
const POTS: Record<PlantLevel, number> = { none: 0, light: 13, moderate: 32, heavy: 58 };

type PlantZone = ReturnType<typeof zoneOf>;
/** How many kinds each style wants per zone, and the share of the pots they get. */
const PLANTING: Record<Goals["style"], readonly (readonly [PlantZone, number, number])[]> = {
  nature: [
    ["back", 2, 0.4],
    ["attached", 2, 0.2],
    ["front", 1, 0.2],
    ["middle", 1, 0.2],
  ],
  iwagumi: [
    ["front", 1, 0.85],
    ["attached", 1, 0.15],
  ],
  dutch: [
    ["back", 3, 0.5],
    ["middle", 2, 0.3],
    ["front", 1, 0.2],
  ],
  jungle: [
    ["back", 3, 0.5],
    ["attached", 2, 0.25],
    ["middle", 1, 0.15],
    ["surface", 1, 0.1],
  ],
  biotope: [
    ["back", 1, 0.45],
    ["attached", 1, 0.3],
    ["surface", 1, 0.25],
  ],
  classical: [
    ["back", 2, 0.5],
    ["middle", 2, 0.35],
    ["attached", 1, 0.15],
  ],
  bare: [["attached", 1, 1]],
};

function plantsFor(
  c: Context,
  tempC: number,
  animals: readonly Species[],
  { co2, lightLevel }: EquipmentSpec,
  bed: Bed,
): Planting[] {
  const { answers, kb, tank, water } = c;
  if (answers.plants === "none") return [];
  const rough = animals.some((s) => s.plantSafe !== "yes" || has(s, "digger"));
  const depth = tank.heightCm - tank.waterGapCm - 5;
  const inside = (v: number, [low, high]: Range, slack: number): boolean =>
    v >= low - slack && v <= high + slack;
  const usable = kb.plants.filter(
    (p) =>
      growsUnderWater(p) &&
      LIGHT_RANK[p.light] <= LIGHT_RANK[lightLevel] &&
      (p.co2 !== "required" || co2 === "injected") &&
      SKILL[answers.experience].includes(p.difficulty) &&
      (!rough || p.toughAgainstFish) &&
      outside(tempC, p.tempC) === 0 &&
      bearsRoom(p, c) &&
      inside(water.ph, p.ph, 0.3) &&
      inside(water.gh, p.gh, 2) &&
      p.heightCm[0] <= depth,
  );
  const chosen: Plant[] = [];
  const worth = (p: Plant, zone: PlantZone): number => {
    let score = plantAsset(p).exact ? 1 : 0;
    score += { easy: 0.6, moderate: 0.1, advanced: -0.3 }[p.difficulty];
    if (p.co2 === "helpful" && co2 === "none") score -= zone === "front" ? 0.3 : 0.6;
    if (p.richSubstrate && bed !== "soil" && bed !== "walstad") score -= 0.3;
    if (bed === "walstad") {
      if (p.growth === "fast") score += 1.5;
      if (p.feeding === "roots") score += 0.6;
    }
    // Fast growers keep a young tank clear of algae. Slow ones save time.
    score +=
      answers.minutesPerWeek < 40
        ? { slow: 0.4, medium: 0.1, fast: -0.2 }[p.growth]
        : { slow: 0, medium: 0.1, fast: 0.3 }[p.growth];
    if (zone === "back") score += clamp(p.heightCm[1] / depth, 0, 1) * 0.5;
    if (zone === "front")
      score += p.form === "algae-ball" ? -0.5 : clamp((14 - p.heightCm[1]) / 12, -0.6, 0.6);
    if (zone === "surface") score += p.heightCm[1] >= 1 ? 0.4 : -0.4;
    score -= mid(p.priceUsd) / 25;
    // Water a little off is only for want of a plant that suits it.
    if (outside(water.ph, p.ph) > 0 || outside(water.gh, p.gh) > 0) score -= 2.5;
    // One plant that fills half of what the level allows leaves no room for others.
    score -= clamp((2 * coverOf(p, tank)) / mostCover(answers.plants) - 1, 0, 2);
    const accents = chosen.filter((o) => o.colour !== "green").length;
    if (p.colour !== "green")
      score += accents ? -0.5 : answers.looks.includes("colourful") ? 0.6 : 0.2;
    if (chosen.some((o) => o.scientific.split(" ")[0] === p.scientific.split(" ")[0])) score -= 0.8;
    if (chosen.some((o) => plantAsset(o).asset === plantAsset(p).asset)) score -= 1;
    score -= (c.used.get(p.id) ?? 0) * 0.7;
    if (p.confidence === "low") score -= 0.4;
    return score;
  };

  const kinds = { none: 0, light: 3, moderate: 5, heavy: 7 }[answers.plants];
  const pots = Math.max(
    kinds > 3 ? 4 : 2,
    Math.round(((tank.lengthCm * tank.widthCm) / 1e4) * POTS[answers.plants]),
  );
  // One kind per zone first, then a second and third where the style wants them.
  // Reserve space for rooted plants and some floating growth even in a carpet or rock layout.
  const planting = bed === "walstad" ? PLANTING.jungle : PLANTING[answers.style];
  const zones = planting.map(([zone, number, share]) => ({
    zone,
    number,
    share,
    plants: [] as Plant[],
  }));
  for (let round = 0; round < 3; round += 1)
    for (const z of zones) {
      if (round >= z.number || chosen.length >= kinds) continue;
      const best = usable
        .filter((p) => zoneOf(p) === z.zone && !chosen.includes(p))
        .map((plant) => ({ plant, score: worth(plant, z.zone) }))
        .sort((a, b) => b.score - a.score || (a.plant.id < b.plant.id ? -1 : 1))[0];
      if (!best) continue;
      z.plants.push(best.plant);
      chosen.push(best.plant);
    }
  const plan = zones.flatMap((z) =>
    z.plants.map((plant) => ({ plant, share: z.share / z.plants.length })),
  );
  const total = plan.reduce((sum, p) => sum + p.share, 0) || 1;
  const wanted = plan.map(({ plant, share }) => ({
    plant,
    count: Math.max(1, Math.round((pots * share) / total)),
  }));
  return fillFloor(wanted, answers.plants, tank).map(({ plant, count }) => ({
    plantId: plant.id,
    count,
  }));
}

function equipmentSpec(
  animals: readonly Species[],
  theme: ThemeId,
  tempC: number,
  c: Context,
): EquipmentSpec {
  const { answers, litres } = c;
  const { plants, light, budgetUsd, experience, minutesPerWeek } = answers;
  const fish = animals.filter(isFish);
  const still = fish.some((s) => s.flow === "low");
  const strong = fish.some((s) => s.flow === "high");
  const filterType: EquipmentSpec["filterType"] =
    theme === "inverts" || litres < 45
      ? "sponge"
      : // Filter bacteria are slow in cool water. A large cool tank needs the room for more of them.
        litres > 320 || (litres >= 140 && (budgetUsd >= 550 || tempC < 22))
        ? "canister"
        : "hob";
  const lush = light === "high" && (plants === "heavy" || plants === "moderate");
  const co2 =
    lush && budgetUsd >= 650 && experience !== "new" && minutesPerWeek >= 45 ? "injected" : "none";
  const need = flowNeedOf(
    animals.map((species) => ({ species, count: species.minGroup })),
    co2 === "injected",
  );
  const turnover = {
    gentle: 4,
    community: strong && !still ? 8 : still && !strong ? 5 : 6,
    messy: 8,
    "high-tech": still ? 9 : 10,
    stream: 15,
  }[need];
  return {
    filterId: null,
    filterType,
    turnover,
    filterStrength: filterType === "canister" || theme === "rift" ? "heavy" : "standard",
    heater: answers.temperature !== "unheated",
    airStone:
      filterType !== "sponge" && (tempC >= 27 || animals.some((s) => has(s, "high-oxygen"))),
    co2,
    // Bright light without added CO2 feeds algae before plants.
    lightLevel: plants === "none" ? "low" : light === "high" && co2 === "none" ? "medium" : light,
    lightHours: 8,
  };
}

const STONE_CHOICES: Record<Goals["style"], readonly Stone[]> = {
  nature: ["seiryu", "dragon", "slate"],
  iwagumi: ["seiryu", "dragon", "slate"],
  dutch: ["dragon", "river", "slate"],
  jungle: ["dragon", "lava", "river"],
  biotope: ["river", "sandstone", "slate"],
  classical: ["slate", "river", "sandstone"],
  bare: ["river", "slate", "dragon"],
};
const LAKE_STONES: readonly Stone[] = ["limestone", "slate", "sandstone"];

/** Stone that suits the water: limestone only where the animals like it hard, rough lava not under soft bellies. */
function stoneFor(theme: ThemeId, animals: readonly Species[], option: number, c: Context): Stone {
  const soft = animals.some((s) => s.gh[1] <= 10 || has(s, "blackwater"));
  const bellies = animals.some((s) => s.group === "corydoras" || s.group === "loach");
  const list = (theme === "rift" ? LAKE_STONES : STONE_CHOICES[c.answers.style]).filter(
    (s) => !(soft && (s === "seiryu" || s === "limestone")) && !(bellies && s === "lava"),
  );
  return list[option % list.length] ?? "river";
}

const STANDS: Record<Goals["room"], readonly SceneSpec["stand"][]> = {
  living: [
    { style: "cabinet", material: "walnut", accent: "aged-brass" },
    { style: "antique", material: "mahogany-antique", accent: "aged-brass" },
    { style: "cabinet", material: "oak", accent: "blackened-steel" },
  ],
  bedroom: [
    { style: "cabinet", material: "oak", accent: "aged-brass" },
    { style: "plinth", material: "limewash-plaster", accent: "oak" },
    { style: "cabinet", material: "walnut", accent: "aged-brass" },
  ],
  office: [
    { style: "frame", material: "blackened-steel", accent: "oak" },
    { style: "plinth", material: "nero-marquina-marble", accent: "aged-brass" },
    { style: "cabinet", material: "walnut", accent: "blackened-steel" },
  ],
  kids: [
    { style: "cabinet", material: "oak", accent: "blackened-steel" },
    { style: "frame", material: "reclaimed-pine", accent: "blackened-steel" },
    { style: "cabinet", material: "walnut", accent: "aged-brass" },
  ],
  other: [
    { style: "cabinet", material: "oak", accent: "blackened-steel" },
    { style: "plinth", material: "travertine", accent: "aged-brass" },
    { style: "frame", material: "blackened-steel", accent: "reclaimed-pine" },
  ],
};
const CLASSICAL_STAND: SceneSpec["stand"] = {
  style: "antique",
  material: "mahogany-antique",
  accent: "aged-brass",
};

const BACKGROUND: Record<Goals["style"], SceneSpec["background"]["type"]> = {
  nature: "black",
  iwagumi: "frosted",
  dutch: "black",
  jungle: "black",
  biotope: "black",
  classical: "black",
  bare: "white",
};

/** What the layout needs beyond the design itself. */
interface Arrangement {
  stone: Stone;
  wood: Wood;
  seed: number;
  reef: boolean;
}

function sceneFor(
  theme: ThemeId,
  bed: Bed,
  asset: string,
  animals: readonly Species[],
  lightLevel: LightLevel,
  option: number,
  c: Context,
): { scene: SceneSpec; layout: Arrangement } {
  const { answers, tank } = c;
  const { style } = answers;
  const deep = animals.some((s) => has(s, "burrower"));
  const frontCm = bed === "soil" ? 3 : deep ? 4 : 2.5;
  const rise = { nature: 5, iwagumi: 5, dutch: 4, jungle: 4, biotope: 2, classical: 2, bare: 1 }[
    style
  ];
  const backCm = Math.round(
    frontCm + (theme === "rift" ? 1 : rise * clamp(tank.heightCm / 45, 0.5, 1.4)),
  );
  const eatsWood = animals.some((s) => has(s, "wood-eater"));
  const dark = animals.some((s) => has(s, "blackwater"));
  const hard = theme === "rift" || c.water.gh > 14;
  const woods: readonly Wood[] =
    dark || option % 2
      ? ["malaysian-driftwood", "spider-wood"]
      : ["spider-wood", "malaysian-driftwood"];
  // Wood makes water softer and more acidic, which hard-water fish do not want.
  const bare = (theme === "rift" || animals.some(wantsHard)) && !eatsWood;
  const wood: Wood = bare ? "none" : hard ? "spider-wood" : woods[0];
  const scene: SceneSpec = {
    roomId: "study",
    time: "evening",
    stand: style === "classical" ? CLASSICAL_STAND : STANDS[answers.room][option % 3],
    background: { type: theme === "rift" ? "blue-gradient" : BACKGROUND[style] },
    substrate:
      bed === "walstad"
        ? { asset, frontCm: WALSTAD_BED.frontCm, backCm: WALSTAD_BED.backCm, sculpt: [] }
        : { asset, frontCm, backCm, sculpt: [] },
    lamp: {
      style:
        style === "classical"
          ? "pendant-brass"
          : answers.light === "high"
            ? "pendant-black"
            : tank.frame === "rimless"
              ? "slim"
              : "wood",
      intensity: { low: 0.6, medium: 0.8, high: 1 }[lightLevel],
      kelvin: theme === "rift" ? 8000 : dark ? 5500 : 6500,
    },
    tannins: dark ? 0.4 : wood === "malaysian-driftwood" ? 0.22 : wood === "spider-wood" ? 0.1 : 0,
    items: [],
  };
  const stone = stoneFor(theme, animals, option, c);
  return { scene, layout: { stone, wood, seed: option + 1, reef: theme === "rift" } };
}

/** Fills the scene to match the tank, plants and equipment of the design. */
function arrange(design: TankDesign, { reef, ...layout }: Arrangement, kb: Kb): TankDesign {
  const { tank, scene, plants, equipment, goals } = design;
  const items = layoutScene(
    {
      ...layout,
      tank,
      substrateCm: (scene.substrate.frontCm + scene.substrate.backCm) / 2,
      style: goals.style,
      plants: plants.flatMap(({ plantId, count }) => {
        const plant = kb.plantsById.get(plantId);
        return plant ? [{ plant, count }] : [];
      }),
      equipment,
    },
    reef ? "reef" : undefined,
  );
  return { ...design, scene: { ...scene, items } };
}

/* ---------------------------------------------------------------- whole tanks */

interface Candidate {
  theme: Theme;
  state: Selection;
  design: TankDesign;
  layout: Arrangement;
  issues: Issue[];
  score: number;
  /** See countsFor. */
  early: boolean;
}

/** What it costs to have fewer late animals than fit: a full tank wins when it is close, but shrimp someone asked for stay. */
const FEWER_LATE = 0.3;

function assemble(
  theme: Theme,
  state: Selection,
  option: number,
  c: Context,
  early = false,
): Candidate | null {
  const { kb } = c;
  const animals = state.picks.map((p) => p.species);
  const shared: Range = animals.reduce<Range>((r, s) => warmth(s, r), c.temperature.range);
  if (shared[0] > shared[1]) return null;
  const room = Math.min(0.5, (shared[1] - shared[0]) / 2);
  const tempC = Math.round(clamp(c.temperature.aim, shared[0] + room, shared[1] - room) * 2) / 2;

  const equipment = equipmentSpec(animals, theme.id, tempC, c);
  const bed = bedFor(theme.id, animals, c);
  const { id: substrateId, asset } = substrateFor(bed, option, kb);
  const plants = plantsFor(c, tempC, animals, equipment, bed);
  if (
    bed === "walstad" &&
    (substrateId !== DIRT_ID ||
      !plants.some((p) => kb.plantsById.get(p.plantId)?.growth === "fast"))
  )
    return null;
  const lid = c.tank.lid || animals.some((s) => has(s, "jumper") || has(s, "escape-artist"));
  const { scene, layout } = sceneFor(
    theme.id,
    bed,
    asset,
    animals,
    equipment.lightLevel,
    option,
    c,
  );
  const draft: TankDesign = {
    ...c.base,
    tank: { ...c.tank, lid },
    water: { ...c.water, tempC },
    substrateId,
    equipment,
    plantLevel: levelOfPlants({ plants, tank: c.tank }, kb),
    plants,
    scene,
  };
  const livestock = countsFor(state.picks, draft, c, early);
  if (bed === "walstad" && draft.plantLevel !== "heavy") return null;
  if (!livestock) return null;
  const design = arrange({ ...draft, livestock }, layout, kb);
  const issues = checkTank(design, kb, c.prefs);
  if (issues.some((i) => i.severity === "stop")) return null;

  const levels = new Set(animals.filter(isFish).flatMap((s) => s.levels));
  const warnings = issues.filter((i) => i.severity === "warn").length;
  const notes = issues.filter(
    (i) => i.severity === "note" && i.topic !== "cycle" && i.id !== "medicine",
  ).length;
  // The average, so that a theme with more roles does not win by adding up more scores.
  const quality = state.score / Math.max(1, state.picks.length);
  return {
    theme,
    state,
    design,
    layout,
    issues,
    score:
      quality +
      levels.size * 0.15 -
      warnings * 0.8 -
      notes * 0.08 -
      (early ? FEWER_LATE : 0) +
      (theme.appeal(c) ?? 0),
    early,
  };
}

/** Everything a person with a tank already owns. */
const OWNED: readonly string[] = [
  "substrate",
  "hardscape",
  "tank",
  "stand",
  "lid",
  "filter",
  "heater",
  "light",
  "air",
  "co2",
  "ornaments",
  "first-fertiliser",
  "root-tabs",
  "first-food",
  "test-kit",
  "test-hardness",
  "conditioner",
  "ammonia",
  "tools",
];

interface Priced {
  candidate: Candidate;
  cost: BudgetResult;
  /** The light was cut back to low, with plants to match. */
  dimmer: boolean;
}

/** Applies the suggested savings one by one until the tank fits the budget, unless the answers rule one out. */
function savings(
  candidate: Candidate,
  c: Context,
  owned: readonly string[],
  allowed: (design: TankDesign) => boolean,
): Priced {
  const { answers, kb, prefs } = c;
  const warnings = (list: Issue[]): number => list.filter((i) => i.severity !== "note").length;
  let current = candidate;
  let cost = budget(current.design, kb, { owned, prefs });
  // Group sizes were chosen with the price in mind, so animals are not cut here.
  const refused = new Set<string>(answers.substrate === "soil" ? ["sand", "fewer"] : ["fewer"]);
  // Plants that need bright light need the gas with it, or algae get there first.
  if (candidate.design.plants.some((p) => kb.plantsById.get(p.plantId)?.light === "high"))
    refused.add("no-co2");
  while (cost.setup.over > 0) {
    const swap = cost.swaps.find((s) => s.saves > 0 && !refused.has(s.id));
    if (!swap) break;
    refused.add(swap.id);
    const cheaper = { ...current.design, ...swap.patch };
    if (swap.id === "no-co2" && cheaper.equipment.lightLevel === "high")
      cheaper.equipment = { ...cheaper.equipment, lightLevel: "medium" };
    const design = arrange(cheaper, current.layout, kb);
    const issues = checkTank(design, kb, prefs);
    if (warnings(issues) > warnings(current.issues) || !allowed(design)) continue;
    current = { ...current, design, issues };
    cost = budget(design, kb, { owned, prefs });
  }
  // Last, the kinds of fish that nobody asked for and that the plan is not named after wait for another day.
  for (const role of ["bottom", "second"]) {
    const { design, state } = current;
    const out = state.picks.filter((p) => p.role === role && !p.asked).map((p) => p.species.id);
    const picks = state.picks.filter((p) => !out.includes(p.species.id));
    if (cost.setup.over <= 0 || !out.length || !picks.some((p) => isFish(p.species))) continue;
    const livestock = design.livestock.filter((l) => !out.includes(l.speciesId));
    const fewer = { ...design, livestock };
    const issues = checkTank(fewer, kb, prefs);
    if (warnings(issues) > warnings(current.issues) || !allowed(fewer)) continue;
    current = { ...current, design: fewer, state: { ...state, picks }, issues };
    cost = budget(fewer, kb, { owned, prefs });
  }
  return { candidate: current, cost, dimmer: false };
}

/** Cheaper parts must not spoil the water. They seldom do, so one forecast at the end usually settles it. */
function trim(candidate: Candidate, c: Context, owned: readonly string[]): Priced {
  const priced = savings(candidate, c, owned, () => true);
  if (priced.candidate === candidate || staysClear(priced.candidate.design, c.kb)) return priced;
  return savings(candidate, c, owned, (design) => staysClear(design, c.kb));
}

/** Savings first. When they are not enough, the same animals under a basic light with plants that suit it. */
function afford(
  candidate: Candidate,
  option: number,
  c: Context,
  owned: readonly string[],
): Priced {
  const first = trim(candidate, c, owned);
  const { answers } = c;
  if (
    first.cost.setup.over <= 0 ||
    answers.light === "low" ||
    answers.plants === "none" ||
    answers.start === "existing"
  )
    return first;
  const dim = { ...c, answers: { ...answers, light: "low" as const } };
  const second = assemble(candidate.theme, candidate.state, option, dim, candidate.early);
  if (!second || !staysClear(second.design, c.kb)) return first;
  const priced = trim(second, dim, owned);
  return priced.cost.setup.mid < first.cost.setup.mid - 20 ? { ...priced, dimmer: true } : first;
}

/** Whether an option would show the same animals, or the same kind of centrepiece, as an earlier one. */
function repeats({ picks }: Selection, { earlier }: Context): boolean {
  // Another snail does not make another tank, and the wishes are in every plan.
  const kinds = [
    picks.filter((p) => p.species.kind !== "snail" && !p.asked),
    picks.filter((p) => p.species.kind !== "snail"),
  ];
  const own = kinds.find((list) => list.length > 0) ?? picks;
  return earlier.some((other) => {
    const alike = own.filter(({ species: s, role }) =>
      other.some(
        (o) =>
          o.species.id === s.id ||
          (s.minGroup === 1 && role === "star" && o.role === "star" && o.species.group === s.group),
      ),
    );
    return alike.length / own.length > 0.7;
  });
}

/** A pair or a single fish that somebody asked for. The plan is about that one, whatever theme it came from. */
const guestOf = ({ theme, state }: Candidate): Choice | undefined =>
  state.picks.find(
    (p) =>
      p.asked &&
      isFish(p.species) &&
      p.species.minGroup <= 3 &&
      (p.role === "wish" || (theme.id !== "layers" && theme.id !== "rift")),
  );

/** The part that each theme is named after. */
const LEADS: Record<ThemeId, RoleId> = {
  layers: "star",
  shoal: "school",
  character: "star",
  micro: "school",
  inverts: "shrimp",
  rift: "star",
  lively: "school",
  solo: "star",
};

/**
 * The animal somebody asked for that the plan is about: the one the theme is named after anyway, or else the one that
 * takes up most of the tank.
 */
function wishOf({ theme, state, design }: Candidate): Choice | undefined {
  const asked = state.picks.filter((p) => p.asked);
  const room = ({ species: s }: Choice): number =>
    litresEach(s, "bioload") * (design.livestock.find((l) => l.speciesId === s.id)?.count ?? 0);
  return (
    asked.find((p) => p.role === LEADS[theme.id]) ?? asked.toSorted((a, b) => room(b) - room(a))[0]
  );
}

/** What a plan is told as. One species, or a wish that does not belong to the theme, changes the story. */
function storyOf(candidate: Candidate): ThemeId {
  const { theme, state } = candidate;
  const alone = state.picks.length === 1;
  if (!state.picks.some((p) => isFish(p.species))) return "inverts";
  if (guestOf(candidate)) return alone ? "solo" : "character";
  const wish = wishOf(candidate);
  if (wish && wish.role !== LEADS[theme.id]) return "solo";
  if (theme.id === "micro" && state.picks.some((p) => isFish(p.species) && p.species.sizeCm > 5))
    return alone ? "solo" : "shoal";
  return alone && (theme.id === "layers" || theme.id === "character") ? "solo" : theme.id;
}

/** From here on people see a large shoal. */
const LARGE_SHOAL = 15;

/** The title and the animal in the lead. `told` holds the pairs that earlier titles name, so that no two read alike. */
function titleOf(candidate: Candidate, told: Set<string>): { title: string; lead: Species } {
  const { design, state } = candidate;
  const { picks } = state;
  const say = RECOMMEND_COPY.titles;
  const count = (p: Choice): number =>
    design.livestock.find((l) => l.speciesId === p.species.id)?.count ?? 0;
  const byRole = (role: RoleId): Choice | undefined => picks.find((p) => p.role === role);
  const plural = (p: Choice): string =>
    count(p) === 1 ? countName(p.species, 1).replace(/^1 /, "") : pluralName(p.species.name);
  const lead =
    guestOf(candidate) ??
    wishOf(candidate) ??
    byRole("star") ??
    byRole("school") ??
    byRole("shrimp") ??
    picks[0];
  const wish = guestOf(candidate) ?? wishOf(candidate);
  const school =
    (wish?.role === "school" ? wish : byRole("school")) ??
    byRole("second") ??
    picks.find((p) => p !== lead);
  const fresh = (company: readonly (Choice | undefined)[]): Choice | undefined => {
    const fish = company.filter((p) => p !== undefined && p !== lead && isFish(p.species));
    const all = [...fish, byRole("shrimp")];
    const pick =
      all.find((p) => p && p !== lead && !told.has(`${lead.species.id}|${p.species.id}`)) ??
      fish[0];
    told.add(`${lead.species.id}|${pick?.species.id}`);
    return pick;
  };
  const some = (p: Choice): string =>
    count(p) === 1 ? `${/^[aeiou]/i.test(plural(p)) ? "an" : "a"} ${plural(p)}` : plural(p);
  const capital = (p: Choice): string => sentence(some(p));
  const named = (title: string, { species }: Choice): { title: string; lead: Species } => ({
    title,
    lead: species,
  });
  switch (storyOf(candidate)) {
    case "layers": {
      const company = fresh([school, ...picks]);
      if (!company) return named(capital(lead), lead);
      const above = lead.species.levels.includes("top") && company.species.levels[0] !== "top";
      const title = above ? say.layers : say.layersPlain;
      return named(title(capital(lead), some(company)), lead);
    }
    case "shoal": {
      const main = school ?? lead;
      const title = count(main) >= LARGE_SHOAL ? say.shoal : say.shoalSmall;
      return named(title(plural(main)), main);
    }
    case "character": {
      const company = guestOf(candidate) && fresh(picks);
      return named(
        company ? say.guest(capital(lead), some(company)) : say.character(capital(lead)),
        lead,
      );
    }
    case "micro":
      return named(say.micro(plural(school ?? lead)), school ?? lead);
    case "inverts":
      return named(
        say.inverts(some(wish ?? byRole("shrimp") ?? lead)),
        wish ?? byRole("shrimp") ?? lead,
      );
    case "rift":
      return named(say.rift(plural(lead)), lead);
    case "lively":
      return named(say.lively(plural(school ?? lead)), school ?? lead);
    case "solo": {
      // With company beside a wish, the company tells this plan from the next one about the same animal.
      const company = wish && fresh(picks);
      return named(company ? say.guest(capital(lead), some(company)) : say.solo(some(lead)), lead);
    }
  }
}

function summaryOf(candidate: Candidate): string {
  const { design, state } = candidate;
  const { picks } = state;
  const say = RECOMMEND_COPY.summaries;
  const story = storyOf(candidate);
  if (story === "layers") {
    const levels = new Set(picks.filter((p) => isFish(p.species)).flatMap((p) => p.species.levels));
    return levels.has("top") && levels.has("bottom") ? say.layers : say.layersPart;
  }
  if (story === "character") {
    const star = guestOf(candidate) ?? picks.find((p) => p.role === "star") ?? picks[0];
    const count = design.livestock.find((l) => l.speciesId === star.species.id)?.count ?? 1;
    return count === 1 ? say.character : say.characterGroup;
  }
  if (story === "shoal" && !design.livestock.some((l) => l.count >= LARGE_SHOAL))
    return say.shoalSmall;
  if (story === "solo") return picks.length === 1 ? say.solo : say.soloCompany;
  return say[story];
}

function reasonsFor(
  { design, state: { picks }, issues }: Candidate,
  cost: BudgetResult,
  percent: number,
  c: Context,
): Line[] {
  const { answers, kb, prefs, water } = c;
  const say = RECOMMEND_COPY.reasons;
  const animals = picks.map((p) => p.species);
  const fish = animals.filter(isFish);
  const out: Line[] = [];
  const add = (id: string, text: string): void => void out.push({ id, text });
  if (design.substrateId === DIRT_ID) add("walstad", say.walstad);
  const wished = animals.filter((s) => answers.mustHave.includes(s.id));
  if (wished.length) add("mustHave", say.mustHave(listNames(wished.map((s) => nameIn(design, s)))));

  const within = (v: number, [low, high]: Range): boolean => v >= low && v <= high;
  const exact = animals.every((s) => within(water.ph, s.ph) && within(water.gh, s.gh));
  const tap = `${fmt("ph", water.ph, prefs)}, ${fmt("gh", water.gh, prefs)}`;
  if (!issues.some((i) => i.topic === "ph" || i.topic === "hardness"))
    add("water", (exact ? say.waterFits : say.waterClose)(tap, water.source === "measured"));

  // The first level on record is where the animal spends most of its time.
  const floors = new Map(fish.map((s) => [s.levels[0], s]));
  if (floors.size >= 2)
    add(
      "levels",
      say.levels(
        listNames(
          (["top", "mid", "bottom"] as const).flatMap((l) => {
            const s = floors.get(l);
            if (!s) return [];
            const name = nameIn(design, s);
            return [`${isSingle(design, s) ? `the ${name}` : name} ${say.level[l]}`];
          }),
        ),
      ),
    );
  if (answers.temperature === "unheated" && !design.equipment.heater)
    add("unheated", say.unheated(fmtTemp(UNHEATED_C, prefs)));
  if (fish.length && answers.activity <= 2 && fish.every((s) => s.activity <= 3))
    add("calm", say.calm);
  if (answers.activity >= 4 && fish.some((s) => s.activity >= 4)) add("lively", say.lively);
  if (answers.experience === "new" && animals.every((s) => s.difficulty === "easy"))
    add("easy", say.easy);
  if (cost.setup.over < 1 && answers.budgetUsd > 0)
    add("price", say.price(fmtMoney(Math.round(cost.setup.mid)), fmtMoney(answers.budgetUsd)));
  if (percent <= 75) add("margin", say.margin(Math.round(percent)));
  if (design.plants.length && design.equipment.co2 === "none" && answers.minutesPerWeek < 40)
    add(
      "effort",
      design.plants.some((p) => kb.plantsById.get(p.plantId)?.growth === "fast")
        ? say.noGas
        : say.lowEffort,
    );
  return out.slice(0, 5);
}

/** Why an animal cannot live in this water, with what it needs and what there is. */
function unsuitable(name: string, s: Species, c: Context): string {
  const say = RECOMMEND_COPY.cautions;
  const { prefs, water, temperature } = c;
  if (!isWarm(s, c))
    return say.wrongWarmth(
      name,
      fmtRange("temp", s.tempC, prefs),
      c.answers.temperature === "unheated" ? null : fmtRange("temp", [...temperature.range], prefs),
    );
  const key = outside(water.ph, s.ph) > RANGE_MARGIN.ph ? "ph" : "gh";
  return say.wrongWater(
    name,
    fmtRange(key, s[key], prefs),
    fmt(key, water[key], prefs),
    c.answers.tap.kind === "measured" && (c.answers.tap.measured ?? [key]).includes(key),
  );
}

/** The animals the user asked for that can live here together, starting from a different one each time. */
function wishesFor(
  option: number,
  asked: readonly Species[],
  c: Context,
): { kept: Species[]; cautions: Line[] } {
  const say = RECOMMEND_COPY.cautions;
  const kept: Species[] = [];
  const cautions: Line[] = [];
  const turn = asked.length ? option % asked.length : 0;
  for (const s of [...asked.slice(turn), ...asked.slice(0, turn)]) {
    const name = sentence(pluralName(s.name));
    const small = fitReason(c.base, s, c.prefs);
    // A larger tank would not help an animal that needs other water.
    if (c.answers.substrate === "walstad" && disturbsCap(s))
      cautions.push({ id: `cap:${s.id}`, text: say.cap(name) });
    else if (!isWarm(s, c) || !nearlySuits(s, c))
      cautions.push({ id: `unsuitable:${s.id}`, text: unsuitable(name, s, c) });
    else if (small) cautions.push({ id: `tooSmall:${s.id}`, text: say.tooSmall(small) });
    else {
      const names = (found: readonly Species[]): string =>
        listNames(found.map((o) => pluralName(o.name)));
      const rivals = kept.filter((o) => friction(s, o, c) === Infinity);
      const groups = takesCare(s, c) ? kept.filter((o) => takesCare(o, c)) : [];
      if (rivals.length)
        cautions.push({
          id: `clash:${s.id}`,
          text: say.clash(name, names(rivals)),
        });
      else if (groups.length)
        cautions.push({ id: `oneGroup:${s.id}`, text: say.oneGroup(name, names(groups)) });
      else kept.push(s);
    }
  }
  return { kept, cautions };
}

function contextFor(
  answers: SetupAnswers,
  kb: Kb,
  prefs: Preferences,
  tank: TankSpec,
  memory: Pick<Context, "used" | "earlier" | "lenient">,
): Context {
  const water = waterFor(answers);
  const temperature = temperatureFor(answers, kb);
  const goals: Goals = {
    experience: answers.experience,
    activity: answers.activity,
    minutesPerWeek: answers.minutesPerWeek,
    budgetUsd: answers.budgetUsd,
    monthlyUsd: answers.monthlyUsd,
    style: answers.style,
    interests: [...answers.looks],
    room: answers.room,
  };
  const sample = defaultDesign();
  const base: TankDesign = {
    ...sample,
    status: answers.start === "existing" ? "running" : "planning",
    tank,
    water: { ...water, tempC: temperature.aim },
    goals,
    livestock: [],
    plants: [],
    plantLevel: "none",
    scene: { ...sample.scene, items: [] },
  };
  return {
    answers,
    kb,
    prefs,
    tank,
    litres: grossLitres(tank),
    water,
    temperature,
    base,
    scores: new Map(),
    pairs: new Map(),
    ...memory,
  };
}

/** Tanks of one theme that pass the checks. None when the theme does not apply. */
function tanksOf(
  theme: Theme,
  option: number,
  wishes: readonly Species[],
  pool: readonly Species[],
  c: Context,
): Candidate[] {
  if (theme.appeal(c) === null || (theme.id === "rift" && c.answers.substrate === "walstad"))
    return [];
  return fillRoles(theme, wishes, pool, c)
    .filter((state) => !repeats(state, c))
    .flatMap((state) => assemble(theme, state, option, c) ?? []);
}

/**
 * The best tank whose forecast stays clear once animals live in it. The forecast is the slow part, so it runs from the
 * best tank down. One that fails gets a second chance with more animals at the start and fewer later.
 */
function clearest(list: readonly Candidate[], option: number, c: Context): Candidate | null {
  let second: Candidate | null = null;
  for (const best of [...list].sort((a, b) => b.score - a.score)) {
    if (second && second.score >= best.score) break;
    if (staysClear(best.design, c.kb)) return best;
    if (second) continue;
    const other = assemble(best.theme, best.state, option, c, true);
    if (other && staysClear(other.design, c.kb)) second = other;
  }
  return second;
}

/** The tanks found for the last answers, whatever of them is owned. */
let lately: { kb: Kb; key: string; found: Map<string, Candidate | null> } | null = null;

/**
 * `clearest` of every theme. What somebody owns changes the price and not the animals, so the ways to save, which plan
 * the same tank again with a stand or a tank that is there, take over what has been found.
 */
function bestOf(
  themes: readonly Theme[],
  option: number,
  wishes: readonly Species[],
  pool: readonly Species[],
  c: Context,
): Candidate | null {
  const { kb, prefs, tank, lenient, earlier } = c;
  const { owned: _paid, mustHave, ...answers } = c.answers;
  const key = JSON.stringify([answers, prefs]);
  if (lately?.key !== key || lately.kb !== kb) lately = { kb, key, found: new Map() };
  const { found } = lately;
  const own = JSON.stringify([
    tank,
    lenient,
    option,
    mustHave,
    themes.map((t) => t.id),
    wishes.map((s) => s.id),
    pool.map((s) => s.id),
    earlier.map((picks) => picks.map((p) => [p.species.id, p.role, p.asked])),
    [...c.used],
  ]);
  const known = found.get(own);
  if (known !== undefined) return known;
  const best = clearest(
    themes.flatMap((t) => tanksOf(t, option, wishes, pool, c)),
    option,
    c,
  );
  found.set(own, best);
  return best;
}

interface Found extends Priced {
  c: Context;
  cautions: Line[];
}

/** Taken off the value of a tank that is only for want of any other. No budget makes up for it. */
const LAST_RESORT = 100;

/** Sizes looked at per option before settling for the best so far, once one is within the budget. */
const SIZES_TRIED = 4;

/** A plan that costs this many times what the first does is no help next to it. */
const FAR_DEARER = 2;

/**
 * The best tank that is not like the earlier ones, in the first size that fits the budget and the wishes. With
 * `wishesFirst`, a plan over the budget that keeps a wish beats one inside it that has none.
 */
function search(
  option: number,
  first: Found | undefined,
  asked: readonly Species[],
  themes: readonly Theme[],
  sizes: Iterable<{ c: Context; pool: readonly Species[] }>,
  owned: readonly string[],
  wishesFirst: boolean,
): Found | null {
  let best: (Found & { value: number; within: boolean; cramped: boolean }) | null = null;
  let tooDear = Infinity;
  let tried = 0;
  for (const { c, pool } of sizes) {
    if (c.litres >= tooDear) continue;
    // The first option goes on until the money is enough, because a budget is no use without one plan inside it.
    if (tried >= SIZES_TRIED && best && (option > 0 || best.within)) break;
    tried += 1;
    const { kept, cautions } = wishesFor(option, asked, c);
    const candidate = bestOf(themes, option, kept, pool, c);
    if (!candidate) continue;
    const priced = afford(candidate, option, c, owned);
    const { over, limit, mid: cost } = priced.cost.setup;
    if (first && over > limit && cost > first.cost.setup.mid * FAR_DEARER) {
      tooDear = c.litres;
      continue;
    }
    // A smaller tank that keeps the light the user asked for beats a larger one that gives it up.
    const within = over < 1;
    const fits = within && !priced.dimmer;
    if (!fits) tooDear = c.litres;
    // Nobody should buy a tank that is already a little small for the animals they asked for.
    const cramped = kept.some((s) => !isLarge(s, c));
    const value =
      candidate.score -
      (fits ? 0 : 0.5 + (over / Math.max(limit, 1)) * (wishesFirst ? 2.5 : 4)) -
      cautions.length * 1.5 -
      (cramped ? LAST_RESORT : 0) -
      (wishesFirst && !candidate.state.picks.some((p) => p.asked) ? LAST_RESORT : 0);
    const better =
      best &&
      !wishesFirst &&
      cautions.length === best.cautions.length &&
      cramped === best.cramped &&
      within !== best.within
        ? within
        : value > (best?.value ?? -Infinity);
    if (better) best = { ...priced, c, cautions, value, within, cramped };
    if (fits && !cautions.length && !cramped) break;
  }
  return best;
}

const isSingle = (design: TankDesign, s: Species): boolean =>
  design.livestock.find((l) => l.speciesId === s.id)?.count === 1;
/** "bristlenose pleco" for one in the plan, "bristlenose plecos" for more. */
const nameIn = (design: TankDesign, s: Species): string =>
  isSingle(design, s) ? countName(s, 1).replace(/^1 /, "") : pluralName(s.name);

/** When the animals that need an older tank can go in, or null when there are none or the filter takes too long to say. */
export function oldTankLine(design: TankDesign, kb: Kb): Line | null {
  const say = RECOMMEND_COPY.cautions;
  const late = design.status === "planning" ? oldTankGroup(design, kb) : null;
  const ready = late && readyDay(design, kb);
  if (!late || ready === null) return null;
  const names = listNames(late.species.map((s) => nameIn(design, s)));
  const one = late.species.length === 1 && isSingle(design, late.species[0]);
  const day = ready + arrivalDay(late.stage);
  return { id: "oldTank", text: (late.first ? say.oldTankFirst : say.oldTank)(names, day, one) };
}

/** Why the planner chose a tank that is too small for a wish, when the space has room for a larger one. */
function whySmall(
  cautions: readonly Line[],
  { answers: { size, mustHave }, kb, base, prefs }: Context,
): Line[] {
  if (size.kind === "tank") return [];
  const small = mustHave.flatMap((id) =>
    cautions.some((l) => l.id === `tooSmall:${id}`) ? (kb.speciesById.get(id) ?? []) : [],
  );
  const { maxL = Infinity } = size;
  const larger = sizesSold(prefs).filter(([lengthCm, widthCm, heightCm]) => {
    const tank = { ...base.tank, lengthCm, widthCm, heightCm };
    return inSpace(tank, size) && small.some((s) => tankFit({ ...base, tank }, s).workable);
  });
  if (!larger.length) return [];
  const say = RECOMMEND_COPY.cautions;
  const light = larger.some(([l, w, h]) => (l * w * h) / 1000 <= maxL);
  return [{ id: "sizeLimit", text: light ? say.sizeBudget : say.sizeWeight }];
}

/** Why a plan has no shrimp although they were asked for. */
function withoutShrimp({ design, state }: Candidate, c: Context): Line[] {
  const { answers, kb } = c;
  const isShrimp = (s: Species | undefined): boolean => s?.kind === "shrimp";
  if (
    !answers.invertebrates.includes("shrimp") ||
    design.livestock.some((l) => isShrimp(kb.speciesById.get(l.speciesId)))
  )
    return [];
  const say = RECOMMEND_COPY.cautions;
  const suited = kb.species.filter((s) => isShrimp(s) && suggestible(s, c));
  const safe = suited.some((s) => state.picks.every((p) => friction(s, p.species, c) < Infinity));
  const text = !suited.length ? say.shrimpUnsuited : safe ? say.shrimpNoRoom : say.shrimpEaten;
  return [{ id: "noShrimp", text }];
}

function describe(
  { candidate, cost, dimmer, cautions, c }: Found,
  told: Set<string>,
): Recommendation {
  const { answers, kb, prefs } = c;
  const say = RECOMMEND_COPY.cautions;
  const { title, lead } = titleOf(candidate, told);
  const design: TankDesign = {
    ...candidate.design,
    id: newId(),
    name: title,
    updatedAt: new Date().toISOString(),
  };
  const { percent } = stocking(design, kb, prefs);
  const time = scheduleSummary(design, schedule(design, kb, { prefs }));
  const lines = [...cautions, ...whySmall(cautions, c), ...withoutShrimp(candidate, c)];
  // Only an animal that was asked for can be this demanding in the plan of a new keeper.
  const hard = candidate.state.picks.flatMap(({ species: s }) =>
    s.difficulty === "advanced" && answers.experience !== "seasoned" ? [pluralName(s.name)] : [],
  );
  if (hard.length) lines.push({ id: "difficult", text: say.difficult(sentence(listNames(hard))) });
  const sold = (at: Species["soldAt"]): string =>
    listNames(
      candidate.state.picks.flatMap(({ species: s }) =>
        s.soldAt === at ? [nameIn(design, s)] : [],
      ),
    );
  for (const at of ["order", "specialist"] as const)
    if (sold(at)) lines.push({ id: `soldAt:${at}`, text: say[at](sold(at)) });
  if (cost.setup.over >= 1)
    lines.push({
      id: "overBudget",
      text: say.overBudget(fmtMoney(Math.round(cost.setup.mid)), fmtMoney(answers.budgetUsd)),
    });
  if (dimmer) lines.push({ id: "dimmer", text: say.dimmer });
  const pots = design.plants.reduce((n, p) => n + p.count, 0);
  if (PLANT_RANK[design.plantLevel] < PLANT_RANK[answers.plants])
    lines.push({ id: "fewerPlants", text: say.fewerPlants(pots) });
  const late = oldTankLine(design, kb);
  if (late) lines.push(late);
  if (!time.fits)
    lines.push({
      id: "overTime",
      text: say.overTime(time.minutesPerWeek, time.goalMinutes),
    });
  lines.push(
    ...candidate.issues
      .filter((i) => i.severity === "warn" || isToWatch(i) || isOffWater(i))
      .map((i) => ({ id: i.id, text: i.title })),
  );
  return {
    id: candidate.theme.id,
    title,
    leadId: lead.id,
    summary: summaryOf(candidate),
    design,
    reasons: reasonsFor(candidate, cost, percent, c),
    cautions: lines,
    issues: candidate.issues,
    stockedPercent: percent,
    budget: cost,
    minutesPerWeek: time.minutesPerWeek,
    order: stockingOrder(design, kb),
  };
}

/**
 * Up to three complete tanks that differ in theme, animals, planting and stone, best first. Every one
 * passes checkTank without a "stop", and its forecast stays clear of ammonia and nitrite once animals
 * live in it. Fewer come back when the answers leave little room, and none when nothing suits.
 */
export function recommend(
  answers: SetupAnswers,
  kb: Kb,
  { prefs = METRIC }: RecommendOptions = {},
): Recommendation[] {
  if (answers.substrate === "walstad") {
    answers = {
      ...answers,
      plants: "heavy",
      light: answers.light === "high" ? "medium" : answers.light,
    };
  }
  const { mustHave } = answers;
  const plansWith = (wishes: string[]): Recommendation[] =>
    plansFor({ ...answers, mustHave: wishes }, kb, prefs);
  const all = plansWith(mustHave);
  if (all.length || !mustHave.length) return all;
  // Animals can suit the tank and still leave no complete plan together. As many as work go in, in the order in which
  // they were chosen, and the others are named.
  let kept: string[] = [];
  let plans: Recommendation[] = [];
  for (const id of mustHave) {
    const more = plansWith([...kept, id]);
    if (!more.length) continue;
    kept = [...kept, id];
    plans = more;
  }
  const say = RECOMMEND_COPY.cautions;
  return (kept.length ? plans : plansWith([])).map((r) => {
    const names = mustHave.flatMap((id) => {
      const s = kb.speciesById.get(id);
      const planned = r.design.livestock.some((l) => l.speciesId === id);
      return s && !kept.includes(id) && !planned ? [pluralName(s.name)] : [];
    });
    if (!names.length) return r;
    const text = (kept.length ? say.noPlanTogether : say.noPlan)(sentence(listNames(names)));
    return { ...r, cautions: [{ id: "noPlan", text }, ...r.cautions] };
  });
}

function plansFor(answers: SetupAnswers, kb: Kb, prefs: Preferences): Recommendation[] {
  const asked = answers.mustHave.flatMap((id) => kb.speciesById.get(id) ?? []);
  const unknown = answers.mustHave
    .filter((id) => !kb.speciesById.has(id))
    .map((id) => ({
      id: `unknown:${id}`,
      text: RECOMMEND_COPY.cautions.unknown(sentence(id.replaceAll("-", " "))),
    }));
  const owned = answers.start === "existing" ? OWNED : (answers.owned ?? []);
  const used = new Map<string, number>();
  const earlier: Choice[][] = [];
  const cache = new Map<TankSpec, { c: Context; pool: Species[] }>();
  const tanks = tanksFor(answers, asked, prefs);
  // Animals that suit the water come first. When they do not fill the list, those that only nearly suit it join in.
  let lenient = false;
  function* sizes(): Generator<{ c: Context; pool: Species[] }> {
    for (const tank of tanks) {
      let entry = cache.get(tank);
      if (!entry) {
        const c = contextFor(answers, kb, prefs, tank, { used, earlier, lenient });
        entry = { c, pool: kb.species.filter((s) => suggestible(s, c)) };
        cache.set(tank, entry);
      }
      yield entry;
    }
  }

  const hasWish = (f: Found): boolean => f.candidate.state.picks.some((p) => p.asked);
  // A first plan for a new keeper is one trip to a shop nearby, unless a wider choice leaves fewer of the answers open.
  const firstTrip = answers.experience === "new" && kb.species.some((s) => s.soldAt === "chain");
  function* nearby(): ReturnType<typeof sizes> {
    for (const { c, pool } of sizes()) yield { c, pool: pool.filter((s) => s.soldAt === "chain") };
  }
  const gaps = (f: Found): number =>
    Number(f.cost.setup.over >= 1) +
    Number(asked.length > 0 && !hasWish(f)) +
    withoutShrimp(f.candidate, f.c).length;

  const found: Found[] = [];
  while (found.length < 3) {
    const themes = THEMES.filter((t) => !found.some((f) => f.candidate.theme === t));
    // One plan keeps to the budget. When it has none of the wishes, the next one shows what they take.
    const missing = found.length > 0 && asked.length > 0 && !found.some(hasWish);
    const near =
      firstTrip && !found.length
        ? search(0, undefined, asked, themes, nearby(), owned, false)
        : null;
    const wider =
      near && !gaps(near)
        ? null
        : search(found.length, found[0], asked, themes, sizes(), owned, missing);
    const next = near && (!wider || gaps(near) <= gaps(wider)) ? near : wider;
    if (!next && lenient) break;
    if (!next) {
      lenient = true;
      cache.clear();
      continue;
    }
    found.push(next);
    const { picks } = next.candidate.state;
    earlier.push(picks);
    const seen = picks
      .filter((p) => !answers.mustHave.includes(p.species.id))
      .flatMap((p) => [p.species.id, p.species.group]);
    for (const key of [...seen, ...next.candidate.design.plants.map((p) => p.plantId)])
      used.set(key, (used.get(key) ?? 0) + 1);
  }
  // The wishes are what the list is about. A plan without any follows, whatever it costs.
  found.sort((a, b) => Number(hasWish(b)) - Number(hasWish(a)));
  const told = new Set<string>();
  return found.map((f) => describe({ ...f, cautions: [...unknown, ...f.cautions] }, told));
}
