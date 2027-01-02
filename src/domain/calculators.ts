/**
 * Arithmetic behind the tools page. Pure functions, metric in and metric out; no wording.
 *
 * Constants carry their origin in a comment. Those that the knowledge base also holds (src/data/kb/parameters.json)
 * use the same value, so a tool and an article never disagree.
 */
import type { Material } from "../data/schema";
import { phFrom } from "./chemistry";
import { bedMass, volumeOf } from "./geometry";
import type { ShapeDims, TankShape } from "./geometry";
import { FREE_AMMONIA_LIMITS, unionisedFraction } from "./toxins";
import type { Preferences, TankSpec } from "./types";
import { CM_PER_IN, KG_PER_LB, L_PER_UK_GAL, L_PER_US_GAL } from "./units";

export { GLASS_SAFETY, GLASS_SHEETS_MM, glassPane, RIMLESS_MAX_CM, setupWeight } from "./geometry";
export type { GlassEdge, GlassResult, WeightInput, WeightResult } from "./geometry";

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));
const positive = (value: number): number => (Number.isFinite(value) ? Math.max(0, value) : 0);

/* ---------------------------------------------------------------- volume */

/** Share of a bed of grains that is solid; the rest is water. The same figure as geometry.ts. */
const GRAIN_FRACTION = 0.6;

export function tankHeightCm(shape: TankShape, dims: ShapeDims): number {
  if (shape === "cube") return positive(dims.sideCm ?? 0);
  if (shape === "sphere") return positive(dims.diameterCm ?? 0);
  return positive(dims.heightCm ?? 0);
}

/** Litres below a level measured from the inside floor. */
export function litresBelow(shape: TankShape, dims: ShapeDims, levelCm: number): number {
  const height = tankHeightCm(shape, dims);
  if (height <= 0) return 0;
  const level = clamp(levelCm, 0, height);
  // A spherical cap; every other shape has straight sides.
  if (shape === "sphere") return (Math.PI * level ** 2 * (1.5 * height - level)) / 3 / 1000;
  return (volumeOf(shape, dims) * level) / height;
}

export interface VolumeInput {
  shape: TankShape;
  dims: ShapeDims;
  /** Rim to water. */
  gapCm: number;
  /** Average depth of the substrate. */
  bedCm: number;
  /** Solid volume of rock, wood and ornaments. */
  decorL: number;
}

export interface VolumeResult {
  /** To the rim: the size on the label. */
  grossL: number;
  /** Space between the water and the rim. */
  gapL: number;
  /** Water pushed out by the grains of the substrate. */
  bedL: number;
  decorL: number;
  waterL: number;
}

export function tankVolume({ shape, dims, gapCm, bedCm, decorL }: VolumeInput): VolumeResult {
  const height = tankHeightCm(shape, dims);
  const grossL = volumeOf(shape, dims);
  const level = Math.max(0, height - positive(gapCm));
  const filledL = litresBelow(shape, dims, level);
  const bedL = litresBelow(shape, dims, Math.min(positive(bedCm), level)) * GRAIN_FRACTION;
  const rockL = Math.min(positive(decorL), filledL - bedL);
  return {
    grossL,
    gapL: grossL - filledL,
    bedL,
    decorL: rockL,
    waterL: filledL - bedL - rockL,
  };
}

/* ----------------------------------------------------------------- units */

/** How much of the first unit in each group one of these is worth. */
export const UNIT_FACTORS = {
  volume: {
    l: 1,
    ml: 0.001,
    usgal: L_PER_US_GAL,
    ukgal: L_PER_UK_GAL,
    usfloz: L_PER_US_GAL / 128,
    ft3: (12 * CM_PER_IN) ** 3 / 1000,
  },
  length: { cm: 1, mm: 0.1, m: 100, in: CM_PER_IN, ft: 12 * CM_PER_IN },
  weight: { kg: 1, g: 0.001, lb: KG_PER_LB, oz: KG_PER_LB / 16 },
  // One German degree is 10 mg of calcium oxide per litre, or 17.848 mg/L as calcium carbonate.
  hardness: {
    deg: 1,
    ppm: 1 / 17.848,
    meq: 50.04 / 17.848,
    gpg: 17.118 / 17.848,
    fdeg: 10 / 17.848,
  },
  // TDS meters multiply conductivity by a fixed factor. Most use 0.5; some use 0.7.
  conductivity: { us: 1, ms: 1000, tds5: 1 / 0.5, tds7: 1 / 0.7 },
} as const;

