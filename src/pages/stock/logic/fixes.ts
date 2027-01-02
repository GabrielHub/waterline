import { stockCopy } from "../../../copy/stock";
import type { KbFacts } from "../../../data/kb";
import type { Material, Species } from "../../../data/schema";
import { checkTank, pairsThatFit, parameterWindow, ruleOf } from "../../../domain/compatibility";
import { countName, lowerName, pluralName } from "../../../domain/names";
import { animalsInside, notReady } from "../../../domain/readings";
import { headroom, litresEach, stocking } from "../../../domain/stocking";
import { sortIssues } from "../../../domain/toFix";
import type { Issue, Livestock, Preferences, TankDesign } from "../../../domain/types";
import { fmtTemp } from "../../../domain/units";

export interface Fix {
  id: string;
  /** Says exactly what the button does. */
  label: string;
  /** Shown once it is done, beside an undo button. */
  done: string;
  patch: Partial<TankDesign>;
  /** The button is the whole of the advice, so the advice need not be shown above it. */
  isAdvice?: boolean;
}

const say = stockCopy.fixes;
/** Advice about handling and buying. Nothing in the plan can change it. */
const NO_FIX = new Set([
  "medicine",
  "spines",
  "electric",
  "legal",
  "male-ratio",
  "not-cycled",
  "cycle-plan",
  "toxins",
  "reading-tempC",
  "reading-nitrate",
  "reading-kh",
  "level-crowding",
  "shrimp-risk",
  "nipping-slow",
  "outfed",
  "wood-eaters",
  "cover",
  "soil-hard-water",
  "plant-water",
  "plants-dug",
  "temp-narrow",
  "rock-soft-fish",
  "wood-hard-fish",
  "brackish",
]);
const FULL_PERCENT = 100;

const withCount = (rows: readonly Livestock[], id: string, count: number): Livestock[] =>
  rows.flatMap((l) => (l.speciesId === id ? (count > 0 ? [{ ...l, count }] : []) : [l]));

export interface Setting {
  design: TankDesign;
  kb: KbFacts;
  prefs: Preferences;
}

const countOf = (design: TankDesign, id: string): number =>
  design.livestock.find((l) => l.speciesId === id)?.count ?? 0;

function setCount({ design }: Setting, species: Species, count: number): Fix {
  const now = countOf(design, species.id);
  const change = Math.abs(count - now);
  const animals = countName(species, change);
  const whole = now === 1 ? lowerName(species.name) : pluralName(species.name);
  const words =
    count > now
      ? say.add(animals)
      : // Animals in the water leave the tank first and the list after that.
        animalsInside(design) === "yes"
        ? say.rehomed(count === 0 ? `the ${whole}` : animals)
        : count === 0
          ? (now === 1 ? say.removeOne : say.removeAll)(whole)
          : say.remove(animals);
  return {
    id: `count:${species.id}:${count}`,
    ...words,
    patch: { livestock: withCount(design.livestock, species.id, count) },
  };
}

/** Fine, rounded and inert: the bed that suits animals that dig and sift. */
function kindSand(kb: KbFacts): Material | undefined {
  return [...kb.materialsById.values()]
    .filter(
      (m) =>
        m.type === "substrate" &&
        m.ph === "neutral" &&
        m.hardness === "neutral" &&
        m.safeForBottomDwellers === "yes" &&
        (m.grainMm?.[0] ?? 0) >= 0.3 &&
        (m.grainMm?.[1] ?? 9) <= 1.6,
    )
    .sort((a, b) => a.priceUsdPerKg[0] - b.priceUsdPerKg[0])[0];
}

function toSand({ design, kb }: Setting): Fix[] {
  const sand = kindSand(kb);
  if (!sand || sand.id === design.substrateId) return [];
  const { scene } = design;
  return [
    {
      id: "sand",
      ...say.sand(lowerName(sand.name)),
      patch: {
        substrateId: sand.id,
        scene: { ...scene, substrate: { ...scene.substrate, asset: "natural-sand" } },
      },
    },
  ];
}

const equip = (
  { design }: Setting,
  id: string,
  words: { label: string; done: string },
  change: Partial<TankDesign["equipment"]>,
): Fix => ({ id, ...words, patch: { equipment: { ...design.equipment, ...change } } });

/** A whole or half degree that suits everyone in the tank. */
export function sharedTemperature(design: TankDesign, kb: KbFacts): number | null {
  const range = parameterWindow({ ...design, plants: [] }, kb).tempC;
  if (!range?.overlaps) return null;
  const { tempC } = design.water;
  if (tempC >= range.low && tempC <= range.high) return tempC;
  const middle = Math.round((range.low + range.high) / 2);
  return middle >= range.low && middle <= range.high ? middle : (range.low + range.high) / 2;
}

/** Without a heater there is nothing to set, so the words speak of the plan. */
export function temperatureFix({ design, kb, prefs }: Setting): Fix | null {
  const tempC = sharedTemperature(design, kb);
  if (tempC === null || tempC === design.water.tempC) return null;
  const words = design.equipment.heater ? say.heaterTo : say.temperatureTo;
  return {
    id: "temperature",
    ...words(fmtTemp(tempC, prefs)),
    patch: { water: { ...design.water, tempC } },
  };
}

