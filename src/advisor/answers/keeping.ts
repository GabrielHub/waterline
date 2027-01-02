import { advisorCopy as say } from "../../copy/advisor";
import { terms } from "../../data/names";
import type { Species } from "../../data/schema";
import { budget } from "../../domain/budget";
import type { BudgetLine } from "../../domain/budget";
import { feedGrams, PINCH_G, startLengthCm } from "../../domain/calculators";
import type { LifeStage } from "../../domain/calculators";
import { constantsFrom, dailyFood, startMethod } from "../../domain/chemistry";
import { animalsPresent } from "../../domain/order";
import { animalsInside, toxinState } from "../../domain/readings";
import { gramsText, LIGHT_RATION } from "../../domain/schedule";
import { countName, listNames, lowerName, pluralName, sentence } from "../../domain/names";
import { adultMassG, tankFit } from "../../domain/stocking";
import { fmt, fmtLength, fmtMoneyRange, fmtRange, fmtVolume } from "../../domain/units";
import {
  citeArticles,
  citeSpecies,
  countIn,
  leadWith,
  opening,
  openRecord,
  point,
  reason,
  tidy,
} from "../context";
import type { Context, Draft } from "../context";
import { SHOPPING, STOP_FEEDING } from "../intent";
import { findPassages } from "../retrieve";
import { resolveAnimal, suitsWater } from "../trial";
import type { Resolved } from "../trial";
import type { Reason } from "../types";
import { answerAdd, speciesFacts } from "./animals";
import { answerGeneral } from "./library";
import { citePlants, resolvePlant } from "./plants";
import { quote, waterFirst } from "./shared";
import { answerShopping } from "./labels";
import { nameOf, priceOf } from "./suggest";

/* ---------------------------------------------------------------- cost */

const money = ({ low, high }: Pick<BudgetLine, "low" | "high">): string => fmtMoneyRange(low, high);

const FOOD = /\b(feed(ing)?|fed|foods?)\b/;
/** Items of the budget that people ask about one at a time, with the id of their line. */
const ITEMS: readonly (readonly [RegExp, string])[] = [
  [FOOD, "food"],
  [/\belectric(ity|al)?\b|\bpower\b|\benergy\b/, "electricity"],
  [/\bfilters?\b/, "filter"],
  [/\bheaters?\b/, "heater"],
  [/\b(lights?|lamps?|lighting)\b/, "light"],
  [/\bco2\b/, "co2"],
  [/\bair ?pumps?\b/, "air"],
  [/\b(stand|cabinet)\b/, "stand"],
  [/\btest (kits?|strips?)\b/, "test-kit"],
];

export function answerCost(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.cost;
  if (q.animals.length) return FOOD.test(q.text) ? costOfFood(c) : priceOfAnimals(c);
  const [named] = q.plants;
  if (named) {
    const { plant } = resolvePlant(c, named);
    const count = named.count ?? 1;
    const range = fmtRange("money", [plant.priceUsd[0] * count, plant.priceUsd[1] * count], prefs);
    return {
      verdict: "info",
      headline: s.each(lowerName(plant.name), range, count > 1),
      sources: citePlants(plant),
      followUps: [say.ask.plant(lowerName(plant.name)), say.ask.cost],
    };
  }

  const result = budget(design, kb, { ...design.costs, prefs });
  if (SHOPPING.test(q.text)) return answerShopping(c);
  const cheaper = /\b(cheap(er)?|save|saving|less|reduce|cut|over budget|afford)\b/.test(q.text);
  const running =
    /\b(run(ning)?|month(ly)?|electric(ity)?|power|upkeep|maintain|year(ly)?|bills?|energy)\b/.test(
      q.text,
    );
  const lines = (running ? result.monthly : result.oneOff)
    .filter((l) => !l.owned && l.high > 0)
    .sort((a, b) => b.low + b.high - a.low - a.high)
    .slice(0, 5);
  const yearly = /\b(year(ly)?|annual(ly)?)\b/.test(q.text);
  const period = yearly ? "year" : "month";
  const spread = ({ low, high }: Pick<BudgetLine, "low" | "high">): string =>
    money(yearly ? { low: low * 12, high: high * 12 } : { low, high });
  const id = ITEMS.find(([pattern]) => pattern.test(q.text))?.[1];
  const item = [...result.monthly, ...result.oneOff].find((l) => l.id === id);
  // Without animals, food is not in the plan.
  if (id && !item) return answerGeneral(c);
  if (item) {
    const isMonthly = item.group === "running";
    return {
      verdict: "info",
      headline: s.item(
        item.label,
        isMonthly ? spread(item) : money(item),
        isMonthly ? period : undefined,
      ),
      reasons: [
        item.detail ? reason(item.detail) : null,
        id === "food" ? reason(s.foodKeeps) : null,
      ],
      actions: [{ type: "open-page", page: "plan", label: say.actions.openPlan }],
      sources: citeArticles(kb, "what-a-tank-really-costs"),
      followUps: [say.ask.running, say.ask.cost, say.ask.whatNext],
    };
  }
  const total = running ? result.running : result.setup;
  const over = total.over >= 1;
  // Everything in a tank that has long been running is owned already.
  const bought = !running && total.high === 0;
  const swaps = result.swaps.filter((x) => (running ? x.savesMonthly : x.saves) >= 1);
  return {
    verdict: over ? "maybe" : "info",
    headline: running
      ? s.running(spread(total), period)
      : bought
        ? s.nothingToBuy
        : s.setup(money(total)),
    reasons: [
      // The largest costs have a list of their own below, so the sentence that names them stays out.
      total.limit > 0 && !bought ? reason(point(total.text).text, over ? "warn" : undefined) : null,
      running
        ? reason(s.power(Math.round(result.kwhPerMonth)))
        : reason(s.alsoMonthly(money(result.running))),
    ],
    sections: [
      {
        title: s.largest,
        points: lines.map((l) => reason(s.line(l.label, running ? spread(l) : money(l)))),
      },
      {
        title: s.saving,
        points: cheaper || over ? swaps.slice(0, 3).map((x) => reason(`${x.title}. ${x.why}`)) : [],
      },
    ],
    actions: [{ type: "open-page", page: "plan", label: say.actions.openPlan }],
    sources: citeArticles(kb, "what-a-tank-really-costs"),
    followUps: [running ? say.ask.cost : say.ask.running, say.ask.whatNext, say.ask.whatPlants],
  };
}