export type UnitKind = keyof typeof UNIT_FACTORS;
export const UNIT_KINDS = Object.keys(UNIT_FACTORS) as UnitKind[];
export type UnitOf<K extends UnitKind> = keyof (typeof UNIT_FACTORS)[K] & string;
export type AnyUnit = { [K in UnitKind]: UnitOf<K> }[UnitKind];

export const unitsOf = (kind: UnitKind): readonly AnyUnit[] =>
  Object.keys(UNIT_FACTORS[kind]) as AnyUnit[];

/** Null when either unit does not belong to this kind of measurement. */
export function convert(kind: UnitKind, value: number, from: AnyUnit, to: AnyUnit): number | null {
  const factors: Partial<Record<AnyUnit, number>> = UNIT_FACTORS[kind];
  const a = factors[from];
  const b = factors[to];
  return a === undefined || b === undefined ? null : (value * a) / b;
}

export const cToF = (celsius: number): number => celsius * 1.8 + 32;
export const fToC = (fahrenheit: number): number => (fahrenheit - 32) / 1.8;

/* ---------------------------------------------------------- water change */

export interface WaterChangeResult {
  litres: number;
  litresPerMonth: number;
  /** Share of the original water that has been replaced after four weeks. */
  replacedInFourWeeks: number;
}

export function waterChange(waterL: number, percent: number, everyDays: number): WaterChangeResult {
  const share = clamp(percent, 0, 100) / 100;
  const litres = positive(waterL) * share;
  const times = everyDays > 0 ? 28 / everyDays : 0;
  return {
    litres,
    litresPerMonth: everyDays > 0 ? (litres * 30.4) / everyDays : 0,
    replacedInFourWeeks: 1 - (1 - share) ** times,
  };
}

/** Nitrate just before each change once the routine has settled: tap + rise between changes / share changed. */
export function settledNitrate(input: {
  tapNitrate: number;
  risePerDay: number;
  percent: number;
  everyDays: number;
}): number {
  const { tapNitrate, risePerDay, percent, everyDays } = input;
  if (percent <= 0) return risePerDay > 0 ? Infinity : tapNitrate;
  return tapNitrate + (risePerDay * everyDays) / (percent / 100);
}

/** How far the surface falls when this much water leaves a tank with straight sides. */
export const levelDropCm = (litres: number, surfaceCm2: number): number =>
  surfaceCm2 > 0 ? (positive(litres) * 1000) / surfaceCm2 : 0;

/* ---------------------------------------------------------------- dosing */

export const DOSE_PER = { l: 1, usgal: L_PER_US_GAL, ukgal: L_PER_UK_GAL } as const;
export type DosePer = keyof typeof DOSE_PER;
/** Standard medical dropper: 20 drops to the millilitre. Bottles differ by a third either way. */
export const DROPS_PER_ML = 20;

export interface DoseInput {
  /** The rate on the label: `amount` for every `per` of `perUnit`. */
  amount: number;
  per: number;
  perUnit: DosePer;
  /** Water being treated. */
  waterL: number;
}

export function dose({ amount, per, perUnit, waterL }: DoseInput): number {
  const litres = per * DOSE_PER[perUnit];
  return litres > 0 ? (positive(amount) * positive(waterL)) / litres : 0;
}

/* ------------------------------------------------------------- substrate */

/**
 * Shop quantities and combined cost. Extra for repairs applies to each layer after the split. With `prefs` the cost is
 * that of whole bags of the usual size.
 */
