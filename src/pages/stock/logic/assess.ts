import { stockCopy } from "../../../copy/stock";
import type { KbFacts } from "../../../data/kb";
import type { Species } from "../../../data/schema";
import { judgeAdditions } from "../../../domain/additions";
import type { Verdict } from "../../../domain/additions";
import { answerFor, livesAlone } from "../../../domain/answer";
import { keepsHarem, pairIssues, pairsThatFit, ruleOf } from "../../../domain/compatibility";
import { litresEach, mostKept, stocking, stockRows, tankFit } from "../../../domain/stocking";
import type { Issue, Preferences, Severity, TankDesign } from "../../../domain/types";
import { fmtLength, fmtRange, fmtVolume } from "../../../domain/units";

/** Whether a species suits the tank as it is: yes, with a compromise, or no. */
export type Fit = "fits" | "care" | "no";

/** What stands in the way of a species. "tank" is anything else about the tank, such as a missing lid. */
export type Obstacle = "size" | "company" | "poor-choice" | "water" | "room" | "tank";

export interface Assessment {
  species: Species;
  fit: Fit;
  /** Null when the species suits the tank. */
  obstacle: Obstacle | null;
  /** The number to add in one go: a full group, or what is missing from one. */
  group: number;
  /** How many fit before the tank is full. */
  room: number;
  /** The one thing that matters most. */
  reason: string;
}

const RANK: Record<Severity, number> = { stop: 0, warn: 1, note: 2 };
const FIT: Record<Verdict, Fit> = { yes: "fits", maybe: "care", no: "no" };
/** The rules about the water in the tank, by the value that a species wants to be different. */
const WATER_RULES = [
  { rule: /^temp-(low|high)$/, value: "tempC", quantity: "temp" },
  { rule: /^water-(soft|hard)-(gh-)?ph$/, value: "ph", quantity: "ph" },
  { rule: /^water-(soft|hard)-gh$/, value: "gh", quantity: "gh" },
] as const;
const COMPANY_TOPICS: ReadonlySet<Issue["topic"]> = new Set([
  "aggression",
  "predation",
  "nipping",
  "invertebrates",
  "group",
]);

/** Pair checks settle most of the unsuitable ones. They depend on the two species and the tank, never on the numbers kept. */
const pairCache = new WeakMap<KbFacts, Map<string, Issue | null>>();

function worstPair(
  a: Species,
  b: Species,
  design: TankDesign,
  kb: KbFacts,
  prefs: Preferences,
): Issue | null {
  let cache = pairCache.get(kb);
  if (!cache) pairCache.set(kb, (cache = new Map()));
  const { lengthCm, widthCm, heightCm } = design.tank;
  const key = [a.id, b.id, lengthCm, widthCm, heightCm, prefs.temp, prefs.length].join("|");
  let worst = cache.get(key);
  if (worst === undefined) {
    worst =
      pairIssues(a, b, design, prefs)
        .filter((i) => i.severity !== "note")
        .sort((x, y) => RANK[x.severity] - RANK[y.severity])[0] ?? null;
    cache.set(key, worst);
  }
  return worst;
}

/** Whether a second one would be attacked, however much room is left. */
export const fightsItsOwn = (
  species: Species,
  design: TankDesign,
  kb: KbFacts,
  prefs: Preferences,
): boolean => species.minGroup === 1 && worstPair(species, species, design, kb, prefs) !== null;

/** What the assessment of every species shares. */
interface Tank {
  design: TankDesign;
  kb: KbFacts;
  prefs: Preferences;
  residents: { species: Species; count: number }[];
  freeL: number;
}

function tankFor(design: TankDesign, kb: KbFacts, prefs: Preferences): Tank {
  const { capacityL, usedL } = stocking(design, kb);
  return { design, kb, prefs, residents: stockRows(design, kb), freeL: capacityL - usedL };
}

function sizeReason({ design, prefs }: Tank, species: Species): string | null {
  const { volumeOk, lengthOk, workable } = tankFit(design, species);
  const volume = fmtVolume(species.minTankL, prefs);
  const length = fmtLength(species.minTankLengthCm, prefs);
  if (workable) return null;
  if (lengthOk) return stockCopy.fit.needsVolume(volume);
  return volumeOk ? stockCopy.fit.needsLength(length) : stockCopy.fit.needsBoth(volume, length);
}