/** "How much does it cost to feed a betta?" */
function costOfFood(c: Context): Draft {
  const rows = c.q.animals.map((named) => {
    const { species, count } = resolveAnimal(c, named);
    return {
      speciesId: species.id,
      count: named.count ?? (countIn(c, species.id) || count),
      species,
    };
  });
  const s = say.cost;
  const line = budget({ ...c.design, livestock: rows }, c.kb).monthly.find((l) => l.id === "food");
  const [{ species }] = rows;
  return {
    verdict: "info",
    headline: s.food(
      listNames(rows.map((r) => countName(r.species, r.count))),
      money(line ?? { low: 0, high: 0 }),
      "month",
    ),
    reasons: [line?.detail ? reason(line.detail) : null, reason(s.foodKeeps)],
    actions: [openRecord("species", species)],
    sources: [
      ...citeSpecies(...rows.map((r) => r.species)),
      ...citeArticles(c.kb, "feeding-amounts-and-schedules"),
    ],
    followUps: [
      say.ask.feed(pluralName(species.name)),
      say.ask.priceOf(pluralName(species.name)),
      say.ask.running,
    ],
    about: { animals: rows.map((r) => ({ id: r.speciesId, count: r.count })) },
  };
}

function priceOfAnimals(c: Context): Draft {
  const s = say.cost;
  const rows = c.q.animals.map((named) => resolveAnimal(c, named));
  const lines = rows.map(({ named, species, count }) => {
    const n = named.count ?? count;
    return s.each(countName(species, n), priceOf(species, n), n > 1);
  });
  const [first] = rows;
  return {
    verdict: "info",
    headline: lines[0],
    reasons: [
      ...lines.slice(1).map((text) => reason(text)),
      first.species.minGroup > 1
        ? reason(say.animals.company(pluralName(first.species.name), first.species.minGroup))
        : null,
      reason(s.shopsVary),
    ],
    actions: [openRecord("species", first.species)],
    sources: citeSpecies(...rows.map((r) => r.species)),
    followUps: [
      say.ask.add(countName(first.species, first.count)),
      say.ask.howMany(pluralName(first.species.name)),
      say.ask.cost,
    ],
    choices: choicesOf(first, (x) => say.ask.priceOf(pluralName(x.name))),
    about: { animals: rows.map((r) => ({ id: r.species.id, count: r.named.count })) },
  };
}

const choicesOf = (
  r: Pick<Resolved, "others">,
  question: (s: Species) => string,
): Draft["choices"] => r.others.map((x) => ({ label: pluralName(x.name), question: question(x) }));

/* ------------------------------------------------------------- feeding */

/** "about 0.4 g, or three small pinches". */
const portion = (grams: number): string =>
  say.feeding.portion(gramsText(grams), Math.round(grams / PINCH_G));

/** Fry to give an amount for when the question has no number, because the adults in the tank say nothing about it. */
const A_FEW_FRY = 10;