export function bedEstimate(
  tank: TankSpec,
  id: string,
  litres: number,
  material: Material | undefined,
  cap?: Material,
  sparePercent = 0,
  prefs?: Preferences,
) {
  const mass = bedMass(tank, id, litres, material, cap);
  const extra = 1 + positive(sparePercent) / 100;
  const baseL = mass.baseL * extra;
  const capL = mass.capL * extra;
  const baseKg = mass.baseKg * extra;
  const capKg = mass.capKg * extra;
  const paid = (m: Material | undefined, amount: { litres: number; kg: number }): number =>
    prefs ? inWholeBags(amount, usualBag(m, prefs)) : amount.kg;
  const basePaid = paid(material, { litres: baseL, kg: baseKg });
  const capPaid = paid(cap, { litres: capL, kg: capKg });
  const cost = (end: 0 | 1) =>
    basePaid * (material?.priceUsdPerKg[end] ?? 0) + capPaid * (cap?.priceUsdPerKg[end] ?? 0);
  const price = material && (!capL || cap) ? ([cost(0), cost(1)] as const) : null;
  return { baseL, capL, baseKg, capKg, kg: baseKg + capKg, price };
}

export interface SubstrateInput {
  lengthCm: number;
  widthCm: number;
  frontCm: number;
  backCm: number;
  densityKgPerL: number;
  /** Extra for settling and later repairs. */
  sparePercent: number;
  bagSize: number;
  bagUnit: "l" | "kg";
}

export interface SubstrateResult {
  /** To buy, with the spare. */
  litres: number;
  kg: number;
  bags: number;
  averageCm: number;
  /** Angle of the surface. */
  slopeDeg: number;
  /** Loose grains of sand, gravel and soil start to slide at about 30 degrees; a tank slumps sooner. */
  slides: boolean;
}

const SLUMP_DEG = 25;

/** Bags that hold the amount. The small allowance keeps a rounding error from adding one. */
export const bagsFor = (amount: number, size: number): number =>
  amount > 0 && size > 0 ? Math.ceil(amount / size - 1e-6) : 0;

const SOIL_BAG_L = 9;
const SAND_BAG_KG = 10;
const SAND_BAG_LB = 20;
/** Sand for pools, play and blasting comes from a hardware shop, in large bags only. */
const HARDWARE_SAND = /^(pool-filter|play|black-diamond-blasting)-sand$/;
const HARDWARE_BAG_KG = 25;
const HARDWARE_BAG_LB = 50;

/** The bag a shop is likely to sell: soils go by volume, sand and gravel by weight. */
export const usualBag = (
  material: { id?: string; nutrientRich: boolean } | undefined,
  prefs: Preferences,
): Pick<SubstrateInput, "bagSize" | "bagUnit"> => {
  if (material?.nutrientRich) return { bagSize: SOIL_BAG_L, bagUnit: "l" };
  const [kg, lb] = HARDWARE_SAND.test(material?.id ?? "")
    ? [HARDWARE_BAG_KG, HARDWARE_BAG_LB]
    : [SAND_BAG_KG, SAND_BAG_LB];
  return { bagSize: prefs.length === "in" ? lb * KG_PER_LB : kg, bagUnit: "kg" };
};

/** The weight that is paid for, kg: that of the bags which hold this much. Nobody sells part of one. */
export function inWholeBags(
  { litres, kg }: { litres: number; kg: number },
  { bagSize, bagUnit }: Pick<SubstrateInput, "bagSize" | "bagUnit">,
): number {
  const amount = bagUnit === "l" ? litres : kg;
  return amount > 0 ? (kg * bagsFor(amount, bagSize) * bagSize) / amount : 0;
}

export function substrateNeed(input: SubstrateInput): SubstrateResult {
  const { lengthCm, widthCm, densityKgPerL, bagSize, bagUnit } = input;
  const front = positive(input.frontCm);
  const back = positive(input.backCm);
  const averageCm = (front + back) / 2;
  const bed = (positive(lengthCm) * positive(widthCm) * averageCm) / 1000;
  const litres = bed * (1 + positive(input.sparePercent) / 100);
  const kg = litres * densityKgPerL;
  const slopeDeg = widthCm > 0 ? (Math.atan(Math.abs(back - front) / widthCm) * 180) / Math.PI : 0;
  return {
    litres,
    kg,
    bags: bagsFor(bagUnit === "l" ? litres : kg, bagSize),
    averageCm,
    slopeDeg,
    slides: slopeDeg > SLUMP_DEG,
  };
}

