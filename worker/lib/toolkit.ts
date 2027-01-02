import { findPassages, findProblems } from "../../src/advisor/retrieve";
import type { Kb } from "../../src/data/kb";
import type { Plant, Species } from "../../src/data/schema";
import { budget } from "../../src/domain/budget";
import {
  adviceFrom,
  forecast,
  nitrateRise,
  plannedWaterChange,
  summarise,
} from "../../src/domain/chemistry";
import { judgeAdditions, verdictToday } from "../../src/domain/additions";
import { checkTank, withAdditions } from "../../src/domain/compatibility";
import type { Addition } from "../../src/domain/compatibility";
import { stocking } from "../../src/domain/stocking";
import type { StockingResult } from "../../src/domain/stocking";
import type { Issue, Livestock, Preferences, TankDesign } from "../../src/domain/types";
import { fmtLength, fmtRange, fmtVolume } from "../../src/domain/units";
import { TOOLS } from "./tools";
import type { ToolInput, ToolName } from "./tools";

/** Runs a tool with the same rules, models and records as the app. */

export interface Desk {
  design: TankDesign;
  prefs: Preferences;
}

interface Bench extends Desk {
  kb: Kb;
}

export interface Finding {
  /** JSON for Claude to read. */
  text: string;
  /** The records in it, as "species/betta". Only these can be named as sources. */
  records: string[];
}

const finding = (result: unknown, records: readonly string[]): Finding => ({
  text: JSON.stringify(result),
  records: [...new Set(records)],
});

const round = (value: number, digits = 1): number => Number(value.toFixed(digits));

const speciesOf = (kb: Kb, name: string): Species | undefined =>
  kb.speciesById.get(name) ?? kb.findSpecies(name)?.item;
const plantOf = (kb: Kb, name: string): Plant | undefined =>
  kb.plantsById.get(name) ?? kb.findPlant(name)?.item;

const issueText = ({ severity, title, detail, fix }: Issue) => ({ severity, title, detail, fix });

const level = ({ percent, band }: StockingResult) => ({ percent: Math.round(percent), band });

function speciesSheet(s: Species, prefs: Preferences) {
  return {
    record: `species/${s.id}`,
    name: s.name,
    scientific: s.scientific,
    alsoCalled: s.aliases.slice(0, 6),
    kind: s.kind,
    origin: s.origin,
    adultSize: fmtLength(s.sizeCm, prefs),
    smallestTank: `${fmtVolume(s.minTankL, prefs)}, ${fmtLength(s.minTankLengthCm, prefs)} long`,
    temperature: fmtRange("temp", s.tempC, prefs),
    ph: fmtRange("ph", s.ph, prefs),
    generalHardness: fmtRange("gh", s.gh, prefs),
    smallestGroup: s.minGroup,
    groups: s.groupNote,
    swimsAt: s.levels,
    temperament: s.temperament,
    difficulty: s.difficulty,
    flow: s.flow,
    diet: s.diet,
    foods: s.foods,
    plantSafe: s.plantSafe,
    shrimpSafe: s.shrimpSafe,
    traits: s.flags,
    livesYears: s.lifespanYears,
    priceUsdEach: s.priceUsd,
    company: s.compatibility,
    care: s.care,
    sexing: s.sexing,
    breeding: s.breeding,
    breedingMethod: s.breedingMethod,
    breedingNote: s.breedingNote,
    soldAt: s.soldAt,
    confidence: s.confidence,
  };
}

function plantSheet(p: Plant, prefs: Preferences) {
  return {
    record: `plants/${p.id}`,
    name: p.name,
    scientific: p.scientific,
    form: p.form,
    placement: p.placement,
    light: p.light,
    co2: p.co2,
    growth: p.growth,
    difficulty: p.difficulty,
    height: fmtRange("length", p.heightCm, prefs),
    temperature: fmtRange("temp", p.tempC, prefs),
    ph: fmtRange("ph", p.ph, prefs),
    generalHardness: fmtRange("gh", p.gh, prefs),
    livesUnderWater: p.underwater ?? "yes",
    growInstead: p.instead,
    feedsFrom: p.feeding,
    needsRichSubstrate: p.richSubstrate,
    survivesPlantEaters: p.toughAgainstFish,
    propagation: p.propagation,
    care: p.care,
    problems: p.problems,
    priceUsdEach: p.priceUsd,
    confidence: p.confidence,
  };
}