const stageOf = (text: string): LifeStage => {
  if (/\b(fry|bab(y|ies)|hatchlings?)\b/.test(text)) return "fry";
  return /\b(young|juveniles?|growing)\b/.test(text) ? "growing" : "adult";
};

/** Food for a day, for the animals that are in the water by now. The plan gives the same amount. */
function foodToday({ design, kb }: Context): number {
  if (design.status !== "cycling" || animalsInside(design) !== "yes")
    return dailyFood(design, kb).foodGPerDay;
  const present = { ...design, livestock: animalsPresent(design, kb) };
  const light = startMethod(design, kb) === "fish-in" ? LIGHT_RATION : 1;
  return dailyFood(present, kb).foodGPerDay * light;
}

/** "Should I feed my fish today" after a bad test. Food would add to the ammonia, so the last test decides. */
function feedingAfterTest(c: Context, percent: number): Draft {
  const s = say.water;
  const plan = waterFirst(c);
  const half = Math.min(
    foodToday(c),
    dailyFood({ ...c.design, livestock: animalsPresent(c.design, c.kb) }, c.kb).foodGPerDay *
      LIGHT_RATION,
  );
  const stop = percent === 50;
  const asksToStop = stop && STOP_FEEDING.test(c.q.text);
  return {
    verdict: asksToStop ? "yes" : stop ? "no" : "maybe",
    headline: asksToStop ? s.stopFeeding : stop ? s.feedNothing : s.feedLessNow,
    reasons: [
      reason(say.status.toxic, "warn"),
      stop ? null : reason(say.feeding.all(portion(half))),
      plan ? reason(plan.first) : null,
      reason(s.retestDaily),
    ],
    actions: [{ type: "open-page", page: "plan", label: say.actions.openPlan }],
    sources: citeArticles(c.kb, "feeding-amounts-and-schedules", "fish-in-cycling"),
    followUps: [say.ask.tasks, say.ask.status, say.ask.waterChange],
  };
}