/* ---------------------------------------------------------------- heater */

interface BoxTank {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  lid: boolean;
}

/**
 * Watts lost per degree above the room: glass to still air 6 W per square metre, an open surface 18
 * (most of it evaporation) or 7 under a lid, 2 through the base. The same figures as the running costs in budget.ts.
 */
export function heatLossPerDegree({ lengthCm, widthCm, heightCm, lid }: BoxTank): number {
  const top = (positive(lengthCm) * positive(widthCm)) / 1e4;
  const sides = (2 * positive(heightCm) * (positive(lengthCm) + positive(widthCm))) / 1e4;
  return sides * 6 + top * (lid ? 7 : 18) + top * 2;
}

const HEATER_SIZES = [25, 50, 75, 100, 150, 200, 250, 300] as const;
/** Watt-hours that warm a litre of water by one degree. */
const WH_PER_L_C = 1.163;
/** Beyond this volume two half-size heaters are safer than one. */
const TWO_HEATERS_FROM_L = 150;

export interface HeaterResult {
  liftC: number;
  /** Power that only just holds the temperature on the coldest night. */
  holdW: number;
  /** Power that also warms the tank by a degree in two hours, for example after a water change. */
  neededW: number;
  count: number;
  eachW: number;
  /** Where the tank would settle if one heater stuck on and the others were off. */
  stuckC: number;
}

/** Null when the room is already as warm as the water should be. */
export function heaterSize(
  input: BoxTank & { targetC: number; roomC: number },
): HeaterResult | null {
  const liftC = input.targetC - input.roomC;
  const litres = (input.lengthCm * input.widthCm * input.heightCm) / 1000;
  const loss = heatLossPerDegree(input);
  if (liftC <= 0 || loss <= 0) return null;
  const holdW = loss * liftC;
  const neededW = holdW + (litres * WH_PER_L_C) / 2;
  const largest = HEATER_SIZES[HEATER_SIZES.length - 1];
  const count = Math.max(litres >= TWO_HEATERS_FROM_L ? 2 : 1, Math.ceil(neededW / largest));
  const eachW = HEATER_SIZES.find((w) => w >= neededW / count - 1e-6) ?? largest;
  return { liftC, holdW, neededW, count, eachW, stuckC: input.roomC + eachW / loss };
}

/* ---------------------------------------------------------------- filter */

/** Rated flow to look for, in tank volumes per hour. From the filter article in the library. */
export const TURNOVER = {
  gentle: [3, 5],
  community: [5, 8],
  messy: [8, 10],
  "high-tech": [9, 11],
  stream: [15, 20],
} as const satisfies Record<string, readonly [number, number]>;
export type FlowNeed = keyof typeof TURNOVER;
export const FLOW_NEEDS = Object.keys(TURNOVER) as FlowNeed[];

/** Hoses, lift and packed media leave about this much of the rated flow. */
export const REAL_FLOW = 0.6;

export function filterFlow(tankL: number, need: FlowNeed): readonly [number, number] {
  const [low, high] = TURNOVER[need];
  return [low * positive(tankL), high * positive(tankL)];
}

/* --------------------------------------------------------------- ammonia */

/** Weight of ammonia for each gram of its nitrogen. Some kits and products count only the nitrogen. */
export const NH3_PER_N = 17.031 / 14.007;

export interface AmmoniaResult {
  free: number;
  /** Share of the reading that is in the toxic form, 0..1. */
  share: number;
  /** Highest total reading at this pH and temperature that stays under the first limit. */
  safeTotal: number;
}

