import type { KbFacts } from "../data/kb";
import type { Species } from "../data/schema";
import type { TankDesign } from "./types";

/** What the animals and plants of a tank ask of its water. The rules, the forecast and the water tests share this. */

export type RangeKey = "tempC" | "ph" | "gh";

export interface SharedRange {
  /** Highest minimum and lowest maximum. When `low` is above `high` nothing suits everyone. */
  low: number;
  high: number;
  overlaps: boolean;
  /** Ids of the animal or plant that sets each edge. */
  lowFrom: string;
  highFrom: string;
}
export interface ParameterWindow {
  tempC: SharedRange | null;
  ph: SharedRange | null;
  gh: SharedRange | null;
}

type HasRanges = Pick<Species, "id" | RangeKey>;

export function sharedRange(items: readonly HasRanges[], p: RangeKey): SharedRange | null {
  if (!items.length) return null;
  const lowest = items.reduce((a, b) => (b[p][0] > a[p][0] ? b : a));
  const highest = items.reduce((a, b) => (b[p][1] < a[p][1] ? b : a));
  const low = lowest[p][0];
  const high = highest[p][1];
  return { low, high, overlaps: low <= high, lowFrom: lowest.id, highFrom: highest.id };
}

const animalsOf = (design: Pick<TankDesign, "livestock">, kb: KbFacts): Species[] =>
  design.livestock.flatMap((l) => (l.count > 0 && kb.speciesById.get(l.speciesId)) || []);

/** Temperature, pH and hardness that suit every animal and plant in the design. Null when the tank is empty. */
export function parameterWindow(
  design: Pick<TankDesign, "livestock" | "plants">,
  kb: KbFacts,
): ParameterWindow {
  const items: HasRanges[] = [
    ...animalsOf(design, kb),
    ...design.plants.filter((p) => p.count > 0).flatMap((p) => kb.plantsById.get(p.plantId) ?? []),
  ];
  return {
    tempC: sharedRange(items, "tempC"),
    ph: sharedRange(items, "ph"),
    gh: sharedRange(items, "gh"),
  };
}

/** How far a value lies outside a range, and 0 inside it. Rounded, so that 7.4 is no more than 0.2 above 7.2. */
export const outside = (value: number, [low, high]: readonly [number, number]): number =>
  Math.max(0, Math.round(Math.max(low - value, value - high) * 100) / 100);

/** What animals cope with outside the range on record. The planner and the checks both stay silent up to here. */
export const WATER_SLACK: Record<RangeKey, number> = { tempC: 0, ph: 0.2, gh: 1 };

/** Whether tap water suits an animal, or comes close enough for it to cope. */
export const copesWith = (
  species: Pick<Species, "ph" | "gh">,
  { ph, gh }: { ph: number; gh: number },
): boolean =>
  outside(ph, species.ph) <= WATER_SLACK.ph && outside(gh, species.gh) <= WATER_SLACK.gh;

/** Snails that cost next to nothing and are on no list of popular animals arrive uninvited on plants. Nobody buys them. */
export const isStowaway = (s: Species): boolean =>
  s.kind === "snail" && s.priceUsd[0] < 1 && !s.popular;

/** Assassin snails are bought to eat other snails, and starve without them. */
export const isPestControl = (s: Species): boolean => s.kind === "snail" && s.diet === "carnivore";

/** Outside the shared range by more than this is worth acting on. */
export const RANGE_MARGIN: Record<RangeKey, number> = { tempC: 1, ph: 0.4, gh: 3 };

/** Carbonate hardness under which nothing holds pH steady, dKH. */
export const KH_SPENT = 1;

/** Fish that do better with less nitrate than a community: discus and wild-caught ones (article nitrate-targets). */
const isNitrateSensitive = ({ kind, scientific, flags }: Species): boolean =>
  kind === "fish" && (/^Symphysodon\b/.test(scientific) || flags.includes("wild-caught"));

/** Nitrate to stay under, ppm. The most sensitive animal in the tank decides. */
export function nitrateTarget(design: Pick<TankDesign, "livestock">, kb: KbFacts): number {
  const parameter = (id: string) => kb.parametersById.get(id);
  const species = animalsOf(design, kb);
  return Math.min(
    parameter("nitrate-upper-limit-fish")?.low ?? 40,
    ...(species.some((s) => s.kind === "shrimp")
      ? [parameter("nitrate-target-shrimp")?.value ?? 20]
      : []),
    ...(species.some(isNitrateSensitive) ? [parameter("nitrate-target-fish")?.value ?? 20] : []),
  );
}