/** Splits names into the animals the library knows and those it does not. */
function pickAnimals(
  kb: Kb,
  wanted: readonly { id: string; count: number }[],
): { rows: (Livestock & { species: Species })[]; unknown: string[] } {
  const rows: (Livestock & { species: Species })[] = [];
  const unknown: string[] = [];
  for (const { id, count } of wanted) {
    const species = speciesOf(kb, id);
    if (species) rows.push({ speciesId: species.id, count, species });
    else unknown.push(id);
  }
  return { rows, unknown };
}

const stockOnly = ({ speciesId, count }: Livestock): Livestock => ({ speciesId, count });

function tryAddition(input: ToolInput<"check_addition">, { design, kb, prefs }: Bench): Finding {
  const { rows, unknown } = pickAnimals(kb, input.animals);
  const plants = input.plants.flatMap(({ id, count }) => {
    const plant = plantOf(kb, id);
    if (!plant) unknown.push(id);
    return plant ? [{ plant, count }] : [];
  });
  const additions: Addition[] = [
    ...rows.map(stockOnly),
    ...plants.map(({ plant, count }) => ({ plantId: plant.id, count })),
  ];
  const judged = judgeAdditions(design, kb, additions, prefs);
  const after = stocking(judged.after, kb, prefs);
  return finding(
    {
      verdict: verdictToday(judged),
      added: [
        ...rows.map(({ species, count }) => ({
          record: `species/${species.id}`,
          name: species.name,
          count,
          tankBigEnough: after.perSpecies.find((s) => s.speciesId === species.id)?.fits ?? true,
          smallestGroup: species.minGroup,
          restrictedInSomePlaces: species.flags.includes("invasive-regulated"),
        })),
        ...plants.map(({ plant, count }) => ({
          record: `plants/${plant.id}`,
          name: plant.name,
          count,
        })),
      ],
      notInLibrary: unknown,
      tankStatus: design.status,
      stockingBefore: level(stocking(design, kb, prefs)),
      stockingAfter: level(after),
      problems: [...(judged.water ? [judged.water] : []), ...judged.issues].map(issueText),
    },
    [
      ...rows.map(({ speciesId }) => `species/${speciesId}`),
      ...plants.map(({ plant }) => `plants/${plant.id}`),
    ],
  );
}

function readStocking(_: ToolInput<"stocking_level">, { design, kb, prefs }: Bench): Finding {
  const stock = stocking(design, kb, prefs);
  return finding(
    {
      ...level(stock),
      species: stock.perSpecies.map((s) => ({
        record: `species/${s.speciesId}`,
        name: s.name,
        count: s.count,
        percent: round(s.percent),
        roomForMore: s.headroom,
        ...(s.reason ? { tooSmall: s.reason } : {}),
      })),
      problems: checkTank(design, kb, prefs).map(issueText),
    },
    stock.perSpecies.map((s) => `species/${s.speciesId}`),
  );
}

/** Below this a health problem has little to do with the query. */
const RELATED = 0.35;

function searchLibrary({ query }: ToolInput<"search_knowledge">, { kb }: Bench): Finding {
  const articles = findPassages(kb, query, { limit: 3, points: 5 }).map(
    ({ article, heading, points }) => ({
      record: `articles/${article.id}`,
      title: article.title,
      section: heading,
      text: points.join(" "),
    }),
  );
  const problems = findProblems(kb, query, 3)
    .filter(({ score }) => score >= RELATED)
    .map(({ problem }) => ({
      record: `problems/${problem.id}`,
      title: problem.name,
      signs: problem.signs,
      urgency: problem.urgency,
      firstSteps: problem.firstSteps,
    }));
  const others = kb
    .search(query, ["species", "plants", "materials", "equipment", "products", "glossary"], 6)
    .map((hit) => ({
      record: `${hit.kind}/${hit.id}`,
      title: hit.title,
      text:
        hit.kind === "glossary"
          ? hit.item.definition
          : hit.kind === "materials"
            ? `${hit.item.bestFor} ${hit.item.avoidWhen}`
            : hit.kind === "equipment"
              ? hit.item.summary
              : hit.kind === "products"
                ? `${hit.item.summary} ${hit.item.goodFor} ${hit.item.watchOut}`
                : hit.item.care,
    }));
  const results = [...articles, ...problems, ...others];
  return finding(
    { results },
    results.map((r) => r.record),
  );
}