/** Splits a test kit reading (NH3 + NH4 together) into the toxic part and the rest. */
export function freeAmmonia(total: number, ph: number, tempC: number): AmmoniaResult {
  const share = unionisedFraction(ph, tempC);
  return {
    free: positive(total) * share,
    share,
    safeTotal: FREE_AMMONIA_LIMITS.watch / share,
  };
}

/* ------------------------------------------------------------------- co2 */

/** ppm of dissolved CO2 from pH and carbonate hardness: phFrom in chemistry.ts, solved the other way. */
export const co2From = (ph: number, kh: number, tempC: number): number =>
  10 ** (phFrom(kh, 1, tempC) - ph);

export type Co2Band = "natural" | "low" | "target" | "high" | "danger";
/** Upper ends in ppm. Fish are comfortable to 20, plants want 20 to 30, and 40 is listed as toxic by Merck. */
export const CO2_BANDS: readonly (readonly [Co2Band, number])[] = [
  ["natural", 10],
  ["low", 20],
  ["target", 30],
  ["high", 40],
  ["danger", Infinity],
];
export const co2Band = (ppm: number): Co2Band =>
  CO2_BANDS.find(([, to]) => ppm <= to)?.[0] ?? "danger";

/* -------------------------------------------------------------- hardness */

export type GhSource = "mix" | "gypsum";
/** Grams per 100 L for one degree. Mix: 20 g raises 3 dGH (Seachem's rate for Equilibrium). */
const MIX_G = 20 / 3;
/** 1 dGH is 0.1785 mmol/L. Three parts calcium sulphate dihydrate to one part Epsom salt by hardness. */
const GYPSUM_G = 0.1785 * 172.17 * 0.1 * 0.75;
const EPSOM_G = 0.1785 * 246.47 * 0.1 * 0.25;
/** 1 dKH is 0.357 meq/L of bicarbonate. */
const BAKING_SODA_G = 0.357 * 84.007 * 0.1;

export interface MixInput {
  litres: number;
  tap: { gh: number; kh: number };
  target: { gh: number; kh: number };
  source: GhSource;
}

export interface MixResult {
  tapL: number;
  /** Pure water: reverse osmosis or distilled. */
  roL: number;
  /** Grams, at most one of the two GH sources. */
  mixG: number;
  gypsumG: number;
  epsomG: number;
  sodaG: number;
}

/**
 * Recipe for new water. Pure water brings the harder of the two readings down first, then salts put back
 * whatever is missing. Works for pure water alone when the tap is given as 0.
 */
export function mixWater({ litres, tap, target, source }: MixInput): MixResult {
  const share = (from: number, to: number): number => (from > to ? to / from : 1);
  const tapShare =
    tap.gh <= 0 && tap.kh <= 0 ? 0 : Math.min(share(tap.gh, target.gh), share(tap.kh, target.kh));
  const per100 = positive(litres) / 100;
  const missingGh = Math.max(0, target.gh - tap.gh * tapShare);
  const missingKh = Math.max(0, target.kh - tap.kh * tapShare);
  return {
    tapL: litres * tapShare,
    roL: litres * (1 - tapShare),
    mixG: source === "mix" ? missingGh * MIX_G * per100 : 0,
    gypsumG: source === "gypsum" ? missingGh * GYPSUM_G * per100 : 0,
    epsomG: source === "gypsum" ? missingGh * EPSOM_G * per100 : 0,
    sodaG: missingKh * BAKING_SODA_G * per100,
  };
}

/* ------------------------------------------------------------------ salt */

export type SaltUse = "nitrite" | "recovery" | "ich";
export const SALT_USES: readonly SaltUse[] = ["nitrite", "recovery", "ich"];
const CHLORIDE_SHARE = 0.607;
/**
 * Milligrams of chloride per ppm of nitrite on a home kit. Extension guidance asks for 10 to 1 against nitrite
 * nitrogen, so this keeps a margin of three, as the library article does.
 */
const CHLORIDE_PER_NITRITE = 10;
/** The emergency dose in the library: about 100 mg/L of chloride. Weaker doses are hard to weigh and little cheaper. */
const NITRITE_FLOOR_G = 0.16;
/** Most that should go in on one day, g per litre. */
const SALT_STEP_G = 1.5;

