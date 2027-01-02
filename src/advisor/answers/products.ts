import { advisorCopy as say } from "../../copy/advisor";
import type { Problem, Product, Species } from "../../data/schema";
import { COLD_ROOM_C, kitSizes } from "../../domain/budget";
import { filterFlow, heaterSize } from "../../domain/calculators";
import { checkFlow } from "../../domain/flow";
import type { FlowFit } from "../../domain/flow";
import { grossLitres, waterLitres } from "../../domain/geometry";
import { countName, listNames, lowerName, pluralName, pluralWord } from "../../domain/names";
import { brightnessFor, brightnessOf, sizeFit } from "../../domain/productFit";
import {
  animalsIn,
  gentlestFirst,
  harmsOf,
  isAmmonia,
  isDelicate,
  sensitiveBeside,
  unprovenFor,
  worstOf,
} from "../../domain/productRisks";
import type { Harm } from "../../domain/productRisks";
import { tankFit } from "../../domain/stocking";
import type { TankDesign } from "../../domain/types";
import { fmtLength, fmtRange, fmtVolume } from "../../domain/units";
import {
  citeArticles,
  citeProblems,
  countIn,
  openRecord,
  point,
  reason,
  sourceOf,
} from "../context";
import type { Context, Draft } from "../context";
import { seriesOf } from "../products";
import type { Goods } from "../products";
import { resolveAnimal } from "../trial";
import type { Choice, Reason } from "../types";
import { planChange, waterFirst } from "./shared";

const GUIDES: Readonly<Partial<Record<Product["kind"], string>>> = {
  filter: "choosing-a-filter-and-flow",
  heater: "heaters-and-wattage",
  light: "lighting-and-par",
  food: "feeding-amounts-and-schedules",
};

/** The record's name without pack sizes and brackets: "API General Cure", not "API General Cure powder". */
export const shortName = ({ name }: Product): string =>
  name
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/,? [\d.,]+ (m?L|g|kg|oz|lb)\b.*$/, "")
    .replace(/,? [\d.]+ mm$/, "")
    .replace(/ (powder|tablets)$/, "")
    .replace(/^(.*), (\d+ gallon)$/, "$2 $1");

const GEAR: ReadonlySet<Product["kind"]> = new Set<Product["kind"]>([
  "filter",
  "heater",
  "light",
  "kit",
  "air",
  "co2",
  "test",
  "tool",
]);

/** Gear takes an article in a sentence, and a bottle or a food goes by its name. */
const called = (p: Product): string => (GEAR.has(p.kind) ? `the ${shortName(p)}` : shortName(p));

/** The first word small, unless it is a brand. */
const midSentence = (text: string, { brand }: Product): string =>
  /^[A-Z][a-z]* /.test(text) && !text.startsWith(brand.split(" ")[0])
    ? text[0].toLowerCase() + text.slice(1)
    : text;

/** An animal of the question or the tank, under the name it was given: "loaches", when no loach lives here. */
interface Guest {
  species: Species;
  name: string;
}
const guestsIn = (c: Context): Guest[] =>
  c.q.animals.map((a) => {
    const { species } = resolveAnimal(c, a);
    const vague = a.generic && !countIn(c, species.id);
    return { species, name: vague ? pluralWord(a.text) : pluralName(species.name) };
  });
const keptIn = (c: Context): Guest[] =>
  c.kept.map(({ species }) => ({ species, name: pluralName(species.name) }));

const namesOf = (list: readonly Guest[]): string => listNames(list.map(({ name }) => name));

/* ------------------------------------------------------------------ size */

interface Fit {
  fit: FlowFit;
  reasons: (Reason | null)[];
}

const turnoverOf = ({ design }: Context, { ratedLph = 0 }: Product): number =>
  ratedLph / grossLitres(design.tank);
const timesOf = (c: Context, p: Product): string => {
  const times = turnoverOf(c, p);
  return String(times < 10 ? Math.round(times * 10) / 10 : Math.round(times));
};
const flowText = (c: Context, litres: number): string => fmtVolume(litres, c.prefs);

const claimOf = (c: Context, { makerTankL }: Product): Reason | null => {
  if (!makerTankL) return null;
  const [low, high] = makerTankL;
  return reason(
    low <= 1
      ? say.products.claimUpTo(fmtVolume(high, c.prefs))
      : say.products.claim(fmtRange("volume", makerTankL, c.prefs)),
  );
};

const wattsFor = ({ design }: Context) =>
  heaterSize({
    ...design.tank,
    targetC: design.water.tempC,
    roomC: design.costs?.roomTempC ?? COLD_ROOM_C,
  });

const LEVELS = { none: 0, low: 1, medium: 2, high: 3 } as const;

/** How the rule about sizes reads for what has a flow or a power: too little, enough, or more than it takes. */
const flowFit = ({ design, kb }: Context, p: Product): FlowFit => {
  const level = sizeFit(p, design, kb)?.level ?? "yes";
  return level === "yes" ? "good" : level === "no" ? "weak" : "strong";
};

