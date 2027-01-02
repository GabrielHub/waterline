import { advisorCopy as say } from "../../copy/advisor";
import type { Kb } from "../../data/kb";
import type { Plant } from "../../data/schema";
import { words } from "../../data/names";
import { growsUnderWater } from "../../domain/planting";
import { nitrateRise } from "../../domain/chemistry";
import { checkAddition, ruleOf } from "../../domain/compatibility";
import { lawOf } from "../../domain/law";
import { listNames, lowerName, sentence } from "../../domain/names";
import type { LightLevel } from "../../domain/types";
import { fmt, fmtLength, fmtRange, fmtTemp } from "../../domain/units";
import { applyAction } from "../apply";
import {
  bareRange,
  citeArticles,
  issueReason,
  leadWith,
  opening,
  openRecord,
  reason,
  sourceOf,
} from "../context";
import type { Context, Draft } from "../context";
import { lexiconFor } from "../lexicon";
import type { Named } from "../mentions";
import { suitsWater, withinReach } from "../trial";
import type { AdvisorAction, AnswerSource, Fact, Reason } from "../types";
import type { Wishes } from "../wishes";
import { bedOf } from "./materials";

const LIGHT: Record<LightLevel, number> = { low: 0, medium: 1, high: 2 };

/** A first planting that looks like something, by how the plant grows. */
const FIRST_COUNT: Record<Plant["form"], number> = {
  rosette: 3,
  stem: 5,
  carpet: 6,
  epiphyte: 2,
  moss: 2,
  floating: 5,
  bulb: 3,
  fern: 2,
  "algae-ball": 3,
};

/** "6 monte carlo plants", "2 portions of Java moss". */
const countPlant = (p: Plant, count: number): string =>
  (p.form === "moss" ? say.plants.portions : say.plants.count)(count, lowerName(p.name));

export const citePlants = (...items: readonly Plant[]): AnswerSource[] =>
  items.map((item) => sourceOf({ kind: "plants", item }));

interface PlantFit {
  verdict: "yes" | "maybe" | "no";
  headline: string;
  problems: Reason[];
  fixes: AdvisorAction[];
  /** What the tank lacks for this plant, each as a few words: "needs high light". */
  short: string[];
}

/** What stands between a plant and this tank: light, CO2, height, water and the animals in it. */
export function plantFit(c: Context, plant: Plant, count: number): PlantFit {
  const { equipment, tank } = c.design;
  const name = lowerName(plant.name);
  const s = say.plants;
  const problems: Reason[] = [];
  const fixes: AdvisorAction[] = [];
  const short: string[] = [];

  const lack = LIGHT[plant.light] - LIGHT[equipment.lightLevel];
  if (lack > 0) {
    problems.push(
      reason(s.lightLow(s.levels[plant.light], s.levels[equipment.lightLevel]), "warn"),
    );
    short.push(s.needs.light(s.levels[plant.light]));
    fixes.push({
      type: "set-equipment",
      patch: { lightLevel: plant.light },
      label: say.actions.lightLevel(s.levels[plant.light]),
    });
  }
  if (plant.co2 === "required" && equipment.co2 !== "injected") {
    problems.push(reason(s.co2Required, "warn"));
    short.push(s.needs.co2);
    fixes.push({ type: "set-equipment", patch: { co2: "injected" }, label: say.actions.co2 });
  }
  const depth = tank.heightCm - tank.waterGapCm - c.design.scene.substrate.backCm;
  if (plant.form !== "floating" && plant.heightCm[0] > depth) {
    problems.push(
      reason(s.tooTall(fmtLength(plant.heightCm[0], c.prefs), fmtLength(depth, c.prefs)), "warn"),
    );
    short.push(s.needs.room);
  }

  const issues = checkAddition(c.design, c.kb, [{ plantId: plant.id, count }], c.prefs);
  problems.push(...issues.map(issueReason));
  const stop = issues.find((i) => i.severity === "stop");
  const eaten = issues.find((i) => ruleOf(i).startsWith("plants-") && i.severity !== "note");
  if (!suitsWater(c, plant)) short.push(s.needs.water);

  const worst = stop ?? eaten;
  if (stop || lack > 1)
    return {
      verdict: "no",
      headline: s.no(worst ? worst.title : `${sentence(name)} ${short[0]}`),
      problems,
      fixes,
      short,
    };
  if (eaten) return { verdict: "maybe", headline: `${eaten.title}.`, problems, fixes, short };
  if (short.length)
    return { verdict: "maybe", headline: s.maybe(name, listNames(short)), problems, fixes, short };
  return { verdict: "yes", headline: s.yes(name), problems, fixes, short };
}