const missing = (name: string): Finding => finding({ notInLibrary: name }, []);

function readSpecies({ id }: ToolInput<"get_species">, { kb, prefs }: Bench): Finding {
  const species = speciesOf(kb, id);
  return species ? finding(speciesSheet(species, prefs), [`species/${species.id}`]) : missing(id);
}

function readPlant({ id }: ToolInput<"get_plant">, { kb, prefs }: Bench): Finding {
  const plant = plantOf(kb, id);
  return plant ? finding(plantSheet(plant, prefs), [`plants/${plant.id}`]) : missing(id);
}

function readRecord({ record }: ToolInput<"get_record">, { kb }: Bench): Finding {
  const [kind, id] = record.split("/") as [
    "materials" | "equipment" | "products" | "problems" | "articles" | "glossary",
    string,
  ];
  const item = kb.get(kind, id);
  if (!item) return missing(record);
  const { sources: _, ...text } = "sources" in item ? item : { ...item, sources: [] };
  return finding({ record, ...text }, [record]);
}

function forecastWater(
  { days, animals, waterChange }: ToolInput<"forecast_water">,
  { design, kb }: Bench,
): Finding {
  const { rows, unknown } = pickAnimals(kb, animals);
  const tank = withAdditions(design, rows.map(stockOnly));
  const points = forecast(tank, kb, { days, ...(waterChange ? { waterChange } : {}) });
  const summary = summarise(points);
  return finding(
    {
      days,
      tankStatus: design.status,
      notInLibrary: unknown,
      ammoniaPeakPpm: round(summary.ammoniaPeak, 2),
      nitritePeakPpm: round(summary.nitritePeak, 2),
      daysWithAmmonia: summary.ammoniaDays,
      daysWithNitrite: summary.nitriteDays,
      nitrateAtTheEndPpm: Math.round(summary.nitrate),
      nitrateRisePerWeekPpm: round(nitrateRise(tank, kb) * 7),
      phAtTheEnd: round(summary.ph),
      lowestOxygenPpm: round(summary.oxygen),
      waterChange: waterChange ?? plannedWaterChange(tank, kb),
      events: adviceFrom(points, { startedAt: design.startedAt })
        .slice(0, 8)
        .map(({ day, tone, text, action }) => ({ day, tone, text, action })),
    },
    rows.map(({ speciesId }) => `species/${speciesId}`),
  );
}

function readBudget(_: ToolInput<"budget">, { design, kb, prefs }: Bench): Finding {
  const costs = budget(design, kb, { ...design.costs, prefs });
  const line = ({ label, detail, low, high, owned }: (typeof costs.oneOff)[number]) => ({
    label,
    detail,
    usd: [Math.round(low), Math.round(high)],
    ...(owned ? { alreadyOwned: true } : {}),
  });
  return finding(
    {
      setup: costs.setup.text,
      running: costs.running.text,
      largestItems: costs.oneOff
        .toSorted((a, b) => b.high - a.high)
        .slice(0, 8)
        .map(line),
      eachMonth: costs.monthly.map(line),
      swaps: costs.swaps.slice(0, 4).map(({ title, why }) => ({ title, why })),
    },
    [],
  );
}

const RUN: { [K in ToolName]: (input: ToolInput<K>, bench: Bench) => Finding } = {
  check_addition: tryAddition,
  stocking_level: readStocking,
  search_knowledge: searchLibrary,
  get_species: readSpecies,
  get_plant: readPlant,
  get_record: readRecord,
  forecast_water: forecastWater,
  budget: readBudget,
};

/** Checks the input against the tool's schema, then runs it. */
export function runTool<K extends ToolName>(name: K, input: unknown, bench: Bench): Finding {
  return RUN[name](TOOLS[name].input.parse(input) as ToolInput<K>, bench);
}
