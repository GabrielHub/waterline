import { advisorCopy as say } from "../../copy/advisor";
import type { Equipment, Material, Plant, Species } from "../../data/schema";
import { FULL_PERCENT } from "../../domain/additions";
import type { Judgement } from "../../domain/additions";
import { floorAdvice } from "../../domain/calculators";
import { nitrateChange, substrateOf } from "../../domain/chemistry";
import { checkTank, ruleOf } from "../../domain/compatibility";
import { grossLitres, tankWeight, waterLitres } from "../../domain/geometry";
import { nitrateTarget } from "../../domain/limits";
import { countName, listNames, lowerName, pluralName, sentence } from "../../domain/names";
import { untested } from "../../domain/readings";
import { schedule, scheduleSummary } from "../../domain/schedule";
import { CAP_ID } from "../../domain/substrate";
import type { Issue } from "../../domain/types";
import { tankFit } from "../../domain/stocking";
import { fmtLength, fmtRange, fmtTemp, fmtVolume, fmtWeight } from "../../domain/units";
import {
  bareRange,
  citeArticles,
  citeSpecies,
  countIn,
  issueReason,
  leadWith,
  opening,
  openRecord,
  point,
  pointsIn,
  reason,
  sourceOf,
} from "../context";
import type { Context, Draft } from "../context";
import { MESSIEST, TIME_IT_TAKES } from "../intent";
import { resolveAnimal, suitability, tryAdding } from "../trial";
import type { AdvisorAction, AnswerSource, Reason } from "../types";
import type { Query } from "../understand";
import { answerGeneral } from "./library";
import { citePlants, plantFit, resolvePlant } from "./plants";
import { changeVolume, planChange, waterFirst } from "./shared";

/* ------------------------------------------------------------- compare */

/** One row of a comparison. Rows that read the same on both sides are left out. */
type Row = readonly [label: string, a: string, b: string];

const differences = (a: string, b: string, rows: readonly Row[]): Reason[] =>
  rows
    .filter(([, x, y]) => x !== y)
    .map(([label, x, y]) => reason(say.compare.row(label, a, x, b, y)));

function compareSpecies(c: Context, a: Species, b: Species): Draft {
  const { prefs } = c;
  const s = say.compare;
  const f = say.facts;
  const [nameA, nameB] = [pluralName(a.name), pluralName(b.name)];
  const row = (label: string, of: (x: Species) => string): Row => [label, of(a), of(b)];
  // The tank decides first. How easy they are to keep and to find only counts between two that it suits equally.
  const [inA, inB] = [a, b].map((x) =>
    countIn(c, x.id) ? null : tryAdding(c, [{ speciesId: x.id, count: x.minGroup }]),
  );
  const rank = { yes: 2, maybe: 1, no: 0 };
  const lead =
    rank[inA?.verdict ?? "yes"] - rank[inB?.verdict ?? "yes"] ||
    suitability(c, a) - suitability(c, b);
  const neither = inA?.verdict === "no" && inB?.verdict === "no";
  const better = Math.abs(lead) < 0.4 ? null : lead > 0 ? nameA : nameB;
  const against = (name: string, judged: Judgement | null): Reason | null => {
    if (!judged || judged.verdict === "yes") return null;
    const [worst] = judged.issues;
    const problem = worst && worst.severity !== "note" ? worst.title : say.animals.noRoom(name);
    return reason(`${problem}.`, judged.verdict === "no" ? "stop" : "warn");
  };
  return {
    verdict: "info",
    headline: neither
      ? s.neither(nameA, nameB)
      : better
        ? s.better(better)
        : s.either(nameA, nameB),
    reasons: [
      against(nameA, inA),
      against(nameB, inB),
      ...differences(nameA, nameB, [
        row(f.size, (x) => fmtLength(x.sizeCm, prefs)),
        row(f.group, (x) => f.atLeast(x.minGroup)),
        row(f.temperature, (x) => fmtRange("temp", x.tempC, prefs)),
        row(f.ph, (x) => bareRange(x.ph, c)),
        row(f.minTank, (x) => fmtVolume(x.minTankL, prefs)),
        row(f.temper, (x) => say.words.temper[x.temperament]),
        row(f.difficulty, (x) => say.words.difficulty[x.difficulty]),
        row(f.price, (x) => fmtRange("money", x.priceUsd, prefs)),
      ]).slice(0, 4),
      reason(opening(a.care, 200)),
      reason(opening(b.care, 200)),
    ],
    actions: [openRecord("species", a), openRecord("species", b)],
    sources: citeSpecies(a, b),
    followUps: [say.ask.together(nameA, nameB), say.ask.howMany(nameA), say.ask.howMany(nameB)],
    about: {
      animals: [
        { id: a.id, count: null },
        { id: b.id, count: null },
      ],
    },
  };
}