const plantFacts = (c: Context, p: Plant): Fact[] => [
  { label: say.facts.height, value: fmtRange("length", p.heightCm, c.prefs) },
  { label: say.facts.light, value: sentence(say.plants.levels[p.light]) },
  { label: say.facts.co2, value: say.words.co2[p.co2] },
  { label: say.facts.temperature, value: fmtRange("temp", p.tempC, c.prefs) },
  { label: say.facts.ph, value: bareRange(p.ph, c) },
  { label: say.facts.gh, value: fmtRange("gh", p.gh, c.prefs) },
  { label: say.facts.difficulty, value: say.words.difficulty[p.difficulty] },
  { label: say.facts.price, value: fmtRange("money", p.priceUsd, c.prefs) },
];

const isEpiphyte = (p: Plant): boolean =>
  p.form === "epiphyte" || (p.placement.includes("hardscape") && p.feeding === "water-column");

const placeFor = (p: Plant): Plant["placement"][number] =>
  p.form === "floating" ? "floating" : isEpiphyte(p) ? "hardscape" : p.placement[0];

const rootsReason = (c: Context, p: Plant): Reason | null => {
  if (!p.richSubstrate) return null;
  const bed = bedOf(c);
  const name = lowerName(bed?.name ?? say.words.substrate);
  return reason(bed?.nutrientRich ? say.plants.rich(name) : say.plants.tabs(name));
};

const lightReason = (c: Context, p: Plant): Reason | null => {
  const have = c.design.equipment.lightLevel;
  if (LIGHT[have] < LIGHT[p.light]) return null;
  const { levels, lightOk, lightStrong } = say.plants;
  return reason(
    have === "high" && p.growth === "slow" ? lightStrong : lightOk(levels[p.light], levels[have]),
  );
};

const co2Reason = (p: Plant): Reason | null =>
  p.co2 === "required"
    ? null
    : reason(p.co2 === "helpful" ? say.plants.co2Helpful : say.plants.co2None);

/** The plants a bare kind covers: "salvinia", "moss", "java fern". */
export function membersOfPlant(kb: Pick<Kb, "plants">, kind: string): Plant[] {
  const wanted = kind.split(" ");
  return kb.plants.filter((p) => {
    if (!growsUnderWater(p)) return false;
    const own = new Set([...words(p.name), ...words(p.form), ...words(p.scientific).slice(0, 1)]);
    return wanted.every((w) => own.has(w));
  });
}

/** The plant a mention stands for. A bare kind means the easiest member that this tank can grow. */
export function resolvePlant(c: Context, named: Named<Plant>): { plant: Plant; others: Plant[] } {
  if (!named.generic) return { plant: named.item, others: [] };
  const members = membersOfPlant(c.kb, named.text);
  const kept = members.filter((p) => c.design.plants.some((d) => d.plantId === p.id));
  const ranked = [...members].sort((a, b) => plantRank(c, b) - plantRank(c, a));
  const plant = kept[0] ?? ranked[0] ?? named.item;
  return { plant, others: ranked.filter((p) => p.id !== plant.id).slice(0, 3) };
}