function fitOf(c: Context, p: Product): Fit {
  const s = say.products;
  const { design, kb, prefs } = c;
  const fit = flowFit(c, p);
  if (p.kind === "filter") {
    const litres = grossLitres(design.tank);
    return {
      fit,
      reasons: p.ratedLph
        ? [
            reason(s.ratedHere(flowText(c, p.ratedLph), timesOf(c, p))),
            reason(
              s.aim(fmtRange("volume", filterFlow(litres, checkFlow(design, kb).need), prefs)),
            ),
            claimOf(c, p),
          ]
        : [claimOf(c, p), reason(s.noFlow)],
    };
  }
  const need = p.kind === "heater" && p.watts ? wattsFor(c) : null;
  return {
    fit,
    reasons: [
      need ? reason(s.watts(Math.round(need.neededW / 5) * 5)) : null,
      need && need.count > 1 ? reason(s.wattsMany(need.count, need.eachW)) : null,
      fit === "strong" && p.kind === "heater" && p.watts ? reason(s.tooHot, "warn") : null,
      claimOf(c, p),
    ],
  };
}

const suits = (c: Context, p: Product): boolean => fitOf(c, p).fit === "good";

/** Other sizes of the same series that suit this tank. */
const betterSizes = (c: Context, p: Product): string => {
  const sizes = seriesOf(c.kb, p).filter(
    (x) => x.id !== p.id && suits(c, x) && (p.kind !== "filter" || x.ratedLph),
  );
  return listNames(sizes.slice(0, 2).map(called));
};

/* ----------------------------------------------------------- what it harms */

interface Victims {
  /** These it can kill. */
  harmed: Guest[];
  /** Some of these react badly. */
  doubtful: Guest[];
  /** The notes speak of these, to say how they get hurt or what to do for them. */
  told: Guest[];
}

/** The tank with other animals in the water. */
const withAnimals = (design: TankDesign, animals: readonly Species[]): TankDesign => ({
  ...design,
  status: "running",
  livestock: animals.map(({ id }) => ({ speciesId: id, count: 1 })),
});

const among = (list: readonly Guest[], animals: readonly Species[]): Guest[] =>
  list.filter(({ species }) => animals.some(({ id }) => id === species.id));

function victimsOf({ design, kb }: Context, p: Product, list: readonly Guest[]): Victims {
  const tank = withAnimals(
    design,
    list.map(({ species }) => species),
  );
  const harms = harmsOf(p, tank, kb).filter((h) => h.risk !== "ammonia");
  const harmed = among(list, animalsIn(harms.filter((h) => h.level === "no")));
  // A note in the record of a medicine is a warning. In that of a hide it can also be good advice.
  const isNote = (h: Harm): boolean => h.mentioned === true && p.kind !== "medicine";
  const doubtful = among(list, animalsIn(harms.filter((h) => !isNote(h)))).filter(
    (x) => !harmed.includes(x),
  );
  return { harmed, doubtful, told: among(list, animalsIn(harms.filter(isNote))) };
}

/** The names of the animals in the question, or in the tank, that any of these medicines harms. */
export function victimsIn(
  c: Context,
  list: readonly Product[],
): { harmed: string; doubtful: string } {
  const around = c.q.animals.length ? guestsIn(c) : keptIn(c);
  const found = list.map((p) => victimsOf(c, p, around));
  const union = (pick: (v: Victims) => Guest[]): string =>
    namesOf(around.filter((x) => found.some((v) => pick(v).includes(x))));
  return { harmed: union((v) => v.harmed), doubtful: union((v) => v.doubtful) };
}

type Judged = [Draft["verdict"], string];

/** What the size or the material of a product has against this tank. */
function misfit({ design, kb }: Context, p: Product): Judged | null {
  const s = say.products;
  const name = called(p);
  const fit = sizeFit(p, design, kb);
  if (!fit || fit.level === "yes") return null;
  const headline = ((): string => {
    switch (fit.reason) {
      case "clash": {
        const { clash } = fit;
        if (!clash || clash.rule === "rough") return s.sizeNo(name);
        const animals = listNames(clash.animals.map((x) => pluralName(x.name)));
        return clash.rule === "soil"
          ? say.animals.possibleCare(clash.issue.title)
          : s.clash[clash.rule](name, animals);
      }
      case "tooWide":
      case "tooLong":
        return s.tooLong(name);
      case "tooTall":
        return s.tooTall(name);
      case "tooShort":
        return s.tooShort(name);
      case "tooLarge":
        return s.madeLarger(name);
      case "chloramine":
        return s.chloramine;
      case "strongFlow":
      case "strongHeat":
        return s.tooStrong(name);
      case "weakFlow":
      case "weakHeat":
        return s.tooWeak(name);
      case "noHeater":
        return s.noHeater(name);
      default:
        return s.sizeNo(name);
    }
  })();
  return [fit.level, headline];
}

/** The first thing that speaks against a product in this tank, or null. The library and the plan go by the same rule. */
function against(c: Context, p: Product): Judged | null {
  const s = say.products;
  const { design, kb } = c;
  const name = shortName(p);
  const harms = harmsOf(p, design, kb).filter((h) => h.level !== "info");
  if (harms[0]?.risk === "ammonia") return ["no", s.emptyOnly(name)];
  const { harmed, doubtful, told } = victimsOf(c, p, keptIn(c));
  if (harmed.length) return ["no", s.harmsHere(name, namesOf(harmed))];
  if (doubtful.length) return ["maybe", s.mayHarm(name, namesOf(doubtful))];
  const clear = harms.filter((h) => !h.mentioned).map((h) => h.risk);
  const size = misfit(c, p);
  if (size && !clear.length) return size;
  if (told.length) return ["maybe", s.readFirst(name, namesOf(told))];
  if (clear.includes("plants")) return ["maybe", s.mayHarm(name, s.yourPlants)];
  if (clear.includes("lowers-oxygen")) return ["maybe", s.lessAir(name)];
  return clear.length ? ["maybe", s.mayHarm(name, s.yourFilter)] : null;
}

