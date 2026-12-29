import type { Kb, Species } from "../../../data";
import { isCaution, pairIssues } from "../../../domain/compatibility";
import { grossLitres } from "../../../domain/geometry";
import type { TankDesign } from "../../../domain/types";
import { modelFor } from "../../../ui";

export interface Company {
  /** How many animals in the library get on with it. */
  total: number;
  /** A varied handful of them, best first. */
  picks: Species[];
}

/** Overlap needed for two animals to share water without either living at its limit. */
const MIN_SHARED = { tempC: 2, ph: 0.4, gh: 3 } as const;
const PICKS = 8;
const PER_GROUP = 1;
const SLICE_MS = 8;

const sharedSpan = (a: Species, b: Species, key: keyof typeof MIN_SHARED): number =>
  Math.min(a[key][1], b[key][1]) - Math.max(a[key][0], b[key][0]);

const CRAWLERS: ReadonlySet<Species["kind"]> = new Set([
  "crab",
  "crayfish",
  "snail",
  "clam",
  "shrimp",
]);
/** A hunter takes prey up to about a third of its own length without trouble. */
const SWALLOWED = 1 / 3;

/** The compatibility rules know hunters of fish, shrimp and snails. Nobody should be offered a crab as food either. */
const couldSwallow = (hunter: Species, prey: Species): boolean =>
  hunter.flags.includes("predator") &&
  CRAWLERS.has(prey.kind) &&
  prey.sizeCm <= hunter.sizeCm * SWALLOWED;

/** Quick tests that rule out most of the library before the full compatibility rules run. */
export function plausible(species: Species, other: Species, design: TankDesign): boolean {
  if (other.id === species.id) return false;
  if (other.flags.some((f) => f === "not-recommended" || f === "species-only")) return false;
  if (other.flags.includes("semi-aquatic") !== species.flags.includes("semi-aquatic")) return false;
  if (couldSwallow(species, other) || couldSwallow(other, species)) return false;
  // Company should fit the tank at hand, or the tank this animal needs when that is larger.
  const litres = Math.max(grossLitres(design.tank), species.minTankL);
  const length = Math.max(design.tank.lengthCm, species.minTankLengthCm);
  if (other.minTankL > litres || other.minTankLengthCm > length) return false;
  return (Object.keys(MIN_SHARED) as (keyof typeof MIN_SHARED)[]).every(
    (key) => sharedSpan(species, other, key) >= MIN_SHARED[key],
  );
}

/** Notes from the compatibility rules, or null when the two should not be kept together. */
export function getsOn(species: Species, other: Species, design: TankDesign): number | null {
  const issues = pairIssues(species, other, design);
  return issues.some((i) => i.severity !== "note" || isCaution(i)) ? null : issues.length;
}

/** Ranks company by how much it adds: another level of the water, an easy temper, an animal shops have. */
export function companyScore(
  species: Species,
  other: Species,
  notes: number,
  design: TankDesign,
): number {
  const newLevels = other.levels.filter((l) => !species.levels.includes(l)).length;
  const price = (other.priceUsd[0] + other.priceUsd[1]) / 2;
  const ease = { easy: 1.2, moderate: 0.5, advanced: -1 }[other.difficulty];
  const kept = design.livestock.some((l) => l.speciesId === other.id && l.count > 0);
  return (
    ease +
    (newLevels / other.levels.length) * 1.4 +
    Math.min(1, sharedSpan(species, other, "tempC") / 5) +
    (modelFor(other)?.exact ? 1.1 : 0) +
    (other.temperament === "peaceful" ? 0.6 : 0) +
    (kept ? 0.6 : 0) -
    notes * 0.7 -
    Math.log2(1 + price / 10) * 0.4 -
    (other.flags.includes("wild-caught") ? 0.3 : 0) -
    (other.flags.includes("invasive-regulated") ? 0.8 : 0)
  );
}

/** One per group first, so the list shows different kinds of animal and not eight tetras. */
export function varied(ranked: readonly Species[], count = PICKS): Species[] {
  const picks: Species[] = [];
  const used = new Map<Species["group"], number>();
  for (let limit = PER_GROUP; picks.length < Math.min(count, ranked.length); limit++)
    for (const s of ranked) {
      if (picks.length >= count) break;
      if (picks.includes(s) || (used.get(s.group) ?? 0) >= limit) continue;
      picks.push(s);
      used.set(s.group, (used.get(s.group) ?? 0) + 1);
    }
  return picks;
}

const pause = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** Runs the compatibility rules against the whole library in short slices. Null when it was cancelled. */
export async function findCompany(
  species: Species,
  design: TankDesign,
  kb: Pick<Kb, "species">,
  signal: AbortSignal,
): Promise<Company | null> {
  const good: { other: Species; score: number }[] = [];
  let sliceEnd = performance.now() + SLICE_MS;
  for (const other of kb.species) {
    if (!plausible(species, other, design)) continue;
    const notes = getsOn(species, other, design);
    if (notes !== null) good.push({ other, score: companyScore(species, other, notes, design) });
    if (performance.now() > sliceEnd) {
      await pause();
      if (signal.aborted) return null;
      sliceEnd = performance.now() + SLICE_MS;
    }
  }
  good.sort((a, b) => b.score - a.score || a.other.name.localeCompare(b.other.name));
  return { total: good.length, picks: varied(good.map((g) => g.other)) };
}