export function answerFeeding(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.feeding;
  const [named] = q.animals;
  const article = citeArticles(kb, "feeding-amounts-and-schedules");
  const { response } = toxinState(design);
  const ownAnimals = named ? countIn(c, resolveAnimal(c, named).species.id) > 0 : c.kept.length > 0;
  if (response && ownAnimals && !/^what\b/.test(q.text))
    return feedingAfterTest(c, response.percent);
  if (!named) {
    const overfed = /\b(over ?f(eed|ed)\w*|too much food|spilled|dumped)\b/.test(q.text);
    const foodGPerDay = foodToday(c);
    if (!c.kept.length || overfed)
      return {
        verdict: "info",
        headline: overfed ? s.overfed : s.little,
        reasons: quote(c, ["feeding-amounts-and-schedules"], 5),
        sources: article,
        followUps: [say.ask.waterChange, say.ask.whatNext, say.ask.tasks],
      };
    const byDiet = (diets: readonly Species["diet"][]): string =>
      listNames(
        c.kept.filter((k) => diets.includes(k.species.diet)).map((k) => pluralName(k.species.name)),
      );
    const bottom = c.kept.filter((k) => k.species.levels.every((l) => l === "bottom"));
    const grazers = byDiet(["herbivore"]);
    const amount = s.all(portion(foodGPerDay));
    const clear = c.test?.ammonia === 0 && c.test.nitrite === 0;
    if (/^what (should|do|can) i feed my (fish|animals)\b/.test(q.text))
      return {
        verdict: "info",
        headline: s.whatForAll(
          c.kept
            .slice(0, 2)
            .map((k) => `${lowerFirst(k.species.foods[0])} for ${pluralName(k.species.name)}`)
            .join(", "),
        ),
        reasons: [
          ...c.kept.map(({ species: x }) =>
            reason(
              s.foods(pluralName(x.name), listNames(x.foods.map(lowerFirst).slice(0, MAIN_FOODS))),
            ),
          ),
          reason(amount),
        ],
        actions: c.kept.slice(0, 2).map((k) => openRecord("species", k.species)),
        sources: [...citeSpecies(...c.kept.map((k) => k.species)), ...article],
        followUps: [say.ask.feedAll, say.ask.waterChange, say.ask.tasks],
      };
    if (clear && STOP_FEEDING.test(q.text))
      return {
        verdict: "no",
        headline: say.water.keepFeeding,
        reasons: [reason(amount), reason(s.twoMinutes), reason(s.fast)],
        sources: article,
        followUps: [say.ask.feedAll, say.ask.waterChange, say.ask.tasks],
      };
    const often = /\b(every|once in) (two|2|three|3|few|other|second|third)( days?)?\b/.test(q.text)
      ? s.everyOther
      : /\bhow (often|many times)\b|\b(once|twice) a day\b/.test(q.text)
        ? s.often
        : null;
    return {
      verdict: "info",
      headline:
        often ??
        (/^can i feed\b.*\btoday\b/.test(q.text) ? s.yesToday(portion(foodGPerDay)) : amount),
      reasons: [
        often ? reason(amount) : null,
        reason(s.twoMinutes),
        bottom.length
          ? reason(s.bottom(listNames(bottom.map((k) => pluralName(k.species.name)))))
          : null,
        grazers ? reason(s.grazers(grazers)) : null,
        reason(s.variety),
        reason(s.fast),
      ],
      sources: article,
      followUps: [say.ask.lowerNitrate, say.ask.tasks, say.ask.holiday],
    };
  }

  const { species, others } = resolveAnimal(c, named);
  if (q.animals.length > 1 && /\bhow (much|often|many)\b/.test(q.text)) {
    const rows = q.animals.map((a) => {
      const { species: one, count } = resolveAnimal(c, a);
      const number = a.count ?? (countIn(c, one.id) || count);
      const { foodPerMass } = constantsFrom(kb);
      const g = feedGrams({ count: number, massG: adultMassG(one), stage: "adult", foodPerMass });
      return { species: one, number, g };
    });
    const bottom = rows.filter((r) => r.species.levels.every((l) => l === "bottom"));
    return {
      verdict: "info",
      headline: /\bhow often\b/.test(q.text)
        ? s.often
        : s.all(portion(rows.reduce((sum, r) => sum + r.g, 0))),
      reasons: [
        ...rows.map((r) =>
          reason(
            r.species.kind === "fish"
              ? s.amount(countName(r.species, r.number), r.number, portion(r.g))
              : `${sentence(pluralName(r.species.name))}: ${lowerFirst(s.grazerAmount)}`,
          ),
        ),
        bottom.length
          ? reason(s.bottom(listNames(bottom.map((r) => pluralName(r.species.name)))))
          : null,
        reason(s.twoMinutes),
      ],
      sources: [...citeSpecies(...rows.map((r) => r.species)), ...article],
      followUps: [say.ask.feedAll, say.ask.waterChange, say.ask.tasks],
      about: { animals: rows.map((r) => ({ id: r.species.id, count: r.number })) },
    };
  }
  // A young fish eats for the size it has today, which is far below its adult weight.
  const stage = stageOf(q.text);
  const count =
    named.count ??
    (stage === "fry" ? A_FEW_FRY : countIn(c, species.id) || Math.max(1, species.minGroup));
  const lengthCm = startLengthCm(species.sizeCm, stage);
  const grams = feedGrams({
    count,
    massG: adultMassG({ ...species, sizeCm: lengthCm }),
    stage,
    foodPerMass: constantsFrom(kb).foodPerMass,
  });
  const who = {
    adult: () => countName(species, count),
    growing: () => s.whose.growing(count, nameOf(species, count)),
    fry: () => s.whose.fry(count, lowerName(species.name)),
  }[stage]();
  const amphibian = species.kind === "amphibian";
  const grazer = species.kind !== "fish" && !amphibian;
  const foods = species.foods.map(lowerFirst);
  const what = s.foods(pluralName(species.name), listNames(foods.slice(0, MAIN_FOODS)));
  const more = foods.slice(MAIN_FOODS);
  // Pinches of dry food are for fish. An axolotl or a frog takes whole worms and pellets.
  const howMuch = grazer
    ? s.grazerAmount
    : amphibian
      ? s.amphibianAmount
      : s.amount(who, count, portion(grams));
  // "How often do I feed discus" wants the number of meals before the amount.
  const often =
    stage === "adult" &&
    !grazer &&
    !amphibian &&
    /\bhow (often|many (times|meals))\b|\b(once|twice|every|each) (a )?day\b/.test(q.text)
      ? s.oftenFor[mealsOf(species)](pluralName(species.name))
      : null;
  const amountFirst = stage === "fry" || /\bhow (much|often|many)\b/.test(q.text);
  const isDry = !grazer && !amphibian;
  return {
    verdict: "info",
    headline: often ?? (amountFirst ? howMuch : what),
    reasons: [
      often ? reason(howMuch) : null,
      stage === "adult" || !isDry ? null : reason(s.young[stage](fmtLength(lengthCm, prefs))),
      stage === "fry" && isDry ? reason(s.fryFood) : reason(amountFirst ? what : howMuch),
      more.length && stage !== "fry" ? reason(s.moreFoods(listNames(more, 5))) : null,
      reason(s.diet[species.diet]),
      species.levels.every((l) => l === "bottom") && isDry ? reason(s.sinking) : null,
      species.flags.includes("nocturnal") ? reason(s.atNight) : null,
      isDry ? reason(s.twoMinutes) : null,
      reason(tidy(opening(species.care, 240))),
    ],
    actions: [openRecord("species", species)],
    sources: [...citeSpecies(species), ...article],
    followUps: [
      say.ask.care(pluralName(species.name)),
      say.ask.mates(pluralName(species.name)),
      say.ask.feedAll,
    ],
    choices: choicesOf({ others }, (x) => say.ask.feed(pluralName(x.name))),
    about: { animals: [{ id: species.id, count: named.count }] },
  };
}