/* ----------------------------------------------------------------- answers */

/** What every answer about a product ends with. */
function baseOf(c: Context, goods: Goods): Pick<Draft, "actions" | "sources" | "about"> {
  const list = goods.products.slice(0, goods.line ? 0 : 3);
  const [first] = goods.products;
  return {
    actions: list.slice(0, 2).map((item) => ({
      ...openRecord("products", item),
      label: say.actions.open(shortName(item)),
    })),
    sources: [
      ...list.map((item) => sourceOf({ kind: "products", item })),
      ...citeArticles(c.kb, ...(first ? [GUIDES[first.kind] ?? ""] : []).filter(Boolean)),
    ],
    about: {
      products: list.map((p) => p.id),
      animals: c.q.animals.map((a) => ({ id: resolveAnimal(c, a).species.id, count: a.count })),
      ...(list.length && { question: c.q.raw }),
    },
  };
}

const priceOf = (c: Context, p: Product): string =>
  say.products.costs(called(p), fmtRange("money", p.priceUsd, c.prefs));

/** A first sentence that is longer than this does not read as an answer. */
const MOST_WORDS = 20;

/** What a product is, for "what does purigen do" and for a name without a question. */
function aboutIt(c: Context, p: Product): Omit<Draft, "verdict"> {
  const { text, detail } = point(p.summary);
  const headline = `${shortName(p)}: ${midSentence(text, p)}`;
  const long = headline.split(" ").length > MOST_WORDS;
  // A kit is a tank of its own, and nobody has asked yet whether a filter is the right size.
  const isSized =
    p.kind === "kit" || p.kind === "filter" || p.kind === "heater" || p.kind === "light";
  const problem = isSized ? null : against(c, p);
  return {
    headline: long ? say.products.isA(shortName(p), say.products.kinds[p.kind]) : headline,
    reasons: [
      problem ? reason(problem[1], "warn") : null,
      long ? point(p.summary) : detail ? reason(detail) : null,
      reason(say.products.usefulFor(midSentence(p.goodFor, p))),
      point(p.watchOut),
      reason(priceOf(c, p)),
    ],
  };
}

function answerSize(c: Context, p: Product): Draft {
  const s = say.products;
  const name = called(p);
  if (p.kind === "light") return answerLamp(c, p);
  if (p.kind === "kit") return answerKit(c, p);
  const { fit, reasons } = fitOf(c, p);
  const heaters = sizeFit(p, c.design, c.kb)?.heaters;
  const several = heaters && heaters.count > 1;
  if (p.kind === "heater" && !p.watts && heaters && fit === "good")
    return {
      verdict: "yes",
      headline: s.severalSizes(name, heaters.eachW),
      reasons: [
        several ? reason(s.wattsMany(heaters.count, heaters.eachW)) : null,
        point(p.watchOut),
        reason(priceOf(c, p)),
      ],
    };
  // Large tanks get two heaters, so that one that fails does not leave the water cold or hot.
  if (p.kind === "heater" && fit === "good" && several)
    return {
      verdict: "yes",
      headline: s.several(heaters.count, name),
      reasons: [...reasons, reason(s.spare), point(p.watchOut), reason(priceOf(c, p))],
    };
  const around = c.q.animals.length ? guestsIn(c) : keptIn(c);
  const { told } = victimsOf(c, p, around);
  // An air pump of the right size can still blow a betta about.
  if (fit === "good" && told.length)
    return {
      verdict: "maybe",
      headline: s.readFirst(name, namesOf(told)),
      reasons: [point(p.watchOut), ...reasons, reason(priceOf(c, p))],
    };
  const measured = p.kind === "filter" ? p.ratedLph : p.kind === "heater" ? p.watts : undefined;
  const other = fit === "good" ? "" : betterSizes(c, p);
  // "Is it too much" wants a no where "is it enough" wants a yes.
  const tooMuch = fit === "good" && /\btoo (much|strong|powerful|big|large|hot)\b/i.test(c.q.raw);
  const [verdict, problem] = misfit(c, p) ?? ["yes", (measured ? s.enough : s.sizeYes)(name)];
  return {
    verdict: tooMuch ? "no" : verdict,
    headline: tooMuch ? s.notTooStrong(name) : problem,
    reasons: [
      ...reasons,
      other ? reason(s.sameLine(other)) : null,
      fit === "strong" && p.kind === "filter" ? reason(s.calm) : null,
      fit === "weak" ? null : point(p.watchOut),
      reason(priceOf(c, p)),
    ],
  };
}