function comparePlants(c: Context, a: Plant, b: Plant): Draft {
  const { prefs } = c;
  const f = say.facts;
  const [nameA, nameB] = [lowerName(a.name), lowerName(b.name)];
  const row = (label: string, of: (x: Plant) => string): Row => [label, of(a), of(b)];
  const [fitA, fitB] = [plantFit(c, a, 3), plantFit(c, b, 3)];
  const rank = { yes: 2, maybe: 1, no: 0, info: 0 };
  const better =
    rank[fitA.verdict] === rank[fitB.verdict]
      ? null
      : rank[fitA.verdict] > rank[fitB.verdict]
        ? nameA
        : nameB;
  return {
    verdict: "info",
    headline: better ? say.compare.better(better) : say.compare.either(nameA, nameB),
    reasons: [
      ...differences(nameA, nameB, [
        row(f.light, (x) => say.plants.levels[x.light]),
        row(f.co2, (x) => say.words.co2[x.co2].toLowerCase()),
        row(f.height, (x) => fmtRange("length", x.heightCm, prefs)),
        row(f.growth, (x) => say.plants.growth[x.growth]),
        row(f.difficulty, (x) => say.words.difficulty[x.difficulty]),
        row(f.price, (x) => fmtRange("money", x.priceUsd, prefs)),
      ]),
      reason(opening(a.care, 200)),
      reason(opening(b.care, 200)),
    ],
    actions: [openRecord("plants", a), openRecord("plants", b)],
    sources: citePlants(a, b),
    followUps: [say.ask.plant(nameA), say.ask.plant(nameB), say.ask.whatPlants],
  };
}

function compareMaterials(a: Material, b: Material): Draft {
  const [nameA, nameB] = [a, b].map((m) => lowerName(m.name.split(",")[0]));
  const effect = say.compare.effect;
  const row = (label: string, of: (x: Material) => string): Row => [label, of(a), of(b)];
  return {
    verdict: "info",
    headline: say.compare.dependsOn(nameA, nameB),
    reasons: [
      reason(say.compare.bestFor(nameA, a.bestFor)),
      reason(say.compare.bestFor(nameB, b.bestFor)),
      ...differences(nameA, nameB, [
        row(say.compare.hardness, (x) => effect[x.hardness]),
        row(say.compare.tannins, (x) => say.compare.stain[x.tannins]),
      ]),
    ],
    sections: [
      {
        title: say.compare.leaveOut(nameA),
        points: pointsIn(opening(a.avoidWhen, 200)),
      },
      {
        title: say.compare.leaveOut(nameB),
        points: pointsIn(opening(b.avoidWhen, 200)),
      },
    ],
    actions: [openRecord("materials", a), openRecord("materials", b)],
    sources: [a, b].map((item) => sourceOf({ kind: "materials", item })),
    followUps: [say.ask.material(nameA), say.ask.material(nameB), say.ask.substrate],
    about: { materials: [a.id, b.id] },
  };
}