/** From here on, a meat eater takes a whole meal and digests it for days. */
const BIG_PREDATOR_CM = 25;

/** The meals an adult fish needs, as the feeding guide and the records group them. */
function mealsOf({ group, diet, sizeCm, care }: Species): keyof typeof say.feeding.oftenFor {
  if (/\bseveral small meals a day\b/i.test(care)) return "several";
  if (group === "betta") return "betta";
  if (group === "goldfish-koi") return "goldfish";
  return diet === "carnivore" && sizeCm >= BIG_PREDATOR_CM ? "predator" : "usual";
}

/** As many foods as a sentence can name before it runs long. */
const MAIN_FOODS = 3;

const lowerFirst = (text: string): string =>
  /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;

/* ---------------------------------------------------------------- care */

type Aspect =
  | "sexing"
  | "breeding"
  | "size"
  | "tank"
  | "lifespan"
  | "water"
  | "group"
  | "temper"
  | "activity"
  | "origin"
  | "difficulty"
  | "habits"
  | "habitat"
  | "all";

const ASPECTS: readonly (readonly [RegExp, Aspect])[] = [
  [/\bwhat should the tank of\b.*\bhave in it\b/, "habitat"],
  [/\b(males?|females?|sex(es|ing)?|gender|apart)\b/, "sexing"],
  [/\b((over)?breed(ing)?|spawn\w*|bab(y|ies)|fry|pregnant|eggs?)\b/, "breeding"],
  [/\b(old|lifespan|live for|live\b.*\b(long|years)|long\b.*\blive|age)\b/, "lifespan"],
  [
    /\b(size (tank|aquarium)|tank size|big a tank|(smallest|minimum|small|tiny|little|big|bigger|large|larger) tank|(much|enough) (room|space)|(big|large) enough|too small|bowl|vase|jar)\b/,
    "tank",
  ],
  [/\b(how (big|large|long|tall)|size|grow|big do)\b/, "size"],
  [
    /\b(groups?|schools?|shoals?|alone|lonely|single|company|friends?|own kind|(?<!big |large )enough(?! (room|space)))\b/,
    "group",
  ],
  [/\b(temperature|temp|ph|gh|kh|hardness|water|parameters?|heater)\b/, "water"],
  [
    /\b(aggressive|peaceful|aggression|territorial|friendly|nip(py|per)?|bully|temperament|fight(s|ing)?|get along)\b/,
    "temper",
  ],
  [/\b(active|activity|lively|energetic|calm|busy)\b/, "activity"],
  [/\b(where|come from|native|origin|scientific|wild|latin)\b/, "origin"],
  [/\b(difficult|easy|hard|hardy|beginners?)\b/, "difficulty"],
  [/\b(nocturnal|noisy|jump(ers?)?|hide|level|bottom|surface|fast)\b/, "habits"],
];

/** True when a question about an animal says what it wants to know. */
export const namesAspect = (text: string): boolean =>
  ASPECTS.some(([pattern]) => pattern.test(text));

const CAN_LIVE_IN_BOWL =
  /^(can|could|do|is it (ok|okay|fine|safe)|should|will)\b.*\b(bowl|vase|jar)\b/;

/** The aspects that one sentence answers, so that a question about several gets them all. */
function lineOf({ prefs }: Context, species: Species, aspect: Aspect): string {
  const s = say.care;
  const names = pluralName(species.name);
  switch (aspect) {
    case "tank":
      return s.minTank(
        names,
        fmtVolume(species.minTankL, prefs),
        fmtLength(species.minTankLengthCm, prefs),
      );
    case "size":
      return s.size(names, fmtLength(species.sizeCm, prefs));
    case "lifespan":
      return s.lifespan(names, yearsOf(species));
    case "water":
      return s.water(
        names,
        say.animals.waterValues(
          fmtRange("temp", species.tempC, prefs),
          fmtRange("ph", species.ph, prefs),
          fmtRange("gh", species.gh, prefs),
        ),
      );
    case "group":
      return species.minGroup > 1
        ? say.animals.company(names, species.minGroup)
        : say.animals.fineAlone(names);
    case "temper":
      return s.temper[species.temperament](names);
    case "activity":
      return s.activity[species.activity - 1](names);
    default:
      return "";
  }
}