function answerLamp(c: Context, p: Product): Draft {
  const s = say.products;
  const { design, kb, prefs, q } = c;
  const name = called(p);
  const plants = q.plants.length
    ? q.plants.map((x) => x.item)
    : design.plants.flatMap((x) => (x.count > 0 ? (kb.plantsById.get(x.plantId) ?? []) : []));
  const carpet = /\bcarpet/.test(q.text) ? LEVELS.medium : 0;
  const need = Math.max(carpet, brightnessFor(plants));
  const bright = brightnessOf(p);
  const fits = sizeFit(p, design, kb);
  const [verdict, headline] = ((): Judged => {
    if (bright < need) return ["no", s.lightWeak(name)];
    // Only the plants of the question count, and not what the plan has for others.
    if (q.plants.length || carpet)
      return bright > need + 1 ? ["maybe", s.lightStrong(name)] : ["yes", s.lightEnough(name)];
    if (fits?.reason === "otherLight") {
      if (bright < brightnessFor([{ light: design.equipment.lightLevel }]))
        return ["maybe", s.lightDimmer(name)];
      return ["maybe", need ? s.lightStrong(name) : s.lightBright(name)];
    }
    return misfit(c, p) ?? ["yes", need ? s.lightEnough(name) : s.lightFish(name)];
  })();
  return {
    verdict,
    headline,
    reasons: [
      p.sizeCm ? null : reason(s.lightLength(name, fmtLength(design.tank.lengthCm, prefs))),
      point(p.watchOut),
      reason(s.usefulFor(midSentence(p.goodFor, p))),
      reason(priceOf(c, p)),
    ],
  };
}

/** The glass of a kit in place of the open tank, to ask what can live in it. */
function kitTank({ design, kb }: Context, p: Product): TankDesign {
  const litres = p.makerTankL?.[1] ?? 0;
  const sold = kitSizes(kb).find(({ kit }) => kit.id === p.equipmentId)?.tank;
  const [lengthCm, widthCm] = p.sizeCm ??
    (sold && [sold.lengthCm, sold.widthCm]) ?? [Math.cbrt(litres * 2000), Math.cbrt(litres * 500)];
  // The sides are those of the box with its lid, and the volume is the maker's.
  const heightCm = (litres * 1000) / (lengthCm * widthCm);
  return { ...design, tank: { ...design.tank, shape: "rectangle", lengthCm, widthCm, heightCm } };
}

/** A kit is a tank of its own, so its volume counts and not the tank that is open. */
function answerKit(c: Context, p: Product): Draft {
  const s = say.products;
  const litres = p.makerTankL?.[1] ?? 0;
  const volume = fmtVolume(litres, c.prefs);
  const asked = guestsIn(c);
  const tank = kitTank(c, p);
  const short = (severity: "stop" | "warn"): Guest[] =>
    asked.filter(({ species }) => tankFit(tank, species).shortfall === severity);
  const cramped = short("stop");
  const tight = short("warn");
  const group = asked.find(({ species }) => species.minGroup > 1)?.species;
  if (!asked.length)
    return {
      verdict: "info",
      headline: s.kitSize(called(p), volume),
      reasons: [
        point(p.summary),
        reason(s.usefulFor(midSentence(p.goodFor, p))),
        point(p.watchOut),
        reason(priceOf(c, p)),
      ],
    };
  return {
    verdict: cramped.length ? "no" : tight.length ? "maybe" : "yes",
    headline: cramped.length
      ? s.kitNo(
          namesOf(cramped),
          fmtVolume(Math.max(...cramped.map((x) => x.species.minTankL)), c.prefs),
        )
      : tight.length
        ? s.kitCare(namesOf(tight), volume)
        : s.kitYes(namesOf(asked), volume),
    reasons: [
      tight.length && !cramped.length ? reason(say.care.oneSmallGroup) : null,
      cramped.length ? reason(s.kitSize(called(p), volume)) : null,
      group && !cramped.length ? reason(s.kitGroup(countName(group, group.minGroup))) : null,
      point(p.watchOut),
      reason(priceOf(c, p)),
    ],
  };
}

/** Which of several suits this tank: "quietflow 30 or aquaclear 50", "which aquaclear do I need". */
function answerWhich(c: Context, { products, line }: Goods): Draft {
  const s = say.products;
  const fitting = products.filter((p) => suits(c, p));
  const names = listNames(fitting.map(called));
  const [{ brand, kind }] = products;
  const all = listNames(products.map(called));
  const headline = line
    ? fitting.length
      ? s.lineFits(names, fitting.length > 1)
      : s.lineNone(brand)
    : fitting.length === 1
      ? s.betterFit(names)
      : fitting.length === products.length
        ? s.bothFit(all)
        : fitting.length
          ? s.someFit(names)
          : s.noneFits(all, products.length === 2);
  const range = filterFlow(grossLitres(c.design.tank), checkFlow(c.design, c.kb).need);
  // What the tank needs in watts is the same for all of them.
  const warmth = kind === "heater" ? fitOf(c, products[0]).reasons.slice(0, 2) : [];
  const shown = line && fitting.length ? fitting : products;
  return {
    verdict: fitting.length ? "info" : "no",
    headline,
    reasons: [
      ...warmth,
      ...shown
        .slice(0, 4)
        .map((p) =>
          p.kind === "filter" && p.ratedLph
            ? reason(
                s.eachRated(
                  called(p),
                  flowText(c, p.ratedLph),
                  timesOf(c, p),
                  s.fits[flowFit(c, p)],
                ),
              )
            : reason(priceOf(c, p)),
        ),
      kind === "filter" ? reason(s.aim(fmtRange("volume", range, c.prefs))) : null,
      reason(s.noRanks),
    ],
  };
}

/** "Prime and Stress Coat together". */
const TOGETHER = /\b(mix\w*|combin\w*|together|(at the )?same time|at once|both)\b/i;
const SALT_OR_MEDICINE = /\b(salt|medicines?|medications?|meds|antibiotics?)\b/i;

