/** Steps that more than one part of the tools page needs: calculators fed with knowledge base records. */
import {
  floorAdvice,
  heatLossPerDegree,
  powerUse,
  setupWeight,
  substrateNeed,
} from "../../domain/calculators";
import type {
  FloorAdvice,
  PowerInput,
  SubstrateResult,
  WeightResult,
} from "../../domain/calculators";
import { DEFAULT_SUBSTRATE_KG_PER_L, glassThicknessMm } from "../../domain/geometry";
import { listNames, pluralName } from "../../domain/names";
import { animalsInside, toxinState } from "../../domain/readings";
import { schedule, URGENT_CHANGE_JOB } from "../../domain/schedule";
import { fmtVolume, fmtWeight } from "../../domain/units";
import type { Material, Species } from "../../data/schema";
import type { Preferences, TankSpec } from "../../domain/types";
import type { ToolContext } from "./context";
import type * as model from "./model";

type ValuesOf<M> = M extends { defaults: (ctx: ToolContext) => infer V } ? V : never;
export type SubstrateValues = ValuesOf<typeof model.substrate>;
export type WeightValues = ValuesOf<typeof model.weight>;

const SPARE_PERCENT = 10;

export function substrateFor(
  { kb }: ToolContext,
  v: SubstrateValues,
): { need: SubstrateResult; material: Material | undefined } {
  const material = kb?.materialsById.get(v.material);
  const need = substrateNeed({
    lengthCm: v.lengthCm,
    widthCm: v.widthCm,
    frontCm: v.front,
    backCm: v.back,
    densityKgPerL: material?.densityKgPerL ?? DEFAULT_SUBSTRATE_KG_PER_L,
    sparePercent: v.spare ? SPARE_PERCENT : 0,
    bagSize: v.bag,
    bagUnit: v.bagUnit,
  });
  return { need, material };
}

export const bagSize = (
  { bag, bagUnit }: Pick<SubstrateValues, "bag" | "bagUnit">,
  prefs: Preferences,
): string => (bagUnit === "l" ? fmtVolume(bag, prefs) : fmtWeight(bag, prefs));

export function weightFor({ design, kb }: ToolContext, v: WeightValues): WeightResult {
  const { lengthCm, widthCm, heightCm } = v;
  return setupWeight({
    lengthCm,
    widthCm,
    heightCm,
    gapCm: design.tank.waterGapCm,
    paneMm: glassThicknessMm({ ...design.tank, lengthCm, widthCm, heightCm }),
    acrylic: design.tank.glass === "acrylic",
    bedCm: v.bed,
    bedKgPerL: kb?.materialsById.get(v.material)?.densityKgPerL ?? DEFAULT_SUBSTRATE_KG_PER_L,
    rockKg: v.rock,
    standKg: v.stand,
  });
}

/** Advice about the floor for the size and the weight on screen. */
export const floorFor = (v: WeightValues, weight: WeightResult): FloorAdvice =>
  floorAdvice((v.lengthCm * v.widthCm * v.heightCm) / 1000, v.floor, weight);

export interface ChangeToday {
  percent: number;
  /** One large change would do harm, and what the plan says to do first. */
  trapped: string | null;
  /** The reading that asks for it, and what else to do. */
  why: string;
}

/** The water change that the last test asks for, until it is ticked off on the plan. */
export function changeToday({ design, kb, prefs }: ToolContext): ChangeToday | null {
  const { response } = toxinState(design);
  if (!kb || !response || animalsInside(design) !== "yes") return null;
  const job = schedule(design, kb, { prefs }).find(({ id }) => id === URGENT_CHANGE_JOB);
  if (!job?.due) return null;
  return {
    percent: response.percent,
    trapped: response.trapped ? job.title : null,
    why: job.why,
  };
}

/** Share of the heater's electricity that a lid on this tank would save, 0..1. */
export function lidSaving(tank: TankSpec, input: PowerInput): number {
  const kept =
    heatLossPerDegree({ ...tank, lid: true }) / heatLossPerDegree({ ...tank, lid: false });
  const open = powerUse(input).parts.heater;
  const covered = powerUse({ ...input, lossWPerC: input.lossWPerC * kept }).parts.heater;
  return open > 0 ? 1 - covered / open : 0;
}

/** Names of the person's animals that something applies to, for a sentence. Null when there are none. */
export function namesWhere(
  { animals }: ToolContext,
  applies: (species: Species) => boolean,
): string | null {
  const names = animals
    .filter(({ species }) => applies(species))
    .map((a) => pluralName(a.species.name));
  return names.length ? listNames(names) : null;
}

const SHELLED = new Set<Species["kind"]>(["shrimp", "snail", "crab", "crayfish", "clam"]);
export const isInvertebrate = (species: Species): boolean => SHELLED.has(species.kind);

const BOTTOM_FEEDERS = new Set<Species["group"]>([
  "corydoras",
  "loach",
  "pleco",
  "small-catfish",
  "large-catfish",
]);
export const isBottomFeeder = (species: Species): boolean => BOTTOM_FEEDERS.has(species.group);

export const isDelicate = (species: Species): boolean =>
  species.flags.includes("medication-sensitive") || species.flags.includes("scaleless");