const yearsOf = ({ lifespanYears: [from, to] }: Species): string =>
  say.facts.years(`${from} to ${to}`);

const FAMILIAR = ["neon-tetra", "guppy", "betta", "common-goldfish"];

/** "How long do fish live?" is about the animals in this tank, or a few familiar ones. */
function lifespans(c: Context): Draft {
  const own = c.kept.map(({ species }) => species);
  const rows = (own.length ? own : FAMILIAR.flatMap((id) => c.kb.speciesById.get(id) ?? [])).sort(
    (a, b) => b.lifespanYears[1] - a.lifespanYears[1],
  );
  const [longest, ...others] = rows;
  return {
    verdict: "info",
    headline: own.length
      ? say.care.longest(pluralName(longest.name), yearsOf(longest))
      : say.care.lifespans,
    reasons: [
      ...(own.length ? others : rows).map((x) =>
        reason(say.care.lifespan(pluralName(x.name), yearsOf(x))),
      ),
      reason(say.care.livesLonger),
    ],
    actions: [openRecord("species", longest)],
    sources: citeSpecies(...rows),
    followUps: [say.ask.status, say.ask.tasks, say.ask.whatNext],
  };
}

/** "Which of my fish is the most active?" */
function liveliest(c: Context): Draft {
  const calm = /\b(least|calmest)\b/.test(c.q.text);
  const rows = c.kept
    .map(({ species }) => species)
    .sort((a, b) => (calm ? a.activity - b.activity : b.activity - a.activity));
  if (!rows.length) return answerGeneral(c);
  const top = rows.filter((x) => x.activity === rows[0].activity);
  const names = listNames(top.map((x) => pluralName(x.name)));
  return {
    verdict: "info",
    headline: calm ? say.care.calmest(names) : say.care.liveliest(names),
    reasons: rows.map((x) => reason(lineOf(c, x, "activity"))),
    actions: top.slice(0, 1).map((x) => openRecord("species", x)),
    sources: citeSpecies(...rows),
    followUps: [say.ask.whatNext, say.ask.status, say.ask.tasks],
  };
}