export interface SaltResult {
  gPerL: number;
  grams: number;
  /** Equal parts, one a day, so the animals can adjust. */
  parts: number;
  /** Weight in each part. */
  eachG: number;
}

/**
 * Plain sodium chloride. `nitrite` is a kit reading in ppm and only matters for that use: chloride keeps nitrite out
 * of the gills, so without nitrite there is nothing to dose.
 */
export function saltDose(waterL: number, use: SaltUse, nitrite = 0): SaltResult {
  const forNitrite = (positive(nitrite) * CHLORIDE_PER_NITRITE) / CHLORIDE_SHARE / 1000;
  const gPerL = {
    nitrite: forNitrite > 0 ? Math.max(NITRITE_FLOOR_G, forNitrite) : 0,
    recovery: 1,
    ich: 4,
  }[use];
  const grams = positive(waterL) * gPerL;
  const parts = Math.max(1, Math.ceil(gPerL / SALT_STEP_G));
  return { gPerL, grams, parts, eachG: grams / parts };
}

/* --------------------------------------------------------------- cycling */

export type AmmoniaSource = "chloride" | "solution";
/** Weight of ammonium chloride that carries one gram of ammonia. */
const NH4CL_PER_NH3 = 53.49 / 17.031;
/** Degrees of carbonate hardness used per ppm of ammonia turned into nitrate: 2 equivalents per mole, 0.357 meq/L per degree. */
const KH_PER_NH3 = 2 / 17.031 / 0.357;
/** Above this both groups of bacteria slow down. */
export const CYCLE_MAX_PPM = 5;

export interface CycleResult {
  /** Grams of ammonium chloride, or millilitres of solution. */
  amount: number;
  addPpm: number;
  /** Carbonate hardness the bacteria use up to clear this dose. */
  khUsed: number;
  /** Baking soda that puts that hardness back, grams. */
  sodaG: number;
}

/** `percent` is the strength of an ammonia solution by weight. */
export function cycleDose(input: {
  waterL: number;
  targetPpm: number;
  nowPpm: number;
  source: AmmoniaSource;
  percent: number;
}): CycleResult {
  const addPpm = Math.max(0, input.targetPpm - positive(input.nowPpm));
  const grams = (addPpm * positive(input.waterL)) / 1000;
  const share = clamp(input.percent, 0, 35) / 100;
  // Density of ammonia solution falls almost evenly, from 1 to 0.88 at 35 percent.
  const gramsPerMl = share * (1 - 0.34 * share);
  const solution = gramsPerMl > 0 ? grams / gramsPerMl : 0;
  return {
    amount: input.source === "chloride" ? grams * NH4CL_PER_NH3 : solution,
    addPpm,
    khUsed: addPpm * KH_PER_NH3,
    sodaG: (addPpm * KH_PER_NH3 * BAKING_SODA_G * positive(input.waterL)) / 100,
  };
}

/* ------------------------------------------------------------ fertiliser */

export type FertiliserPlan = "ei" | "medium" | "lean";
/** Share of a full estimative index dose. */
export const EI_SHARE: Record<FertiliserPlan, number> = { ei: 1, medium: 0.6, lean: 0.3 };
/** Weekly additions of the full plan, ppm. */
export const EI_WEEKLY = {
  nitrate: 20,
  potassium: 30,
  phosphate: 3,
  magnesium: 10,
  iron: 0.5,
} as const;
export const EI_DOSES = 3;

const KNO3 = { perNitrate: 101.1 / 62.0, potassium: 39.1 / 101.1 };
const KH2PO4 = { perPhosphate: 136.09 / 94.97, potassium: 39.1 / 136.09 };
const K2SO4_PER_K = 174.26 / 78.2;
const EPSOM_PER_MG = 246.47 / 24.305;

/** Grams a week. */
export interface FertiliserResult {
  potassiumNitrate: number;
  monopotassiumPhosphate: number;
  potassiumSulphate: number;
  epsomSalt: number;
  traceMix: number;
}

