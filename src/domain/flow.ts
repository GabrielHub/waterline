import type { KbFacts } from "../data/kb";
import type { Species } from "../data/schema";
import { TURNOVER } from "./calculators";
import type { FlowNeed } from "./calculators";
import { litresEach, stockRows } from "./stocking";
import type { TankDesign } from "./types";

/** Goldfish and the cichlids of the African rift lakes (article choosing-a-filter-and-flow). */
const MESSY_GROUPS: ReadonlySet<Species["group"]> = new Set<Species["group"]>([
  "goldfish-koi",
  "malawi-cichlid",
  "tanganyika-cichlid",
]);
/** Waste factor of large cichlids and other animals that make as much waste as goldfish. */
const MESSY_FROM = 1.4;

const isMessy = ({ group, wasteFactor }: Species): boolean =>
  MESSY_GROUPS.has(group) || wasteFactor >= MESSY_FROM;
/** Hillstream loaches and the other loaches that live in rapids. */
const isFromRapids = ({ group, flow }: Species): boolean => group === "loach" && flow === "high";
/** Animals that need less flow than a community, even in a tank of their own. */
const isQuiet = ({ group }: Species): boolean =>
  group === "betta" || group === "shrimp" || group === "snail";

/** What decides how strong the filter has to be, judged from the animals that make the most waste. */
export function flowNeedOf(
  rows: readonly { species: Species; count: number }[],
  injectedCo2: boolean,
): FlowNeed {
  const load = (is: (species: Species) => boolean): number =>
    rows
      .filter(({ species }) => is(species))
      .reduce((sum, { species, count }) => sum + litresEach(species, "bioload") * count, 0);
  const total = load(() => true);
  if (load(isFromRapids) > total / 2) return "stream";
  if (injectedCo2) return "high-tech";
  if (rows.length > 0 && rows.every(({ species }) => isQuiet(species))) return "gentle";
  return load(isMessy) > total / 3 ? "messy" : "community";
}

export const flowNeed = (design: TankDesign, kb: KbFacts): FlowNeed =>
  flowNeedOf(stockRows(design, kb), design.equipment.co2 === "injected");

export type FlowFit = "weak" | "good" | "strong";
/** Sources disagree on exact figures, so a flow close to the range is as good as one inside it. */
const SLACK = { below: 0.5, above: 2 } as const;

/** How a filter's rated flow, in tank volumes per hour, compares with what the tank needs. */
export function flowFit(turnover: number, need: FlowNeed): FlowFit {
  const [low, high] = TURNOVER[need];
  if (turnover < low - SLACK.below) return "weak";
  return turnover > high + SLACK.above ? "strong" : "good";
}

/** Turnover above which animals from still water notice the current, unless the tank needs more for its waste. */
export const stillWaterLimit = (need: FlowNeed): number =>
  Math.max(TURNOVER.community[1], TURNOVER[need][1]);

/** Fish from still water that a filter for this need would tire, unless its outlet is calmed. */
export const needsCalmOutlet = (species: Pick<Species, "flow">, need: FlowNeed): boolean =>
  species.flow === "low" && TURNOVER[need][0] >= TURNOVER.community[0];

export interface FlowCheck {
  need: FlowNeed;
  /** What the need asks for, tank volumes per hour. */
  low: number;
  high: number;
  fit: FlowFit | "none";
  /** Kept animals that are glad of a calmed outlet, even when the flow is right for the tank. */
  calm: Species[];
}

/** The filter of a plan against the animals in it. */
export function checkFlow(design: TankDesign, kb: KbFacts): FlowCheck {
  const { filterType, turnover } = design.equipment;
  const kept = stockRows(design, kb).map((r) => r.species);
  const need = flowNeed(design, kb);
  const [low, high] = TURNOVER[need];
  const calm = kept.filter((s) => needsCalmOutlet(s, need));
  const current = flowFit(turnover, need);
  // Fish from fast water enjoy a surplus, and those from still water feel it sooner.
  const keen = kept.some((s) => s.flow === "high");
  const tiring = kept.some((s) => s.flow === "low") && turnover > stillWaterLimit(need);
  const fit = keen ? (current === "weak" ? "weak" : "good") : tiring ? "strong" : current;
  return { need, low, high, fit: filterType === "none" ? "none" : fit, calm };
}