function compareEquipment(a: Equipment, b: Equipment): Draft {
  const [nameA, nameB] = [a, b].map((e) => e.name.split(/[,(]/)[0].trim().toLowerCase());
  return {
    verdict: "info",
    headline: say.compare.dependsOn(nameA, nameB),
    sections: [[nameA, a] as const, [nameB, b] as const].map(([name, item]) => ({
      title: sentence(name),
      points: [
        reason(say.general.bestFor(item.bestFor)),
        reason(say.compare.drawback(opening(item.drawbacks, 220))),
      ],
    })),
    actions: [openRecord("equipment", a), openRecord("equipment", b)],
    sources: [a, b].map((item) => sourceOf({ kind: "equipment", item })),
    followUps: [say.ask.filter, say.ask.heater, say.ask.cost],
  };
}

/** The two sides of "sponge filter vs canister", looked up in the equipment list. */
function gearSides(c: Context): [Equipment, Equipment] | null {
  const sides = c.q.text
    .replace(/^.*\b(difference between|compare)\b/, "")
    .split(/\b(?:vs|versus|and|or|with)\b/)
    .map((side) => side.trim())
    .filter(Boolean);
  if (sides.length !== 2) return null;
  const [a, b] = sides.map((side) => {
    const wanted = side
      .split(" ")
      .filter((w) => !/^(a|an|the|is|are|better|which|what|filters?)$/.test(w));
    if (!wanted.length) return undefined;
    const middling = waterLitres(c.design);
    return c.kb.equipment
      .filter((e) =>
        wanted.every((w) => e.name.toLowerCase().replace(/-/g, " ").includes(w.replace(/s$/, ""))),
      )
      .sort((x, y) => distance(x, middling) - distance(y, middling))[0];
  });
  return a && b && a.id !== b.id ? [a, b] : null;
}

const distance = ({ forTankL: [low, high] }: Equipment, litres: number): number =>
  litres < low ? low - litres : litres > high ? litres - high : 0;

/** What each of the words means, one after the other. */
function compareWords(words: Query["terms"]): Draft {
  const [first, ...others] = words.map(({ term, definition }) =>
    say.compare.word(term, definition),
  );
  const { headline, rest } = leadWith(first);
  return {
    verdict: "info",
    headline,
    reasons: [rest, ...others.map((text) => reason(text))],
    actions: words.slice(0, 2).map((term) => openRecord("glossary", term)),
    sources: words.map((item) => sourceOf({ kind: "glossary", item })),
    followUps: words.slice(0, 2).map(({ term }) => say.ask.define(lowerName(term))),
  };
}

export function answerCompare(c: Context): Draft {
  const { q } = c;
  const species = [
    ...new Map(q.animals.map((a) => resolveAnimal(c, a).species).map((s) => [s.id, s])).values(),
  ];
  if (species.length >= 2) return compareSpecies(c, species[0], species[1]);
  const plants = [
    ...new Map(q.plants.map((p) => resolvePlant(c, p).plant).map((p) => [p.id, p])).values(),
  ];
  if (plants.length >= 2) return comparePlants(c, plants[0], plants[1]);
  if (q.materials.length >= 2) return compareMaterials(q.materials[0], q.materials[1]);
  // "GH and KH" are words to explain, however much they look like the names of test kits.
  if (q.terms.length > 1) return compareWords(q.terms);
  const gear = gearSides(c);
  return gear ? compareEquipment(...gear) : answerGeneral(c);
}

/* -------------------------------------------------------------- status */

export function answerStatus(c: Context): Draft {
  const { q, design, kb, prefs, stock, test } = c;
  const s = say.status;
  const percent = Math.round(stock.percent);
  const band = say.words.bands[stock.band];
  const issues = checkTank(design, kb, prefs);
  // Ammonia and nitrite cannot wait, whatever else is wrong.
  const isToxin = (i: Issue): number => Number(ruleOf(i) === "toxins");
  const serious = issues
    .filter((i) => i.severity !== "note")
    .sort((a, b) => isToxin(b) - isToxin(a));
  const urgent = waterFirst(c);
  const missing = untested(test);
  const openStock: AdvisorAction = {
    type: "open-page",
    page: "stock",
    label: say.actions.openStock,
  };

  const [messiest] = stock.perSpecies;
  if (messiest && MESSIEST.test(q.text))
    return {
      verdict: "info",
      headline: s.messiest(lowerPlural(c, messiest.speciesId), Math.round(messiest.share * 100)),
      reasons: [
        ...stock.perSpecies
          .slice(1, 4)
          .map((x) => reason(s.messToo(lowerPlural(c, x.speciesId), Math.round(x.share * 100)))),
      ],
      actions: [openStock],
      sources: citeArticles(kb, "choosing-tank-size", "nitrate-targets"),
      followUps: [say.ask.lowerNitrate, say.ask.stocked, say.ask.waterChange],
    };

  if (/\bbig enough for my animals\b/.test(q.text) && c.kept.length) return answerRoom(c);
  if (/\bfeel at home\b/.test(q.text) && c.kept.length) return answerMood(c);

  if (/\b(over ?stock\w*|under ?stock\w*|stocked|full|stocking|too many)\b/.test(q.text)) {
    const full = stock.percent > FULL_PERCENT;
    const top = stock.perSpecies.slice(0, 2);
    return {
      verdict: full ? "no" : "yes",
      headline: full ? s.overstocked(percent) : s.notOverstocked(percent, band),
      reasons: [
        top.length
          ? reason(
              s.biggest(
                listNames(
                  top.map((x) => s.share(lowerPlural(c, x.speciesId), Math.round(x.percent))),
                ),
              ),
            )
          : null,
        ...stock.perSpecies.flatMap((x) => (x.reason ? [reason(x.reason, "stop" as const)] : [])),
        ...serious.filter((i) => i.topic === "bioload" || i.topic === "space").map(issueReason),
        reason(full ? s.relieve : s.limit),
      ],
      actions: [openStock],
      sources: citeArticles(kb, "choosing-tank-size", "schooling-and-group-size"),
      followUps: [say.ask.whatNext, say.ask.waterChange, say.ask.filter],
    };
  }

  const [worst] = serious;
  return {
    verdict: worst?.severity === "stop" || urgent ? "no" : worst ? "maybe" : "yes",
    headline: urgent ? s.toxic : worst ? s.problems(serious.length) : s.fine,
    reasons: [
      ...serious.slice(0, 5).map(issueReason),
      ...issues
        .filter((i) => i.severity === "note")
        .slice(0, 2)
        .map(issueReason),
      design.status === "planning" || !missing.length
        ? null
        : reason(missing.length > 1 ? say.cycle.noTest : say.water.testToo(missing)),
    ],
    actions: [urgent ? planChange(c, urgent.percent) : null, openStock],
    sources: citeArticles(kb, "reading-fish-behaviour"),
    followUps: worst
      ? [say.ask.whatNext, say.ask.parameters, say.ask.tasks]
      : [say.ask.whatNext, say.ask.tasks, say.ask.waterChange],
    stocking: { before: stock.percent, after: stock.percent, band: stock.band },
  };
}

const DAY_MS = 86_400_000;
const DAYS_PER_WEEK = 7;

/** What the app knows of this tank: who lives in it, the plants and the equipment. */
export function answerContents(c: Context): Draft {
  const { design, kb, prefs, kept, now } = c;
  const s = say.contents;
  const { equipment, status, startedAt } = design;
  const animals = kept.map(({ species, count }) => countName(species, count));
  const plants = design.plants.flatMap(({ plantId, count }) => {
    const plant = kb.plantsById.get(plantId);
    return plant && count > 0 ? [lowerName(plant.name)] : [];
  });
  const days = startedAt === null ? NaN : (now.getTime() - Date.parse(startedAt)) / DAY_MS;
  const volume = fmtVolume(waterLitres(design), prefs);
  const planned = status === "planning";
  return {
    verdict: "info",
    headline: animals.length
      ? s.animals(listNames(animals, 5), volume, planned)
      : s.none(volume, planned),
    reasons: [
      reason(plants.length ? s.plants(listNames(plants, 5)) : s.noPlants),
      reason(s.filter[equipment.filterType]),
      reason(equipment.heater ? s.heater(fmtTemp(design.water.tempC, prefs)) : s.noHeater),
      planned || !(days >= DAYS_PER_WEEK) ? null : reason(s.age(Math.floor(days / DAYS_PER_WEEK))),
    ],
    actions: [
      { type: "open-page", page: "stock", label: say.actions.openStock },
      { type: "open-page", page: "setup", label: say.actions.setUp },
    ],
    followUps: [say.ask.status, say.ask.stocked, say.ask.tasks],
  };
}

/** Dull or restless animals are ill, or something in the tank is wrong. The tank tells which is likely. */
const LOOKS_LOW = /\b(sad|unhappy|miserable|depressed|down|grumpy|not happy|stressed|suffering)\b/;
const LONELY = "group-size";

/** "Are they happy in there": what the tank and its last test say, and what to look for. */
function answerMood(c: Context): Draft {
  const { q, design, kb, prefs, kept, test } = c;
  const s = say.status;
  const urgent = waterFirst(c);
  const short = (severity: "stop" | "warn"): typeof kept =>
    kept.filter(({ species }) => tankFit(design, species).shortfall === severity);
  const cramped = short("stop");
  const tight = short("warn");
  const issues = checkTank(design, kb, prefs).filter((i) => i.severity !== "note");
  const limit = nitrateTarget(design, kb);
  const nitrate = test?.nitrate ?? 0;
  const alone = issues.find((i) => ruleOf(i) === LONELY);
  const [other] = issues.filter((i) => i.topic !== "space" && i !== alone);
  const looksLow = LOOKS_LOW.test(q.typed ?? q.text);
  const wrong = urgent
    ? s.moodWater
    : cramped.length
      ? s.moodSmall(listNames(cramped.map((k) => pluralName(k.species.name))))
      : nitrate > limit
        ? s.moodOldWater
        : (alone ?? other)
          ? `${(alone ?? other).title}.`
          : tight.length
            ? s.moodTight(listNames(tight.map((k) => pluralName(k.species.name))))
            : null;
  const old = nitrate > limit ? nitrateChange(design, kb, nitrate) : null;
  const percent = urgent?.percent ?? old?.percent ?? null;
  const change = percent === null ? null : say.water.changeNow(percent, changeVolume(c, percent));
  const signs = kb.articlesById
    .get("stress-signs")
    ?.sections.find((x) => x.heading.startsWith("Signs"))?.body;
  return {
    verdict: wrong ? "maybe" : "info",
    severity: urgent ? "stop" : looksLow && wrong ? "warn" : undefined,
    headline: wrong ? (looksLow ? s.looksLow(wrong) : s.moodDoubt(wrong)) : s.moodFine,
    steps:
      wrong || looksLow
        ? [
            urgent ? reason(urgent.first) : null,
            urgent?.then ? reason(urgent.then) : null,
            urgent || !untested(test).length ? null : reason(say.health.testFirst),
            !urgent && change ? reason(change) : null,
            cramped.length
              ? reason(
                  s.moodRoom(fmtVolume(Math.max(...cramped.map((k) => k.species.minTankL)), prefs)),
                )
              : null,
          ]
        : [],
    reasons: [
      nitrate > limit ? reason(say.water.nitrate(say.water.ppm(nitrate), limit), "warn") : null,
      ...cramped.map(({ species }) =>
        reason(
          say.care.minTank(
            pluralName(species.name),
            fmtVolume(species.minTankL, prefs),
            fmtLength(species.minTankLengthCm, prefs),
          ),
          "stop",
        ),
      ),
      tight.length ? reason(say.care.oneSmallGroup, "warn") : null,
      ...[alone, other].flatMap((i) => (i && `${i.title}.` !== wrong ? [issueReason(i)] : [])),
    ],
    sections: [
      {
        title: s.moodSigns,
        points: [...(signs ?? "").matchAll(/^- (.+)$/gm)]
          .slice(0, 5)
          .map(([, text]) => point(text)),
      },
    ],
    actions: [
      percent === null ? null : planChange(c, percent),
      { type: "open-page", page: "stock", label: say.actions.openStock },
    ],
    sources: citeArticles(kb, "stress-signs", "reading-fish-behaviour"),
    followUps: [say.ask.status, say.ask.waterChange, say.ask.tasks],
  };
}

const WORST = { stop: 0, warn: 1, note: 2 } as const;

/** Whether every kind that lives here has the volume and the length it needs, or what size would be enough. */
function answerRoom(c: Context): Draft {
  const { kept, design, prefs, stock } = c;
  const s = say.care;
  const rows = kept
    .map(({ species }) => ({ species, short: tankFit(design, species).shortfall }))
    .sort(
      (a, b) =>
        WORST[a.short ?? "note"] - WORST[b.short ?? "note"] ||
        b.species.minTankL - a.species.minTankL,
    );
  const shortBy = (severity: "stop" | "warn"): string[] =>
    rows.filter((r) => r.short === severity).map((r) => pluralName(r.species.name));
  const cramped = shortBy("stop");
  // Small fish in a tank that is small for them: what Stock calls possible with care.
  const tight = shortBy("warn");
  const asksSize =
    c.q.meaning === "tank-size-for" ||
    (c.q.meaning === "upgrade" && !/\d/.test(c.q.typed ?? c.q.text));
  const most = (of: (species: Species) => number): number =>
    Math.max(...kept.map((k) => of(k.species)));
  return {
    verdict: asksSize ? "info" : cramped.length ? "no" : tight.length ? "maybe" : "yes",
    headline: asksSize
      ? s.roomNeeded(
          fmtVolume(
            most((x) => x.minTankL),
            prefs,
          ),
          fmtLength(
            most((x) => x.minTankLengthCm),
            prefs,
          ),
        )
      : cramped.length
        ? s.roomTooSmall(listNames(cramped))
        : tight.length
          ? s.bigEnoughWithCare(listNames(tight))
          : s.roomForAll,
    reasons: [
      ...rows.map(({ species, short }) =>
        reason(
          s.minTank(
            pluralName(species.name),
            fmtVolume(species.minTankL, prefs),
            fmtLength(species.minTankLengthCm, prefs),
          ),
          short === "note" ? undefined : (short ?? undefined),
        ),
      ),
      tight.length && !asksSize ? reason(s.oneSmallGroup) : null,
      reason(
        stock.percent > FULL_PERCENT
          ? say.status.overstocked(Math.round(stock.percent))
          : say.status.notOverstocked(Math.round(stock.percent), say.words.bands[stock.band]),
      ),
    ],
    actions: [{ type: "open-page", page: "stock", label: say.actions.openStock }],
    sources: [
      ...citeSpecies(...rows.map((r) => r.species)),
      ...citeArticles(c.kb, "choosing-tank-size"),
    ],
    followUps: [say.ask.stocked, say.ask.whatNext, say.ask.waterChange],
  };
}

const lowerPlural = ({ kb }: Context, id: string): string =>
  pluralName(kb.speciesById.get(id)?.name ?? id);

/* --------------------------------------------------------------- tasks */

const WEEK_DAYS = 7;

/** As many jobs as an answer can list before it reads like the plan. */
const MOST_JOBS = 6;

export function answerTasks(c: Context): Draft {
  const { design, kb, prefs, now, sample } = c;
  const s = say.tasks;
  const tasks = schedule(design, kb, { now, prefs });
  const summary = scheduleSummary(design, tasks);
  // Sorted by date already. Nobody looks after the sample tank.
  const due = sample ? [] : tasks.filter((t) => t.dueIn !== null && t.dueIn <= WEEK_DAYS);
  // Bad water comes before every routine job, and changes two of them.
  const urgent = sample ? null : waterFirst(c);
  const jobs = (
    due.length ? due : tasks.filter((t) => t.everyDays !== null && t.everyDays <= 14)
  ).filter((t) => !urgent || (t.id !== "feed" && t.id !== "water-change"));
  const shown = jobs.slice(0, MOST_JOBS);
  return {
    verdict: "info",
    headline: urgent
      ? urgent.first
      : TIME_IT_TAKES.test(c.q.text)
        ? s.time(summary.minutesPerWeek)
        : due.length
          ? s.due(due.length)
          : sample
            ? s.sample
            : design.status === "planning"
              ? s.planned
              : s.nothingDue,
    steps: urgent
      ? [
          urgent.then ? reason(urgent.then) : null,
          reason(urgent.percent === 25 ? say.water.feedLessNow : say.water.feedNothing),
          reason(say.water.retestDaily),
        ]
      : [],
    reasons: [urgent ? null : reason(summary.text)],
    sections: [
      {
        title: s.week,
        points: [
          ...shown.map((t) =>
            reason(
              s.task(t.title, t.minutes, t.frequency.toLowerCase()),
              t.overdue && !sample ? "warn" : undefined,
            ),
          ),
          jobs.length > shown.length ? reason(s.more(jobs.length - shown.length)) : null,
        ],
      },
    ],
    actions: [
      urgent ? planChange(c, urgent.percent) : null,
      sample ? { type: "open-page", page: "setup", label: say.actions.setUp } : null,
      { type: "open-page", page: "plan", label: say.actions.openPlan },
    ],
    sources: citeArticles(kb, "weekly-and-monthly-maintenance"),
    followUps: [say.ask.waterChange, say.ask.feedAll, say.ask.status],
  };
}

/* ---------------------------------------------------------------- tank */

export function answerTank(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.tank;
  const { tank } = design;
  const gross = grossLitres(tank);
  const weight = tankWeight(design, substrateOf(design, kb), kb.materialsById.get(CAP_ID));
  const filled = s.weight(fmtWeight(weight.filledKg, prefs));
  const size = s.size(
    fmtLength(tank.lengthCm, prefs),
    fmtLength(tank.widthCm, prefs),
    fmtLength(tank.heightCm, prefs),
  );
  const volume = s.volume(fmtVolume(gross, prefs), fmtVolume(waterLitres(design), prefs));
  const heavy = /\b(heavy|weigh\w*|floor|stand|desk|shelf|table)\b/.test(q.text);
  const sources: AnswerSource[] = citeArticles(
    kb,
    ...(heavy ? ["floor-load-and-stand-levelling"] : ["choosing-tank-size"]),
  );
  return {
    verdict: "info",
    headline: heavy ? filled : volume,
    reasons: heavy
      ? [
          reason(s.withStand(fmtWeight(weight.totalKg, prefs))),
          reason(s.floor[floorAdvice(gross, "timber", weight)]),
          reason(s.weightParts),
          reason(volume),
        ]
      : [reason(size), reason(filled)],
    actions: [{ type: "open-page", page: "tools", label: say.actions.openTools }],
    sources,
    followUps: [heavy ? say.ask.stocked : say.ask.weight, say.ask.heater, say.ask.filter],
  };
}