export function answerCare(c: Context): Draft {
  const { q, prefs, kb } = c;
  if (!q.animals.length)
    return /\b(live|lives|living|life|lifespan)\b/.test(q.text) ? lifespans(c) : liveliest(c);
  const s = say.care;
  const resolved = resolveAnimal(c, q.animals[0]);
  const { species } = resolved;
  const names = pluralName(species.name);
  const [aspect = "all", ...more] = ASPECTS.flatMap(([pattern, name]) =>
    pattern.test(q.text) ? [name] : [],
  );
  const line = (which: Aspect): string => lineOf(c, species, which);
  const alsoAsked = more.map(line).map((text) => (text ? reason(text) : null));
  const base = {
    actions: [openRecord("species", species)],
    facts: speciesFacts(c, species),
    choices: choicesOf(resolved, (x) => say.ask.care(pluralName(x.name))),
    followUps: [say.ask.howMany(names), say.ask.feed(names), say.ask.mates(names)],
    about: { animals: [{ id: species.id, count: q.animals[0].count }] },
  };
  const cite = (...articles: string[]) => [
    ...citeSpecies(species),
    ...citeArticles(kb, ...articles),
  ];
  const { water } = c.design;

  switch (aspect) {
    case "sexing": {
      // "How many females for one male?" is about the group.
      const told = [opening(species.sexing, 240), species.groupNote];
      const [first, second] = /\bhow many\b/.test(q.text) ? told.reverse() : told;
      const { headline, rest } = leadWith(first);
      return {
        ...base,
        verdict: "info",
        headline,
        reasons: [rest, reason(s.breedingLevel[species.breeding]), reason(second)],
        sources: cite("breeding-basics"),
        followUps: [say.ask.breed(names), ...base.followUps],
      };
    }
    case "breeding":
      return {
        ...base,
        verdict: "info",
        headline: s.breeding[species.breeding](names),
        reasons: [
          species.breedingMethod ? reason(s.breedingMethod[species.breedingMethod]) : null,
          species.breedingNote ? point(species.breedingNote) : null,
          reason(opening(species.sexing, 240)),
          species.breedingNote ? null : reason(opening(species.care, 240)),
          ...quote(c, ["breeding-basics"], 4, `${species.group} ${q.text}`),
          reason(s.homes),
        ],
        sources: cite("breeding-basics"),
        followUps: [say.ask.feed(names), ...base.followUps],
      };
    case "tank":
    case "size": {
      const fit = tankFit(c.design, species);
      const fits = fit.workable;
      // Small fish in a tank that is small for them: what Stock calls possible with care.
      const tight = fit.shortfall === "warn";
      const inBowl = CAN_LIVE_IN_BOWL.test(q.text);
      const isEnough = /\b(big|large) enough\b|\btoo small\b/.test(q.text);
      return {
        ...base,
        verdict: inBowl ? "no" : isEnough ? (tight ? "maybe" : fits ? "yes" : "no") : "info",
        headline: inBowl
          ? s.notInBowl(line("tank"))
          : isEnough
            ? tight
              ? s.bigEnoughWithCare(names)
              : s.bigEnough(fits, names)
            : line(aspect),
        reasons: [
          ...alsoAsked,
          isEnough ? reason(line("tank")) : null,
          more.length || (isEnough && aspect !== "tank")
            ? null
            : reason(line(aspect === "tank" ? "size" : "tank")),
          isEnough && fit.ratio >= 1
            ? null
            : fits
              ? reason(fit.ratio >= 1 ? s.tankFits : s.tankNearly)
              : tight
                ? reason(s.oneSmallGroup, "warn")
                : reason(s.tankTooSmall, "stop"),
          reason(species.groupNote),
        ],
        sources: cite("choosing-tank-size"),
      };
    }
    case "lifespan":
      return {
        ...base,
        verdict: "info",
        headline: line(aspect),
        reasons: [...alsoAsked, reason(s.livesLonger), reason(opening(species.care, 240))],
        sources: cite(),
      };
    case "water": {
      const suits = suitsWater(c, species);
      const onlyWarmth =
        /\b(temperature|temp|warm|cold|hot|degrees?)\b/.test(q.text) &&
        !/\b(ph|gh|kh|hardness|water)\b/.test(q.text);
      return {
        ...base,
        verdict: suits ? "yes" : "no",
        headline: onlyWarmth
          ? s.water(names, fmtRange("temp", species.tempC, prefs))
          : line(aspect),
        reasons: [
          ...alsoAsked,
          onlyWarmth ? reason(line(aspect)) : null,
          reason(
            (suits ? s.waterSuits : s.waterDoesNot)(
              say.animals.waterValues(
                fmt("temp", water.tempC, prefs),
                fmt("ph", water.ph, prefs),
                fmt("gh", water.gh, prefs),
              ),
            ),
            suits ? undefined : "warn",
          ),
          reason(opening(species.care, 240)),
        ],
        sources: cite("reading-test-results"),
      };
    }
    case "group":
      return {
        ...base,
        verdict: !/^(do|does|should|must)\b/.test(q.text)
          ? "info"
          : species.minGroup > 1
            ? "yes"
            : "no",
        headline: line(aspect),
        reasons: [
          ...alsoAsked,
          countIn(c, species.id)
            ? reason(s.kept(countName(species, countIn(c, species.id))))
            : null,
          reason(species.groupNote),
          reason(opening(species.compatibility, 280)),
        ],
        sources: cite("schooling-and-group-size"),
      };
    case "activity":
      return {
        ...base,
        verdict: "info",
        headline: line(aspect),
        reasons: [
          ...alsoAsked,
          reason(opening(species.care, 240)),
          reason(species.groupNote),
          reason(line("temper")),
        ],
        sources: cite(),
      };
    case "temper":
      return {
        ...base,
        verdict: "info",
        headline: line(aspect),
        reasons: [
          ...alsoAsked,
          reason(opening(species.compatibility, 320)),
          reason(species.groupNote),
          species.flags.includes("fin-nipper") ? reason(s.nips, "note") : null,
          species.flags.includes("territorial") ? reason(s.territorial, "note") : null,
        ],
        sources: cite("mixing-temperaments"),
      };
    case "origin":
      return {
        ...base,
        verdict: "info",
        headline: s.origin(names, species.origin),
        reasons: [reason(s.scientific(species.scientific)), reason(opening(species.care, 240))],
        sources: cite(),
      };
    case "habitat": {
      return {
        ...base,
        verdict: "info",
        headline: s.habitat(names, listNames(likesOf(species))),
        reasons: [
          ...furnishings(species).map((text) => reason(text)),
          reason(line("water")),
          reason(line("tank")),
        ],
        sources: cite(),
      };
    }
    default:
      return overview(c, resolved, base, cite());
  }
}

const FURNISHING =
  /\b(plants?|planted|moss|floating|caves?|cover|wood|driftwood|sand|gravel|hid(e|es|ing)|leaves|leaf litter|rocks?|rockwork|shade|roots?|flow|current|open (water|space|swimming)|swimming space)\b/gi;