/** Two bottles in one tank. Labels speak of one product at a time, and so does the library. */
function answerMix(c: Context, { products }: Goods): Draft {
  const s = say.products;
  const medicines = products.filter((p) => p.kind === "medicine");
  const same = products.every((p) => p.kind === "conditioner");
  const { harmed } = victimsIn(c, medicines);
  const mixed = medicines.length > 1 || (medicines.length > 0 && SALT_OR_MEDICINE.test(c.q.raw));
  return {
    verdict: mixed ? "no" : "maybe",
    headline: mixed ? say.medicines.mixing : same ? s.oneEnough : s.mixUnknown,
    reasons: [
      harmed ? reason(s.harmsHere(listNames(medicines.map(shortName)), harmed), "warn") : null,
      mixed ? reason(say.medicines.mixingWhy) : null,
      ...products.slice(0, 2).map((p) => point(`${shortName(p)}: ${midSentence(p.summary, p)}`)),
    ],
    sources: mixed ? citeProblems(c.kb, "medication-reaction") : [],
  };
}

/** Filters or heaters for the money that somebody has, by the figures on the box. */
export function answerGearUnder(c: Context, kind: "filter" | "heater", most: number): Draft {
  const s = say.products;
  const limit = fmtRange("money", [most, most], c.prefs);
  const range = filterFlow(grossLitres(c.design.tank), checkFlow(c.design, c.kb).need);
  const own = c.kb.products
    .filter(
      (p) =>
        p.kind === kind &&
        p.priceUsd[0] <= most &&
        (kind === "heater" ? p.watts : p.ratedLph) &&
        suits(c, p),
    )
    .toSorted((a, b) => a.priceUsd[0] - b.priceUsd[0])
    .slice(0, 3);
  return {
    verdict: own.length ? "info" : "no",
    headline: own.length
      ? s.underFits(limit, listNames(own.map(called)))
      : s.underNone(kind, limit),
    reasons: [
      ...(kind === "heater" && own[0] ? fitOf(c, own[0]).reasons.slice(0, 2) : []),
      ...own.map((p) => reason(priceOf(c, p))),
      kind === "filter" ? reason(s.aim(fmtRange("volume", range, c.prefs))) : null,
      reason(s.noRanks),
    ],
    actions: own.slice(0, 2).map((item) => ({
      ...openRecord("products", item),
      label: say.actions.open(shortName(item)),
    })),
    sources: [
      ...own.map((item) => sourceOf({ kind: "products", item })),
      ...citeArticles(c.kb, GUIDES[kind] ?? ""),
    ],
    followUps: followUpsFor(own[0]),
  };
}

/** Two things that do not stand on a scale: what each one is. */
const answerDifference = (c: Context, { products }: Goods): Draft => {
  const kinds = new Set(products.map((p) => p.kind));
  // Two medicines of the same form can be meant for quite different illnesses.
  const [first, second] = products.map((p) => p.treats ?? []);
  const apart =
    products.every((p) => p.kind === "medicine") &&
    first.length > 0 &&
    second.length > 0 &&
    !first.some((id) => second.includes(id));
  return {
    verdict: "info",
    headline:
      kinds.size > 1
        ? say.products.otherJobs
        : apart
          ? say.products.otherIllnesses
          : say.products.sameJob,
    sections: products.slice(0, 3).map((p) => ({
      title: shortName(p),
      points: [point(p.summary), point(p.watchOut), reason(priceOf(c, p))],
    })),
  };
};

/* ------------------------------------------------------- what goes in water */

/** What a bottle does besides its job, as far as this tank is concerned. */
function sideEffects(
  c: Context,
  { risks = [], removeCarbon, kind }: Product,
  plantsTold = false,
): (Reason | null)[] {
  const s = say.products;
  const planted = c.design.plants.some((p) => p.count > 0) || c.q.plants.length > 0;
  return [
    risks.includes("plants") && planted && !plantsTold ? reason(s.plants, "warn") : null,
    risks.includes("filter-bacteria") ? reason(s.bacteria) : null,
    risks.includes("lowers-oxygen") ? reason(s.oxygen) : null,
    removeCarbon && kind === "medicine" ? reason(s.carbon) : null,
    risks.includes("stains-silicone") ? reason(s.stains) : null,
  ];
}

/** Fish on the first day, because a label said so. */
const AT_ONCE =
  /\b(add|put|get|introduce)\b.*\b(fish|animals)\b|\b(skip|without|no|instead of)\b.*\bcycl|\b(same day|right away|straight away|instant\w*|immediately|at once)\b/;

