import { SCHEDULE_COPY } from "../copy/schedule";
import type { Kb } from "../data/kb";
import type { Species, SPECIES_GROUPS } from "../data/schema";
import { ADD_ANIMALS_JOB } from "./readings";
import { wasteEach } from "./stocking";
import type { Livestock, TankDesign } from "./types";

export interface StockingStage {
  /** Weeks after the filter is ready. */
  week: number;
  animals: Livestock[];
  why: string;
}

/** Weeks between two groups (article stocking-order: 2 to 4). */
const GAP_WEEKS = 2;
/** Largest share of the final waste to add at once (same article: a quarter to a third). */
const BATCH = 0.35;
/** The first group that joins animals which started the filter, as a share of theirs (article fish-in-cycling). */
const FIRST_AFTER_FISH_IN = 0.25;
/**
 * Weeks from a ready filter to the animals that need an old tank. The articles stocking-order and shrimp-keeping say
 * two to three months, and single records "three months old". With five weeks for the filter, the tank is then more
 * than three months old. Longer would leave a tank for shrimp empty for no good reason.
 */
export const MATURE_WEEKS = 9;

/**
 * Share of the final waste under which snails do not keep a filter alive while the rest waits for an old tank. It
 * shrinks to what it is fed, and the forecast then shows nitrite for a week or two when the others follow.
 */
const FEEDS_FILTER = 1 / 3;

/** Days from a ready filter to a group. The large water change comes first, and the animals a day later. */
export const arrivalDay = ({ week }: Pick<StockingStage, "week">): number => 1 + week * 7;

const GRAZER_GROUPS = new Set<(typeof SPECIES_GROUPS)[number]>([
  "algae-eater",
  "pleco",
  "loach",
  "goby",
]);
/** Fish that scrape their main food off stones and glass. */
const isGrazer = ({ kind, group, diet, foods: [first] }: Species): boolean =>
  kind === "fish" &&
  GRAZER_GROUPS.has(group) &&
  (/film/i.test(first) || (diet === "herbivore" && /algae/i.test(first)));

/** Animals that go in only once the tank has run for months: shrimp, algae grazers, and any whose record says so. */
export const needsOldTank = (s: Species): boolean =>
  s.kind === "shrimp" || isGrazer(s) || s.oldTank === true;

const isBoss = (s: Species): boolean =>
  s.temperament !== "peaceful" || s.flags.includes("territorial") || s.flags.includes("predator");

/** Low goes in first. */
function patience(s: Species): number {
  const difficulty = { easy: 0, moderate: 2, advanced: 4 }[s.difficulty];
  const temper = { peaceful: 0, "semi-aggressive": 4, aggressive: 6 }[s.temperament];
  // A species that lives across a wide span of temperature and pH copes best with a young filter.
  const span = (s.tempC[1] - s.tempC[0]) / 10 + (s.ph[1] - s.ph[0]) / 3;
  let score = difficulty + temper + s.sizeCm * 0.05 - Math.min(2, span);
  if (s.flags.includes("territorial")) score += 3.5;
  if (s.kind === "snail") score += 1;
  if (s.flags.includes("wild-caught") || s.flags.includes("medication-sensitive")) score += 0.5;
  return score;
}

const isHardy = (s: Species): boolean =>
  s.difficulty === "easy" &&
  !s.flags.includes("wild-caught") &&
  !s.flags.includes("medication-sensitive");

/** Calm animals, then the ones that need an old tank, then those that would claim it for themselves. */
type Turn = 0 | 1 | 2;
const turnOf = (s: Species): Turn => (isBoss(s) ? 2 : needsOldTank(s) ? 1 : 0);

function stageReason(first: boolean, list: Species[]): string {
  const say = SCHEDULE_COPY.stages;
  if (list.some(needsOldTank)) {
    const why = !list.every(needsOldTank)
      ? say.withSnails
      : list.every((s) => s.kind === "shrimp" && s.diet !== "filter-feeder")
        ? say.shrimp
        : list.every(isGrazer)
          ? say.grazers
          : say.oldTank;
    // Without animals, only ammonia keeps the bacteria alive for that long.
    return first ? `${why} ${say.keepFeeding}` : why;
  }
  // The first group is the hardiest of the plan, which does not make it hardy.
  if (first) return list.every(isHardy) ? say.hardy : say.sensitive;
  if (list.some(isBoss)) return say.boss;
  if (list.some((s) => s.difficulty !== "easy")) return say.delicate;
  return say.next;
}

const isDated = (l: Livestock): boolean => l.count > 0 && l.addedAt !== undefined;

/** What is in the water while a tank starts up: the animals with a date, and the groups that were ticked off. */
export function animalsPresent(design: TankDesign, kb: Kb): Livestock[] {
  if (design.status === "running") return design.livestock.filter((l) => l.count > 0);
  if (design.status === "planning") return [];
  const ticked = stockingOrder(design, kb).filter(
    (_, i) => design.tasksDone[`${ADD_ANIMALS_JOB}${i + 1}`],
  );
  return [...design.livestock.filter(isDated), ...ticked.flatMap((stage) => stage.animals)];
}

interface Row {
  species: Species;
  count: number;
  /** Waste of one animal. */
  each: number;
  turn: Turn;
  patience: number;
  old: boolean;
}
const wasteOf = (rows: readonly Row[]): number =>
  rows.reduce((sum, r) => sum + r.each * r.count, 0);