/** Easy, cheap plants that suit the light, CO2 and water of this tank come first. */
function plantRank(c: Context, p: Plant): number {
  const { equipment } = c.design;
  let score = { easy: 3, moderate: 1.5, advanced: 0 }[p.difficulty];
  score -= 0.5 * Math.log2((p.priceUsd[0] + p.priceUsd[1]) / 2 + 1);
  score += Math.min(1, p.aliases.length * 0.2) + { high: 0.5, medium: 0, low: -1 }[p.confidence];
  score -= 3 * Math.max(0, LIGHT[p.light] - LIGHT[equipment.lightLevel]);
  if (equipment.lightLevel === "high" && p.growth === "slow") score -= 0.5;
  if (p.co2 === "required" && equipment.co2 !== "injected") score -= 3;
  if (!suitsWater(c, p)) score -= 3;
  if (lexiconFor(c.kb).pests.has(p.id)) score -= 3;
  return score;
}

/** Plants that shops sell for tanks and that die in them. Never one to add, always one to put in its place. */
function answerHousePlant(c: Context, plant: Plant): Draft {
  const { kb } = c;
  const s = say.plants;
  const name = lowerName(plant.name);
  const others = (plant.instead ?? []).flatMap((id) => kb.plantsById.get(id) ?? []);
  // A plant that some places ban is no first suggestion.
  const best = others.find(
    (p) => lawOf(p).length === 0 && plantFit(c, p, FIRST_COUNT[p.form]).verdict === "yes",
  );
  const count = best ? FIRST_COUNT[best.form] : 0;
  return {
    verdict: plant.underwater === "no" ? "no" : "maybe",
    headline: plant.underwater === "no" ? s.drowns(name) : s.rootsOnly(name),
    reasons: [
      reason(opening(plant.care, 260)),
      others.length ? reason(s.liveUnder(listNames(others.map((p) => lowerName(p.name))))) : null,
    ],
    actions: [
      best
        ? {
            type: "add-plant",
            plantId: best.id,
            count,
            label: say.actions.add(countPlant(best, count)),
          }
        : null,
      openRecord("plants", plant),
    ],
    sources: [
      ...citePlants(plant, ...others),
      ...citeArticles(kb, "shop-plants-that-are-not-water-plants"),
    ],
    followUps: [
      ...others.slice(0, 2).map((p) => say.ask.plant(lowerName(p.name))),
      say.ask.whatPlants,
    ],
    about: { plants: [{ id: plant.id, count: null }] },
  };
}