/** Whether a bottle may go in this tank, or what it does for the illness that was named. Never how much of it. */
function answerBottle(c: Context, p: Product): Draft {
  const s = say.products;
  const { q, kb } = c;
  const name = shortName(p);
  const medicine = p.kind === "medicine";
  const asked = guestsIn(c);
  const kept = keptIn(c);
  const around = asked.length ? asked : kept;
  const { harmed, doubtful, told } = victimsOf(c, p, around);
  const aboutPlants =
    !medicine &&
    p.kind !== "plastic-plant" &&
    !asked.length &&
    (q.plants.length > 0 || /\bplant(s|ed)?\b/.test(q.text));
  const others = victimsOf(
    c,
    p,
    asked.length || aboutPlants
      ? kept.filter((x) => !asked.some((a) => a.species.id === x.species.id))
      : [],
  );
  // With the animals of the question in place of those that live here.
  const tank = asked.length
    ? withAnimals(
        c.design,
        asked.map((x) => x.species),
      )
    : c.design;
  const unproven = medicine
    ? among(around, unprovenFor(harmsOf(p, tank, kb), tank, kb)).filter(
        (x) => !doubtful.includes(x),
      )
    : [];
  // No warning names these either, and they take most medicines badly.
  const touchy = medicine
    ? among(around, sensitiveBeside(harmsOf(p, tank, kb), tank, kb)).filter(
        (x) => isDelicate(x.species) && !unproven.includes(x),
      )
    : [];
  const illness =
    q.problems.find((x) => p.treats?.includes(x.id) || p.notFor?.includes(x.id)) ??
    q.problems.find((x) => x.category === "disease");
  const illnesses = listNames(
    (p.treats ?? []).flatMap((id) => {
      const problem = kb.problemsById.get(id);
      return problem ? [illnessName(problem.name)] : [];
    }),
  );
  const treats = illness && p.treats?.includes(illness.id);
  const wrong = illness && p.notFor?.includes(illness.id);
  const water = medicine ? waterFirst(c) : null;
  const plantHarm = q.plants.length > 0 && p.risks?.includes("plants");
  const planted = /\bplant(s|ed)?\b/.test(q.text) && !q.plants.length;
  const named = illness ? illnessName(illness.name) : "";

  const [verdict, headline] = ((): Judged => {
    if (isAmmonia(p))
      return worstOf(harmsOf(p, tank, kb)) === "no"
        ? ["no", s.emptyOnly(name)]
        : ["info", s.beforeAnimals(name)];
    if (wrong) return ["no", s.treatsNot(name, named)];
    if (plantHarm && !medicine)
      return ["maybe", s.mayHarm(name, listNames(q.plants.map((x) => lowerName(x.item.name))))];
    if (aboutPlants)
      return p.risks?.includes("plants")
        ? ["maybe", s.mayHarm(name, s.yourPlants)]
        : ["maybe", s.noHarmKnown(s.yourPlants)];
    if (p.kind === "bacteria" && AT_ONCE.test(q.text)) return ["no", s.notAtOnce(name)];
    if (harmed.length && /\bcopper\b/i.test(p.active?.join(" ") ?? ""))
      return ["no", say.medicines.copper(namesOf(harmed))];
    if (harmed.length) return ["no", (asked.length ? s.harms : s.harmsHere)(name, namesOf(harmed))];
    if (doubtful.length && asked.length) return ["maybe", s.mayHarm(name, namesOf(doubtful))];
    if (treats) return ["yes", s.treats(name, named)];
    if (plantHarm)
      return ["maybe", s.mayHarm(name, listNames(q.plants.map((x) => lowerName(x.item.name))))];
    if (planted && medicine && p.risks?.includes("plants"))
      return ["maybe", s.mayHarm(name, s.yourPlants)];
    if (doubtful.length) return ["maybe", s.mayHarm(name, namesOf(doubtful))];
    if (told.length && asked.length) return ["maybe", s.readFirst(name, namesOf(told))];
    if (illness && medicine) return ["maybe", s.treatsUnsure(named)];
    if (asked.length) return ["maybe", s.noHarmKnown(namesOf(asked))];
    if (medicine) return ["maybe", illnesses ? s.onlyFor(illnesses) : s.onlyOnce];
    return against(c, p) ?? ["yes", s.safe(name)];
  })();
  const plantsTold = headline === s.mayHarm(name, s.yourPlants);
  return {
    verdict,
    headline,
    reasons: [
      water ? reason(water.first, "warn") : null,
      others.harmed.length ? reason(s.harmsHere(name, namesOf(others.harmed)), "warn") : null,
      medicine && others.doubtful.length
        ? reason(s.mayHarm(name, namesOf(others.doubtful)), "warn")
        : null,
      medicine && (harmed.length || others.harmed.length) ? reason(s.apart) : null,
      // Whoever is not in the first sentence is named here.
      doubtful.length && headline !== s.mayHarm(name, namesOf(doubtful))
        ? reason(s.mayHarm(name, namesOf(doubtful)), "warn")
        : null,
      treats && !headline.includes(named) ? reason(s.treats(name, named)) : null,
      touchy.length ? reason(say.medicines.delicate(namesOf(touchy)), "warn") : null,
      // The record is silent about them, which means nothing good.
      unproven.length ? reason(s.unproven(namesOf(unproven)), "warn") : null,
      point(p.watchOut),
      ...sideEffects(c, p, plantsTold),
      illness && medicine && !treats && !wrong ? reason(s.treatsUnsure(named)) : null,
      medicine && illnesses && !treats && verdict !== "maybe" ? reason(s.soldFor(illnesses)) : null,
      wrong
        ? reason(
            medicinesFor(
              c,
              illness,
              around.map((x) => x.species),
            ),
          )
        : null,
    ],
    actions: water ? [planChange(c, water.percent)] : [],
    sources: illness ? citeProblems(kb, illness.id) : [],
  };
}

const MOST_EXAMPLES = 4;
/** Salt has an answer of its own, and harms too many animals to stand in a list of medicines. */
const isSalt = ({ active = [] }: Product): boolean => /^sodium chloride/i.test(active[0] ?? "");

/**
 * What shops sell for an illness, as examples. Medicines that harm an animal in the tank are left out, and where all of
 * them do, the sick fish has to move.
 */
