/** Steps that more than one part of the tools page needs: calculators fed with knowledge base records. */
import {
  bagsFor,
  inWholeBags,
  bedEstimate,
  floorAdvice,
  heatLossPerDegree,
  powerUse,
  setupWeight,
  substrateNeed,
  usualBag,
} from "../../domain/calculators";
import type { FloorAdvice, PowerInput, WeightResult } from "../../domain/calculators";
import {
  bedMass,
  DEFAULT_SUBSTRATE_KG_PER_L,
  glassThicknessMm,
  substrateLitres,
  weightInput,
} from "../../domain/geometry";
import { listNames, pluralName } from "../../domain/names";
import { animalsInside, toxinState } from "../../domain/readings";
import { schedule, URGENT_CHANGE_JOB } from "../../domain/schedule";
import { CAP_ID, DIRT_ID } from "../../domain/substrate";
import { fmtVolume, fmtWeight } from "../../domain/units";
import type { Material, Species } from "../../data/schema";
import type { Preferences, TankSpec } from "../../domain/types";
import type { ToolContext } from "./context";
import type * as model from "./model";

type ValuesOf<M> = M extends { defaults: (ctx: ToolContext) => infer V } ? V : never;
export type SubstrateValues = ValuesOf<typeof model.substrate>;
export type WeightValues = ValuesOf<typeof model.weight>;

const SPARE_PERCENT = 10;

export function substrateFor({ kb, design, prefs }: ToolContext, v: SubstrateValues) {
  const material = kb?.materialsById.get(v.material);
  const sparePercent = v.spare ? SPARE_PERCENT : 0;
  const need = substrateNeed({
    lengthCm: v.lengthCm,
    widthCm: v.widthCm,
    frontCm: v.front,
    backCm: v.back,
    densityKgPerL: material?.densityKgPerL ?? DEFAULT_SUBSTRATE_KG_PER_L,
    sparePercent,
    bagSize: v.bag,
    bagUnit: v.bagUnit,
  });
  const bag = { bagSize: v.bag, bagUnit: v.bagUnit };
  const paid = (m: Material | undefined, kg: number): number[] | undefined =>
    m?.priceUsdPerKg.map((usd) => usd * kg);
  if (v.material !== DIRT_ID || !need.litres)
    return { need, material, layers: null, price: paid(material, inWholeBags(need, bag)) };
  const tank = { ...design.tank, lengthCm: v.lengthCm, widthCm: v.widthCm };
  const cap = kb?.materialsById.get(CAP_ID);
  const layers = bedEstimate(
    tank,
    v.material,
    substrateLitres(tank, v.front, v.back),
    material,
    cap,
    sparePercent,
  );
  const soilBags = bagsFor(v.bagUnit === "l" ? layers.baseL : layers.baseKg, v.bag);
  const sandBag = usualBag(cap, prefs);
  const sandBagKg = sandBag.bagSize;
  const sandBags = bagsFor(layers.capKg, sandBagKg);
  const soil = paid(material, inWholeBags({ litres: layers.baseL, kg: layers.baseKg }, bag));
  const sand = paid(cap, inWholeBags({ litres: layers.capL, kg: layers.capKg }, sandBag));
  return {
    need: { ...need, kg: layers.kg, bags: soilBags + sandBags },
    material,
    layers: { ...layers, soilBags, sandBags, sandBagKg },
    price: sand && soil?.map((usd, end) => usd + sand[end]),
  };
}

export const bagSize = (
  { bag, bagUnit }: Pick<SubstrateValues, "bag" | "bagUnit">,
  prefs: Preferences,
): string => (bagUnit === "l" ? fmtVolume(bag, prefs) : fmtWeight(bag, prefs));

export function weightFor({ design, kb }: ToolContext, v: WeightValues): WeightResult {
  const { lengthCm, widthCm, heightCm } = v;
  const tank = { ...design.tank, lengthCm, widthCm, heightCm };
  const { kgPerL } = bedMass(
    tank,
    v.material,
    substrateLitres(tank, v.bed, v.bed),
    kb?.materialsById.get(v.material),
    kb?.materialsById.get(CAP_ID),
  );
  // As heavy for its size as what stands in the tank.
  const own = weightInput(design, undefined);
  const rockL = own.rockKg > 0 ? ((own.rockL ?? 0) * v.rock) / own.rockKg : undefined;
  return setupWeight({
    lengthCm,
    widthCm,
    heightCm,
    gapCm: design.tank.waterGapCm,
    paneMm: glassThicknessMm(tank),
    acrylic: design.tank.glass === "acrylic",
    bedCm: v.bed,
    bedKgPerL: kgPerL,
    rockKg: v.rock,
    rockL,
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