/** "Will java fern grow here?", "where should I plant it?", "does it need soil?" */
export function answerPlant(c: Context): Draft {
  const { q } = c;
  const [named] = q.plants;
  const { plant, others } = resolvePlant(c, named);
  if (!growsUnderWater(plant)) return answerHousePlant(c, plant);
  const name = lowerName(plant.name);
  const count = named.count ?? FIRST_COUNT[plant.form];
  const fit = plantFit(c, plant, count);
  const s = say.plants;
  const { water } = c.design;
  const place = placeFor(plant);

  const base: Omit<Draft, "verdict" | "headline" | "reasons"> = {
    actions: [
      fit.verdict === "no"
        ? null
        : {
            type: "add-plant",
            plantId: plant.id,
            count,
            label: say.actions.add(countPlant(plant, count)),
          },
      ...fit.fixes,
      openRecord("plants", plant),
    ],
    facts: plantFacts(c, plant),
    sources: citePlants(plant),
    followUps: [say.ask.wherePlant(name), say.ask.whatPlants, say.ask.light],
    choices: others.length
      ? others.map((p) => ({
          label: sentence(lowerName(p.name)),
          question: say.ask.plant(lowerName(p.name)),
        }))
      : undefined,
    about: { plants: [{ id: plant.id, count }] },
  };
  const care = reason(opening(plant.care, 260));
  // The care text of a plant that grows on wood or rock often begins with how to fix it there.
  const saysHow =
    place === "hardscape" && /\b(tie|attach|anchor|glue|fix|wedge)\b/i.test(care.text);

  // It is in the tank and does badly, so more of it is no help.
  if (/\b(wont|not|isnt|doesnt) (\w+ ){0,3}(carpet|grow|spread|root)\w*\b/.test(q.text)) {
    const { headline, rest } = leadWith(plant.care);
    return {
      ...base,
      verdict: "info",
      headline: fit.short.length ? s.failing(name, listNames(fit.short)) : headline,
      reasons: [
        ...fit.problems,
        ...(fit.short.length ? [care] : [rest]),
        rootsReason(c, plant),
        lightReason(c, plant),
        co2Reason(plant),
      ],
      actions: [...fit.fixes, openRecord("plants", plant)],
    };
  }

  if (/\b(trim|prune|cut back|thin out|spread|propagate|multiply|split)\b/.test(q.text)) {
    return { ...base, verdict: "info", headline: opening(plant.propagation), reasons: [care] };
  }
  if (/\b(where|how do i plant|how (should|to) (i )?plant|placement|front|back)\b/.test(q.text))
    return {
      ...base,
      verdict: "info",
      headline: s.where[place](name),
      reasons: [
        reason(s.size(fmtRange("length", plant.heightCm, c.prefs), s.growth[plant.growth])),
        care,
        rootsReason(c, plant),
        reason(opening(plant.propagation)),
        ...fit.problems,
      ],
      followUps: [say.ask.plant(name), say.ask.whatPlants, say.ask.light],
    };
  if (/\bneed\b.*\b(soil|substrate|sand|gravel|root tabs?|fertilis\w*)\b/.test(q.text))
    return {
      ...base,
      verdict: plant.richSubstrate ? "yes" : "no",
      headline: plant.richSubstrate ? s.needSoil(name) : s.needNoSoil(name),
      reasons: [reason(s.feedsBy[plant.feeding]), rootsReason(c, plant), care],
    };
  if (/\bco2\b/.test(q.text))
    return {
      ...base,
      verdict: plant.co2 === "required" ? "yes" : "no",
      headline: plant.co2 === "required" ? s.needCo2(name) : s.needNoCo2(name),
      reasons: [co2Reason(plant), ...fit.problems, lightReason(c, plant), care],
    };

  return {
    ...base,
    verdict: fit.verdict,
    headline: fit.headline,
    reasons: [
      ...fit.problems,
      lightReason(c, plant),
      suitsWater(c, plant)
        ? reason(
            s.water(
              say.animals.waterValues(
                fmtTemp(water.tempC, c.prefs),
                fmt("ph", water.ph, c.prefs),
                fmt("gh", water.gh, c.prefs),
              ),
            ),
          )
        : null,
      rootsReason(c, plant),
      saysHow ? null : reason(s.where[place](name)),
      plant.nutrientUptake >= 4
        ? reason(s.uptake)
        : plant.co2 === "helpful"
          ? co2Reason(plant)
          : null,
      care,
    ],
  };
}

/** "What if I take out the vallisneria?" */
export function answerRemovePlant(c: Context): Draft {
  const { plant } = resolvePlant(c, c.q.plants[0]);
  const name = lowerName(plant.name);
  const has = c.design.plants.find((p) => p.plantId === plant.id)?.count ?? 0;
  const s = say.plants;
  if (has === 0)
    return {
      verdict: "info",
      headline: s.notHere(name),
      sources: citePlants(plant),
      followUps: [say.ask.plant(name), say.ask.whatPlants],
    };
  const count = Math.min(c.q.plants[0].count ?? has, has);
  const after = {
    ...c.design,
    ...applyAction(c.design, { type: "remove-plant", plantId: plant.id, count }),
  };
  const weekly = (d: typeof after): string => (nitrateRise(d, c.kb) * 7).toFixed(1);
  const [before, then] = [weekly(c.design), weekly(after)];
  return {
    verdict: "info",
    headline: s.removed(name),
    reasons: [reason(before === then ? s.removedSame : s.removedNitrate(before, then))],
    actions: [
      {
        type: "remove-plant",
        plantId: plant.id,
        count,
        label: say.actions.remove(countPlant(plant, count)),
      },
    ],
    sources: citePlants(plant),
    followUps: [say.ask.whatPlants, say.ask.floating, say.ask.waterChange],
  };
}