export function medicinesFor(
  { design, kb }: Context,
  illness: Problem,
  around: readonly Species[],
): string {
  const s = say.products;
  const sold = kb.products.filter(
    (p) => p.kind === "medicine" && p.treats?.includes(illness.id) && !isSalt(p),
  );
  if (!sold.length) return say.medicines.lookFor(illnessName(illness.name));
  const ranked = gentlestFirst(sold, withAnimals(design, around), kb);
  const safe = ranked.filter((r) => !animalsIn(r.harms).length && !r.unproven.length);
  // The answer warns of copper, so it must not be the first thing on the list.
  const gentler = ranked.filter((r) => !r.product.active?.some((a) => /\bcopper\b/i.test(a)));
  const names = listNames(
    (safe.length ? safe : gentler.length ? gentler : ranked)
      .slice(0, MOST_EXAMPLES)
      .map(({ product }) => shortName(product)),
  );
  return s.examples(illnessName(illness.name), names);
}

/** "Ich (white spot disease)" in a sentence. */
export const illnessName = (name: string): string => lowerName(name.replace(/\s*\([^)]*\)/g, ""));

/** The label has the dose. What people get wrong is the volume that it asks for. */
function answerDose(c: Context, p: Product): Draft {
  const s = say.products;
  if (p.kind === "food")
    return {
      verdict: "info",
      headline: s.doseFood,
      reasons: [point(p.watchOut), reason(priceOf(c, p))],
    };
  const medicine = p.kind === "medicine";
  const harm = answerBottle(c, p);
  const first = harm.verdict === "no" ? reason(harm.headline, "warn") : null;
  return {
    verdict: "info",
    headline: s.dose,
    reasons: [
      first,
      reason(s.doseWater(fmtVolume(waterLitres(c.design), c.prefs))),
      medicine ? reason(s.doseMedicine) : null,
      medicine && first ? reason(s.apart) : null,
      point(p.watchOut),
      ...sideEffects(c, p),
    ],
    actions: medicine ? harm.actions : [],
  };
}

/* ------------------------------------------------------------------- food */

const TINY_FISH_CM = 4.5;
const LARGE_FISH_CM = 15;

/** Whether an animal gets at a food, can swallow it and lives well on it. */
function feeds(p: Product, s: Species): keyof typeof FOOD_HEADLINES {
  const words = `${p.name}. ${p.summary}`.toLowerCase();
  const sinks = /\bsink/.test(words) && !/\bslow-sinking/.test(words);
  const floats = /\b(float|flakes?\b)/.test(words) && !/\bsink/.test(words);
  const onlyBottom = s.levels.every((l) => l === "bottom");
  const onlyTop = s.levels.every((l) => l === "top");
  const greens = /\b(algae (eaters|wafers)|that graze)\b/.test(words);
  const small = s.kind === "fish" && s.sizeCm <= TINY_FISH_CM;
  if (small && /\btoo big for\b/.test(p.watchOut)) return "foodTooBig";
  if (s.kind === "fish" && s.sizeCm > LARGE_FISH_CM && /\b(tiny|micro|very small)\b/.test(words))
    return "foodTiny";
  if (s.diet === "herbivore" && !greens) return "foodGreens";
  if (s.diet === "carnivore" && greens) return "foodMeat";
  if (floats && onlyBottom) return "foodFloats";
  if (sinks && onlyTop) return "foodSinks";
  return "foodYes";
}
const FOOD_HEADLINES = {
  foodYes: "yes",
  foodTooBig: "no",
  foodTiny: "no",
  foodGreens: "maybe",
  foodMeat: "maybe",
  foodFloats: "maybe",
  foodSinks: "maybe",
} as const;

function answerFood(c: Context, p: Product): Draft {
  const s = say.products;
  const asked = guestsIn(c);
  const eaters = asked.length ? asked : keptIn(c);
  if (!eaters.length) return { verdict: "info", ...aboutIt(c, p) };
  const judged = eaters.map((animal) => ({ animal, how: feeds(p, animal.species) }));
  const good = judged.filter(({ how }) => how === "foodYes").map(({ animal }) => animal);
  const [worst] = asked.length
    ? judged.toSorted((a, b) => Number(a.how === "foodYes") - Number(b.how === "foodYes"))
    : [{ how: good.length ? "foodYes" : judged[0].how } as const];
  const { how } = worst;
  const same = judged.filter((j) => j.how === how).map(({ animal }) => animal);
  return {
    verdict: FOOD_HEADLINES[how],
    headline: s[how](namesOf(same)),
    reasons: [
      ...judged
        .filter((j) => j.how !== how && j.how !== "foodYes")
        .slice(0, 2)
        .map((j) => reason(s[j.how](j.animal.name))),
      point(p.summary),
      point(p.watchOut),
      reason(s.foodMixed),
      reason(priceOf(c, p)),
    ],
  };
}

/* ---------------------------------------------------------- unknown models */

/** What to look for on the box of something the library does not know. */
function lookFor(c: Context, kind: Product["kind"] | null): string {
  const { lookFor: s } = say.products;
  const { design, kb, prefs } = c;
  switch (kind) {
    case "filter":
      return s.filter(
        fmtRange("volume", filterFlow(grossLitres(design.tank), checkFlow(design, kb).need), prefs),
      );
    case "heater": {
      const need = wattsFor(c);
      return need ? s.heater(need.eachW, need.count) : s.other;
    }
    case "light":
      return s.light(fmtLength(design.tank.lengthCm, prefs));
    case "kit":
      return s.kit;
    case "food":
      return s.food;
    case "medicine":
    case "conditioner":
    case "bacteria":
    case "fertiliser":
    case "water-additive":
      return s.bottle;
    default:
      return s.other;
  }
}