/** How many of a species go in at once: all of them when there is room, or else equal parts that are full groups. */
function partOf({ species, count, each }: Row, room: number): number {
  // A little over is better than two half schools. Animals that hold a patch would meet the second half as intruders.
  if (count * each <= room * 1.3 || isBoss(species)) return count;
  const least = Math.max(2, species.minGroup);
  const parts = Math.min(Math.ceil((count * each) / room), Math.floor(count / least));
  return parts > 1 ? Math.ceil(count / parts) : count;
}

/** A first group with less than this share of the next one's waste leaves the filter too weak for that one. */
const FEEDS_NEXT = 1 / 8;

/** The hardiest group starts, unless it is a handful of tiny fish and a much heavier group is about as hardy. */
function first(list: readonly Row[]): Row {
  const [hardiest] = list;
  const heavy = list.find(
    (r) =>
      r.species.difficulty === "easy" &&
      r.species.kind === "fish" &&
      r.patience - hardiest.patience < 1.5 &&
      hardiest.each * hardiest.count < r.each * r.count * FEEDS_NEXT,
  );
  return heavy ?? hardiest;
}

/**
 * Order for adding the animals, from the article stocking-order: hardy and calm ones first, two weeks apart, then
 * those that need an old tank, territorial ones last. The article adds a quarter to a third of the final stock at a
 * time. A later group also brings about as much waste as the tank already holds, or less, as far as that works with
 * full groups.
 *
 * In a tank that is starting up, animals with a date are in the water already. The order then covers the others, and
 * the first of them wait until the filter has kept up for two weeks (article fish-in-cycling).
 */
export function stockingOrder(design: TankDesign, kb: Kb): StockingStage[] {
  const inside = design.status === "cycling" ? design.livestock.filter(isDated) : [];
  const fromStart = inside.reduce((sum, { speciesId, count }) => {
    const species = kb.speciesById.get(speciesId);
    return species ? sum + wasteEach(species) * count : sum;
  }, 0);
  let rest = design.livestock
    .filter((l) => !inside.includes(l))
    .flatMap(({ speciesId, count }): Row[] => {
      const species = kb.speciesById.get(speciesId);
      return species && count > 0
        ? [
            {
              species,
              count,
              each: wasteEach(species),
              turn: turnOf(species),
              patience: patience(species),
              old: needsOldTank(species),
            },
          ]
        : [];
    })
    .sort((a, b) => a.turn - b.turn || a.patience - b.patience);
  const total = wasteOf(rest) + fromStart;

  const stages: { week: number; list: Row[] }[] = [];
  let present = fromStart;
  while (rest.length) {
    const joining = fromStart > 0 && !stages.length;
    const room = joining
      ? present * FIRST_AFTER_FISH_IN
      : Math.min(total * BATCH, present || total);
    const next = rest.filter((r) => r.turn === rest[0].turn);
    const size = (r: Row): number => partOf(r, room) * r.each;
    // The hardiest starts. After that the hardiest that the filter can take, or the smallest when all are large for it.
    const fits = present ? next.find((r) => size(r) <= room * 1.3) : first(next);
    const lead = fits ?? next.reduce((a, b) => (size(b) < size(a) ? b : a));
    const list = [{ ...lead, count: partOf(lead, room) }];
    for (const r of next)
      if (
        r !== lead &&
        r.old === lead.old &&
        Math.abs(r.patience - lead.patience) < 1.5 &&
        wasteOf(list) + r.each * r.count <= room
      )
        list.push(r);
    const last = stages[stages.length - 1];
    const week = last ? last.week + GAP_WEEKS : joining ? GAP_WEEKS : 0;
    stages.push({ week: lead.old ? Math.max(week, MATURE_WEEKS) : week, list });
    present += wasteOf(list);
    rest = rest.flatMap((r) => {
      const left = r.count - (list.find((p) => p.species === r.species)?.count ?? 0);
      return left > 0 ? [{ ...r, count: left }] : [];
    });
  }

  // Snails may go in early (same article), but one or two do not feed a filter for two months. Then they wait for
  // the first old-tank group. Fish go in early in any case.
  const old = stages.findIndex((stage) => stage.list.some((r) => r.old));
  if (old > 0 && !fromStart) {
    const early = stages.slice(0, old).flatMap((stage) => stage.list);
    if (early.every((r) => r.species.kind === "snail") && wasteOf(early) < total * FEEDS_FILTER) {
      stages.splice(0, old);
      stages[0].list.unshift(...early);
    }
  }
  return stages.map(({ week, list }, i) => ({
    week,
    animals: list.map(({ species, count }) => ({ speciesId: species.id, count })),
    why: stageReason(
      i === 0 && !fromStart,
      list.map((r) => r.species),
    ),
  }));
}

/** The animals of a plan that wait for an old tank. `first` = no others go in before them. */
export function oldTankGroup(
  design: TankDesign,
  kb: Kb,
): { stage: StockingStage; species: Species[]; first: boolean } | null {
  const order = stockingOrder(design, kb);
  const at = order.findIndex((stage) => stage.week >= MATURE_WEEKS);
  if (at < 0) return null;
  const species = order[at].animals
    .flatMap(({ speciesId }) => kb.speciesById.get(speciesId) ?? [])
    .filter(needsOldTank);
  return { stage: order[at], species, first: at === 0 };
}