/** The sentences of a record that say what the animal wants around it, the fullest first. */
const furnishings = ({ care }: Species): string[] =>
  tidy(care)
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((text) => ({ text, hits: text.match(FURNISHING)?.length ?? 0 }))
    .filter(({ hits }) => hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 2)
    .map(({ text }) => text);

const LIKES: readonly (readonly [Species["flags"][number], keyof typeof say.care.likes])[] = [
  ["needs-cover", "cover"],
  ["fine-sand", "sand"],
  ["digger", "digging"],
  ["blackwater", "shade"],
  ["wood-eater", "wood"],
  ["high-oxygen", "air"],
  ["jumper", "lid"],
];

/** What an animal wants in its tank, as its record marks it. */
const likesOf = ({ flags, flow }: Species): string[] => {
  const { likes } = say.care;
  return [
    ...LIKES.flatMap(([flag, like]) => (flags.includes(flag) ? [likes[like]] : [])),
    likes[flow],
  ];
};

/** Everything worth knowing, and whether they would do well in this tank. */
const PLAIN = new Set(
  "a about all am an and any anything are as at be best can care could do does else ever everything for from get give good have having here how i in info information is it its just keep keeping kept know learn like look looking looks me more much my need needs now of ok on or our please really right should so some something sort suit take tell than that the their them there they thing things think this to too up us very want was we well what whats when where which who whole why will with would you your tank tanks aquarium fish fishes animal animals pet pets nice great hard easy difficult hardy beginner beginners".split(
    " ",
  ),
);

/** The words that say what a question about an animal wants to know, without its name and the small words. */
const asksAbout = ({ q }: Context, species: Species): string[] => {
  const names = new Set(
    [species.name, ...species.aliases, species.group, ...q.animals.map((a) => a.text)].flatMap(
      terms,
    ),
  );
  return q.tokens.filter(
    (t) => /^[a-z]{3,}$/.test(t) && !PLAIN.has(t) && !terms(t).some((w) => names.has(w)),
  );
};

/** The sentence of a record that has most of these words in it. */
function sentenceAbout(
  { care, compatibility, groupNote, sexing }: Species,
  wanted: readonly string[],
): ReturnType<typeof leadWith> | null {
  const keys = wanted.flatMap(terms);
  const [best] = [care, compatibility, groupNote, sexing]
    .flatMap((text) => text.split(/(?<=[.!?])\s+(?=[A-Z])/))
    .map((text) => ({ text, hits: keys.filter((k) => terms(text).includes(k)).length }))
    .sort((a, b) => b.hits - a.hits);
  return best && best.hits > 0 && best.hits >= keys.length / 2 ? leadWith(best.text) : null;
}

/** The sentence of a guide that has all of these words in it. One word alone stands in too many of them. */
function guideAbout(
  { kb }: Context,
  wanted: readonly string[],
): ReturnType<typeof leadWith> | null {
  const [found] = findPassages(kb, wanted.join(" "), { limit: 1, points: 4 });
  const keys = wanted.flatMap(terms);
  if (keys.length < 2) return null;
  const text = found?.points.find((p) => keys.every((k) => terms(p).includes(k)));
  return text ? leadWith(text) : null;
}

function overview(
  c: Context,
  { species }: Resolved,
  base: Pick<Draft, "actions" | "facts" | "choices" | "followUps" | "about">,
  sources: Draft["sources"],
): Draft {
  const s = say.care;
  const kept = countIn(c, species.id);
  const names = pluralName(species.name);
  const verdict = kept ? null : answerAdd(c);
  const wanted = asksAbout(c, species);
  const told = wanted.length ? (sentenceAbout(species, wanted) ?? guideAbout(c, wanted)) : null;
  const reasons: (Reason | null)[] = [
    told?.rest ?? null,
    kept ? reason(s.kept(countName(species, kept))) : null,
    verdict
      ? reason(s.inThisTank(verdict.headline), verdict.verdict === "no" ? "warn" : undefined)
      : null,
    reason(opening(species.care, 320)),
    reason(opening(species.compatibility, 280)),
    reason(species.groupNote),
    reason(s.food(listNames(species.foods.map(lowerFirst), 5))),
  ];
  return {
    ...base,
    verdict: "info",
    headline:
      told?.headline ?? (wanted.length ? s.notSaid(names) : s.overview[species.difficulty](names)),
    reasons,
    sources,
    actions: [
      ...(verdict && verdict.verdict !== "no" ? (verdict.actions ?? []).slice(0, 1) : []),
      ...(base.actions ?? []),
    ],
  };
}