const RANKS = /\b(good|best|better|brand|quality|reliable|worth|recommend)\b/;
const MOST_KNOWN = 4;

function answerUnknown(c: Context, { unknown, products }: Goods): Draft {
  const s = say.products;
  const { brand = "", kind = null, named = false } = unknown ?? {};
  const own = products.filter((p) => kind === null || p.kind === kind);
  const judged = kind === "filter" || kind === "heater" ? own.filter((p) => suits(c, p)) : [];
  const near = (judged.length ? judged : own).slice(0, MOST_KNOWN);
  const choices = near.map((p): Choice => ({ label: shortName(p), question: askAbout(p) }));
  return {
    verdict: "info",
    headline: named ? s.unknown(brand) : RANKS.test(c.q.text) ? s.noRanks : s.depends(brand),
    reasons: [
      reason(lookFor(c, kind)),
      judged.length ? reason(s.someFit(listNames(near.map(called)))) : null,
    ],
    choices,
  };
}

const askAbout = (p: Product): string =>
  p.kind === "filter" || p.kind === "heater" || p.kind === "light"
    ? say.ask.enough(shortName(p))
    : say.ask.productIs(shortName(p));

/** What is asked of a bag of resin or gravel too, and not only of a bottle. */
const HARM = /\b(safe|harm\w*|hurts?|kills?|toxic)\b/;
const SAFETY = /\b(safe|ok|okay|harm\w*|hurts?|kills?|danger\w*|toxic|bad|planted|plants?)\b/;

/** Questions about a thing with a brand on it. The figures on the box decide, and nothing is called the best. */
export function answerProduct(c: Context): Draft {
  const { goods, aspect } = c.q;
  if (!goods) throw new Error("No product in the question.");
  const base = baseOf(c, goods);
  const [p, second] = goods.products;
  const sized = p !== undefined && ["filter", "heater", "air"].includes(p.kind);
  const draft = ((): Draft => {
    if (goods.unknown || !p) return answerUnknown(c, goods);
    if (aspect === "price")
      return {
        verdict: "info",
        headline: priceOf(c, p),
        reasons: [
          second ? reason(priceOf(c, second)) : null,
          reason(say.products.inShops),
          point(p.watchOut),
        ],
      };
    if (p.kind === "medicine" && TOGETHER.test(c.q.raw) && SALT_OR_MEDICINE.test(c.q.raw))
      return answerMix(c, goods);
    if (second && TOGETHER.test(c.q.raw) && !sized && !/\bbetter\b/i.test(c.q.raw))
      return answerMix(c, goods);
    if (second)
      return sized && goods.products.every((x) => x.kind === p.kind)
        ? answerWhich(c, goods)
        : answerDifference(c, goods);
    if (aspect === "flow" && p.ratedLph) {
      const { fit, reasons } = fitOf(c, p);
      return {
        verdict: "info",
        headline: say.products.rated(called(p), flowText(c, p.ratedLph)),
        reasons: [reason(say.products.fits[fit]), ...reasons],
      };
    }
    if (aspect === "dose")
      return GEAR.has(p.kind) ? { verdict: "info", ...aboutIt(c, p) } : answerDose(c, p);
    if (aspect === "about" && !c.q.animals.length && !c.q.problems.length)
      return { verdict: "info", ...aboutIt(c, p) };
    if (sized || p.kind === "light" || p.kind === "kit") return answerSize(c, p);
    if (p.kind === "food") return answerFood(c, p);
    if (
      GEAR.has(p.kind) ||
      (["media", "ornament", "plastic-plant", "substrate"].includes(p.kind) &&
        !HARM.test(c.q.text) &&
        !(aspect === "fit" && against(c, p)))
    )
      return { verdict: "info", ...aboutIt(c, p) };
    // "Purigen for my tank" wants to know what it is for, and only "is it safe" wants a yes.
    const safety =
      p.kind === "medicine" ||
      c.q.animals.length > 0 ||
      (c.q.plants.length > 0 && p.kind !== "fertiliser") ||
      SAFETY.test(c.q.text) ||
      AT_ONCE.test(c.q.text) ||
      isAmmonia(p);
    return safety ? answerBottle(c, p) : { verdict: "info", ...aboutIt(c, p) };
  })();
  return {
    followUps: followUpsFor(p),
    ...draft,
    actions: [...(draft.actions ?? []), ...(base.actions ?? [])],
    sources: [...(draft.sources ?? []), ...(base.sources ?? [])],
    about: base.about,
  };
}

const followUpsFor = (p: Product | undefined): string[] => {
  switch (p?.kind) {
    case "filter":
      return [say.ask.filter, say.ask.waterChange, say.ask.stocked];
    case "heater":
      return [say.ask.heater, say.ask.temperature, say.ask.running];
    case "light":
      return [say.ask.light, say.ask.whatPlants, say.ask.algae];
    case "medicine":
      return [say.ask.status, say.ask.quarantine, say.ask.waterChange];
    case "food":
      return [say.ask.feedAll, say.ask.holiday, say.ask.status];
    default:
      return [say.ask.status, say.ask.waterChange, say.ask.whatNext];
  }
};