/** The first problem of a species as an obstacle and a short reason. */
function obstacleIn(
  tank: Tank,
  species: Species,
  issue: Issue,
): { obstacle: Obstacle; reason: string } {
  const rule = ruleOf(issue);
  if (rule === "not-recommended")
    return { obstacle: "poor-choice", reason: stockCopy.fit.poorChoice };
  const water = WATER_RULES.find((w) => w.rule.test(rule));
  if (water) {
    const range = fmtRange(water.quantity, species[water.value], tank.prefs);
    return { obstacle: "water", reason: stockCopy.fit.prefersWater(range) };
  }
  const size = rule === "tank-size" ? sizeReason(tank, species) : null;
  if (size) return { obstacle: "size", reason: size };
  return { obstacle: COMPANY_TOPICS.has(issue.topic) ? "company" : "tank", reason: issue.title };
}

function assessOne(tank: Tank, species: Species): Assessment {
  const { design, kb, prefs, residents, freeL } = tank;
  const kept = residents.find((r) => r.species.id === species.id)?.count ?? 0;
  const group = kept === 0 ? species.minGroup : Math.max(1, species.minGroup - kept);
  const size = sizeReason(tank, species);
  const free = Math.floor(freeL / litresEach(species, design.stockingMethod) + 1e-9);
  const room = Math.max(0, Math.min(free, mostKept(design, species) - kept));
  const answer = (fit: Fit, obstacle: Obstacle | null, reason: string): Assessment => ({
    species,
    fit,
    obstacle,
    group,
    room,
    reason,
  });
  // Nobody should add another to a fish that lives alone, so the row speaks about the one that is there.
  if (kept > 0 && livesAlone(species, design)) {
    const [worst] = answerFor(design, kb, species, 0, prefs).issues;
    const { onlyOne, onlyOneMale } = stockCopy.fit;
    if (!worst) return answer("fits", null, keepsHarem(species) ? onlyOneMale : onlyOne);
    const { obstacle, reason } = obstacleIn(tank, species, worst);
    return answer(worst.severity === "stop" ? "no" : "care", obstacle, reason);
  }
  if (size && tankFit(design, species).shortfall === "stop") return answer("no", "size", size);
  const rival = residents
    .filter((r) => r.species.id !== species.id)
    .map((r) => worstPair(species, r.species, design, kb, prefs))
    .find((issue) => issue?.severity === "stop");
  if (rival) return answer("no", "company", rival.title);

  const adding = [{ speciesId: species.id, count: group }];
  const { verdict, issues, full } = judgeAdditions(design, kb, adding, prefs);
  const [worst] = issues;
  if (worst && worst.severity !== "note" && (worst.severity === "stop" || !full)) {
    const { obstacle, reason } = obstacleIn(tank, species, worst);
    return answer(FIT[verdict], obstacle, reason);
  }
  if (full)
    return answer(
      "no",
      "room",
      room === 0 ? stockCopy.fit.full : stockCopy.fit.roomBelowGroup(room, group),
    );
  const pairs = pairsThatFit(species, design.tank);
  const most = fightsItsOwn(species, design, kb, prefs)
    ? 1
    : Math.max(pairs === null ? room : Math.min(room, pairs * 2 - kept), group);
  return answer("fits", null, stockCopy.fit.room(most));
}

export const assess = (
  species: Species,
  design: TankDesign,
  kb: KbFacts,
  prefs: Preferences,
): Assessment => assessOne(tankFor(design, kb, prefs), species);

export interface AssessJob {
  /** Works for about this long. Returns the answers once all are in, else null. */
  run(budgetMs: number): ReadonlyMap<string, Assessment> | null;
}

/** Judges the whole species list in slices, so that typing stays smooth while a changed tank is worked out. */
export function assessAll(
  design: TankDesign,
  kb: KbFacts,
  species: readonly Species[],
  prefs: Preferences,
): AssessJob {
  const tank = tankFor(design, kb, prefs);
  const done = new Map<string, Assessment>();
  let next = 0;
  return {
    run(budgetMs) {
      const end = performance.now() + budgetMs;
      while (next < species.length) {
        const s = species[next++];
        done.set(s.id, assessOne(tank, s));
        if (performance.now() >= end) break;
      }
      return next >= species.length ? done : null;
    },
  };
}