export function fertiliserWeek(input: {
  waterL: number;
  plan: FertiliserPlan;
  /** Hard tap water already brings enough magnesium. */
  hardWater: boolean;
  /** Iron in the trace mix, percent by weight. */
  ironPercent: number;
}): FertiliserResult {
  const perPpm = (positive(input.waterL) / 1000) * EI_SHARE[input.plan];
  const nitrate = EI_WEEKLY.nitrate * KNO3.perNitrate;
  const phosphate = EI_WEEKLY.phosphate * KH2PO4.perPhosphate;
  const potassiumLeft =
    EI_WEEKLY.potassium - nitrate * KNO3.potassium - phosphate * KH2PO4.potassium;
  return {
    potassiumNitrate: nitrate * perPpm,
    monopotassiumPhosphate: phosphate * perPpm,
    potassiumSulphate: Math.max(0, potassiumLeft) * K2SO4_PER_K * perPpm,
    epsomSalt: input.hardWater ? 0 : EI_WEEKLY.magnesium * EPSOM_PER_MG * perPpm,
    traceMix: input.ironPercent > 0 ? (EI_WEEKLY.iron / (input.ironPercent / 100)) * perPpm : 0,
  };
}

/* ----------------------------------------------------------------- light */

export type LightNeed = "none" | "low" | "medium" | "high";
export const LIGHT_NEEDS: readonly LightNeed[] = ["none", "low", "medium", "high"];
/** PAR at the plant, in umol per square metre per second, and lumens per litre for tanks up to 45 cm deep. */
const LIGHT_BANDS: Record<
  Exclude<LightNeed, "none">,
  { par: [number, number]; lumens: [number, number] }
> = {
  low: { par: [15, 30], lumens: [10, 20] },
  medium: { par: [30, 60], lumens: [20, 40] },
  high: { par: [60, 120], lumens: [40, 60] },
};
/** Without added CO2, light above this feeds algae rather than plants. */
const PAR_CAP_WITHOUT_CO2 = 50;

export interface LightPlan {
  /** Null for a tank without plants: any light you like to look at. */
  par: readonly [number, number] | null;
  lumens: readonly [number, number] | null;
  hours: readonly [number, number];
  /** The plants want more light than the tank can use without added CO2. */
  capped: boolean;
}

export function lightPlan(input: {
  need: LightNeed;
  co2: boolean;
  /** The first two to three weeks after planting. */
  isNew: boolean;
  tankL: number;
}): LightPlan {
  const { need, co2, isNew, tankL } = input;
  if (need === "none") return { par: null, lumens: null, hours: [6, 8], capped: false };
  const settled: [number, number] = co2 ? [8, 9] : [7, 8];
  const capped = need === "high" && !co2;
  const { par, lumens } = LIGHT_BANDS[capped ? "medium" : need];
  return {
    par: capped ? [par[0], PAR_CAP_WITHOUT_CO2] : par,
    lumens: [lumens[0] * tankL, lumens[1] * tankL],
    hours: isNew ? [6, 6] : settled,
    capped,
  };
}

/* ---------------------------------------------------------------- floor */

export type FloorKind = "slab" | "timber" | "upstairs";
export const FLOOR_KINDS: readonly FloorKind[] = ["slab", "timber", "upstairs"];
export type FloorAdvice = "fine" | "place-well" | "get-advice";
/** Design load of a living room in the US residential code: 40 pounds per square foot. */
export const FLOOR_DESIGN_KG_PER_M2 = 195;

/** What the floor load article plans for each litre of tank, and the heaviest usual stand on top of that, kg. */
const PLANNED_LOAD = { perLitre: 1.5, stand: 80 } as const;

/**
 * Bands for sound timber floors from the floor load article. They go by gross litres. A set-up that weighs more than
 * the article plans for counts as the size that weighs as much, so pass its weight when it is known.
 */