function grows(c: Context, p: Plant, w: Wishes): boolean {
  if (!growsUnderWater(p)) return false;
  const { equipment } = c.design;
  const light = w.lowLight ? "low" : equipment.lightLevel;
  if (LIGHT[p.light] > LIGHT[light]) return false;
  if (p.co2 === "required" && (w.lowLight || equipment.co2 !== "injected")) return false;
  if (!suitsWater(c, p) || !withinReach(c, p.difficulty)) return false;
  if (w.placement && !p.placement.includes(w.placement)) return false;
  if (w.form && p.form !== w.form) return false;
  if (w.easy && p.difficulty !== "easy") return false;
  if (w.fast && p.nutrientUptake < 4) return false;
  if (w.size === "small" && p.heightCm[1] > 15) return false;
  if (w.size === "large" && p.heightCm[1] < 30) return false;
  if (w.tough && !p.toughAgainstFish) return false;
  if (w.maxUsd !== undefined && p.priceUsd[1] > w.maxUsd) return false;
  if (w.colour === "red" && p.colour !== "red" && p.colour !== "bronze") return false;
  return !c.design.plants.some((d) => d.plantId === p.id && d.count > 0);
}

/** "Which carpet plants would work?" */
export function answerSuggestPlants(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.plants;
  const { equipment } = design;
  const picks: Plant[] = [];
  const forms = new Set<string>();
  const variety = !q.wishes.form && !q.wishes.placement;
  const ranked = kb.plants
    .filter((p) => grows(c, p, q.wishes))
    .sort((a, b) => plantRank(c, b) - plantRank(c, a) || a.id.localeCompare(b.id));
  for (const p of ranked) {
    if (picks.length >= 4) break;
    if (variety && forms.has(p.form)) continue;
    const [worst] = checkAddition(
      design,
      kb,
      [{ plantId: p.id, count: FIRST_COUNT[p.form] }],
      prefs,
    );
    if (worst && worst.severity !== "note") continue;
    picks.push(p);
    forms.add(p.form);
  }
  const co2 = equipment.co2 === "injected";
  const light = s.levels[equipment.lightLevel];
  if (!picks.length)
    return {
      verdict: "no",
      headline: s.none,
      reasons: [reason(s.noneLight(light))],
      actions: [{ type: "open-page", page: "library", label: say.actions.openPlants }],
      sources: citeArticles(kb, "low-tech-planted-tank", "co2-and-drop-checkers"),
      followUps: [say.ask.whatPlants, say.ask.floating, say.ask.co2],
    };

  const grazed = design.livestock.some(
    (l) => l.count > 0 && kb.speciesById.get(l.speciesId)?.plantSafe !== "yes",
  );
  const describe = (p: Plant): string => {
    const t = s.traits;
    const traits = [
      t.light(s.levels[p.light]),
      p.co2 === "not-needed" ? t.noCo2 : co2 ? t.co2 : null,
      p.form === "floating" ? null : t.height(fmtRange("length", p.heightCm, prefs)),
      p.nutrientUptake >= 4 ? t.fast : p.growth === "slow" ? t.slow : null,
      (grazed || q.wishes.tough) && p.toughAgainstFish ? t.tough : null,
    ].filter((x) => x !== null);
    return s.pick({
      name: lowerName(p.name),
      traits: listNames(traits, 6),
      price: fmtRange("money", p.priceUsd, prefs),
    });
  };
  const [first] = picks;
  return {
    verdict: "info",
    headline: s.suggest(listNames(picks.slice(0, 3).map((p) => lowerName(p.name)))),
    reasons: [...picks.map((p) => reason(describe(p))), reason(s.basis(light, co2))],
    actions: picks.slice(0, 3).map((p) => ({
      type: "add-plant",
      plantId: p.id,
      count: FIRST_COUNT[p.form],
      label: say.actions.add(countPlant(p, FIRST_COUNT[p.form])),
    })),
    sources: [
      ...citePlants(...picks),
      ...citeArticles(kb, co2 ? "high-tech-planted-tank" : "low-tech-planted-tank"),
    ],
    followUps: [say.ask.wherePlant(lowerName(first.name)), say.ask.floating, say.ask.light],
    about: { plants: [{ id: first.id, count: FIRST_COUNT[first.form] }] },
  };
}