/** Full groups for every species in the issue, as long as the tank has room and the last test was safe. */
function fillGroups(setting: Setting, species: readonly Species[]): Fix[] {
  const { design, kb } = setting;
  const hasRoom = species.every(
    (s) => headroom(design, kb, s) >= s.minGroup - countOf(design, s.id),
  );
  const wait = notReady(design, kb);
  if (!hasRoom || (wait && wait !== "cycling")) return [];
  return species.map((s) => ({
    ...setCount(setting, s, s.minGroup),
    isAdvice: species.length === 1,
  }));
}

/** Fewer of the species that uses the most room, but never less than a full group. */
function thinOut(setting: Setting): Fix[] {
  const { design, kb } = setting;
  const { usedL, capacityL, perSpecies, method } = stocking(design, kb);
  const excess = usedL - (capacityL * FULL_PERCENT) / 100;
  return perSpecies.slice(0, 2).flatMap(({ speciesId, count }) => {
    const species = kb.speciesById.get(speciesId);
    if (!species) return [];
    const target = count - Math.ceil(excess / litresEach(species, method) - 1e-9);
    return [setCount(setting, species, target >= species.minGroup ? target : 0)];
  });
}

const STRONGER = { standard: "heavy", heavy: "very-heavy", "very-heavy": null } as const;

function candidates(setting: Setting, issue: Issue): Fix[] {
  const { design, kb } = setting;
  const species = issue.speciesIds.flatMap((id) => kb.speciesById.get(id) ?? []);
  const { heightCm } = design.tank;
  switch (ruleOf(issue)) {
    case "group-size":
      return fillGroups(setting, species);
    case "conspecific":
    case "one-male":
      return species.map((s) => setCount(setting, s, 1));
    case "pair-room":
      return species.map((s) => setCount(setting, s, 2 * (pairsThatFit(s, design.tank) ?? 1)));
    case "bioload": {
      const stronger = STRONGER[design.equipment.filterStrength];
      return [
        ...thinOut(setting),
        ...(stronger
          ? [equip(setting, "filter", say.strongerFilter, { filterStrength: stronger })]
          : []),
      ];
    }
    case "temp-low":
    case "temp-high": {
      const fix = temperatureFix(setting);
      return fix ? [fix] : [];
    }
    case "no-heater":
      return [equip(setting, "heater", say.heater, { heater: true })];
    case "no-filter":
      return [
        equip(setting, "sponge", say.sponge, { filterType: "sponge", turnover: 5, airStone: true }),
      ];
    case "oxygen":
      return [equip(setting, "air", say.airStone, { airStone: true })];
    case "flow-weak":
      return [equip(setting, "flow-up", say.moreFlow(8), { turnover: 8 })];
    case "flow-strong":
      return [equip(setting, "flow-down", say.lessFlow(5), { turnover: 5 })];
    case "jumpers":
      return [{ id: "lid", ...say.lid, patch: { tank: { ...design.tank, lid: true } } }];
    case "substrate-grain":
    case "soil-hard-fish":
      return toSand(setting);
    case "substrate-depth": {
      const { scene } = design;
      const depth = Math.min(5, heightCm / 4);
      return [
        {
          id: "deeper",
          ...say.deeperBed,
          patch: {
            scene: {
              ...scene,
              substrate: {
                ...scene.substrate,
                frontCm: Math.max(scene.substrate.frontCm, depth),
                backCm: Math.max(scene.substrate.backCm, depth),
              },
            },
          },
        },
      ];
    }
    default:
      // The rest are animals that do not suit each other or this tank. Someone has to go, and leaving out
      // the smallest number of animals comes first.
      return species
        .map((s) => ({ s, n: countOf(design, s.id) }))
        .sort((a, b) => a.n - b.n)
        .map(({ s }) => setCount(setting, s, 0));
  }
}

const SCORE = { stop: 100, warn: 10, note: 1 } as const;
const burden = (issues: readonly Issue[]): number =>
  issues.reduce((sum, i) => sum + SCORE[i.severity], 0);
/** Every issue of a tank is asked about in turn, and the tank is the same for all of them. */
const burdens = new WeakMap<TankDesign, number>();
function burdenNow(design: TankDesign, kb: KbFacts): number {
  const known = burdens.get(design) ?? burden(checkTank(design, kb));
  burdens.set(design, known);
  return known;
}

/**
 * Changes that settle an issue in one click. Each one is tried on a copy of the tank first, and is offered
 * only when the issue goes away and nothing worse takes its place. Pauses before each try, which checks the whole tank.
 */
export function* findFixes(
  issue: Issue,
  design: TankDesign,
  kb: KbFacts,
  prefs: Preferences,
  limit = 2,
): Generator<void, Fix[]> {
  if (NO_FIX.has(ruleOf(issue))) return [];
  const setting: Setting = { design, kb, prefs };
  const before = burdenNow(design, kb);
  const works = (fix: Fix): boolean => {
    const after = checkTank({ ...design, ...fix.patch }, kb);
    const left = sortIssues(after).items.find(
      (i) => ruleOf(i) === ruleOf(issue) && i.severity === issue.severity,
    );
    const settled =
      !left ||
      // One of several species in the same issue has been dealt with.
      left.speciesIds.length < issue.speciesIds.length;
    return settled && burden(after) <= before;
  };
  const found: Fix[] = [];
  for (const fix of candidates(setting, issue)) {
    if (found.length >= limit) break;
    yield;
    if (works(fix)) found.push(fix);
  }
  return found;
}

/** The same without a pause. */
export function fixesFor(...asked: Parameters<typeof findFixes>): Fix[] {
  const search = findFixes(...asked);
  for (;;) {
    const { done, value } = search.next();
    if (done) return value;
  }
}