export function floorAdvice(
  grossL: number,
  floor: FloorKind,
  weight?: { totalKg: number; standKg?: number },
): FloorAdvice {
  if (floor === "slab") return "fine";
  const loadedKg = weight
    ? weight.totalKg - Math.min(positive(weight.standKg ?? 0), PLANNED_LOAD.stand)
    : 0;
  const litres = Math.max(grossL, loadedKg / PLANNED_LOAD.perLitre);
  const [wellFrom, adviceFrom] = floor === "upstairs" ? [100, 200] : [210, 470];
  if (litres > adviceFrom) return "get-advice";
  return litres > wellFrom ? "place-well" : "fine";
}

/* ----------------------------------------------------------- electricity */

/** Share of the power of pumps and lamps that ends up warming the water. The same as budget.ts. */
const GEAR_HEAT_SHARE = 0.6;
const DAYS_PER_MONTH = 30.4;

export interface PowerInput {
  /** From heatLossPerDegree. */
  lossWPerC: number;
  waterC: number;
  roomC: number;
  filterW: number;
  lightW: number;
  lightHours: number;
  /** Air pump, CO2 valve and anything else that runs all day. */
  otherW: number;
  usdPerKwh: number;
}

export type PowerPart = "heater" | "filter" | "light" | "other";
export interface PowerResult {
  kwhPerMonth: number;
  usdPerMonth: number;
  usdPerYear: number;
  parts: Record<PowerPart, number>;
  heaterAverageW: number;
}

/** Monthly use in kWh by part, and what it costs. */
export function powerUse(input: PowerInput): PowerResult {
  const allDay = positive(input.filterW) + positive(input.otherW);
  const lampAverage = (positive(input.lightW) * clamp(input.lightHours, 0, 24)) / 24;
  const heaterAverageW = Math.max(
    0,
    positive(input.lossWPerC) * (input.waterC - input.roomC) -
      (allDay + lampAverage) * GEAR_HEAT_SHARE,
  );
  const kwh = (watts: number): number => (watts * 24 * DAYS_PER_MONTH) / 1000;
  const parts: Record<PowerPart, number> = {
    heater: kwh(heaterAverageW),
    filter: kwh(positive(input.filterW)),
    light: kwh(lampAverage),
    other: kwh(positive(input.otherW)),
  };
  const kwhPerMonth = parts.heater + parts.filter + parts.light + parts.other;
  const usdPerMonth = kwhPerMonth * positive(input.usdPerKwh);
  return {
    kwhPerMonth,
    usdPerMonth,
    usdPerYear: (usdPerMonth * 365) / DAYS_PER_MONTH,
    parts,
    heaterAverageW,
  };
}

/* ----------------------------------------------------------- evaporation */

/** Hardness that a tank drifts to when evaporated water is replaced from the tap. */
export function settledHardness(
  tapGh: number,
  topUpPerWeekL: number,
  changePerWeekL: number,
): number {
  if (topUpPerWeekL <= 0) return tapGh;
  if (changePerWeekL <= 0) return Infinity;
  return tapGh * (1 + topUpPerWeekL / changePerWeekL);
}

/* --------------------------------------------------------------- feeding */

export type LifeStage = "adult" | "growing" | "fry";
export const LIFE_STAGES: readonly LifeStage[] = ["adult", "growing", "fry"];
/** A length to start from for each life stage, cm. Only an example for fish that are still growing. */
export const startLengthCm = (adultCm: number, stage: LifeStage): number =>
  ({ adult: adultCm, growing: adultCm / 2, fry: Math.min(1, adultCm) })[stage];

/** Compared with the maintenance ration of an adult of the same weight. */
const STAGE_FACTOR: Record<LifeStage, number> = { adult: 1, growing: 1.5, fry: 3 };
/** A small pinch of flakes: the day's food of ten half-gram tetras. */
export const PINCH_G = 0.15;

/** Grams of dry food a day. `foodPerMass` comes from constantsFrom in chemistry.ts. */
export function feedGrams(input: {
  count: number;
  massG: number;
  stage: LifeStage;
  foodPerMass: number;
}): number {
  const each = input.foodPerMass * positive(input.massG) ** 0.8;
  return each * positive(input.count) * STAGE_FACTOR[input.stage];
}
