/**
 * Water chemistry of one tank, integrated in half-hour steps.
 *
 * State per litre of water: ammonia, nitrite and nitrate nitrogen, waste solids, two bacterial
 * colonies, carbonate hardness, general hardness, carbon dioxide and oxygen; plus water volume,
 * plant mass and an algae index.
 *
 *   food -> ammonia          Timmons & Ebeling: total ammonia nitrogen = food x protein x 0.092
 *   ammonia -> nitrite       Monod kinetics, first colony (AOB and comammox)
 *   nitrite -> nitrate       Monod kinetics, second colony (NOB), slowed by free ammonia
 *   both colonies            grow on what they oxidise, die back at a fixed rate, and are capped by
 *                            the surface that filter media, substrate, glass and plants offer
 *   plants                   take ammonium first, then nitrate
 *   carbonate hardness       two equivalents lost per nitrogen oxidised, one gained per ammonia excreted
 *   pH                       carbonic acid equilibrium from hardness and carbon dioxide
 *   gases                    surface exchange with a transfer velocity set by flow and air
 *
 * A colony is stored as the nitrogen it could oxidise per day at 25 C with everything in excess
 * (mg N/L/day). Growth yield then cancels out of the equations, so no biomass units are needed.
 *
 * Concentrations are mg N/L inside the model. Points report what a home test kit shows: ppm of
 * NH3 + NH4, NO2 and NO3.
 */
import { CHEMISTRY_COPY } from "../copy/chemistry";
import type { Kb } from "../data/kb";
import type { Material, Plant } from "../data/schema";
import { daysSince } from "./days";
import { bedLitres, hasBed, substrateLitres, surfaceAreaCm2, waterLitres } from "./geometry";
import { nitrateTarget } from "./limits";
import { animalsPresent, arrivalDay, stockingOrder } from "./order";
import { ADD_ANIMALS_JOB, newestReadings, TEST_IS_CURRENT_DAYS } from "./readings";
import { materialOfPiece } from "./pieces";
import { adultMassG, wasteEach } from "./stocking";
import { DIRT_ID, findSubstrate, splitBed } from "./substrate";
import {
  CLEAR_PPM,
  FREE_AMMONIA_LIMITS,
  isTrapped,
  SMALL_CHANGE,
  unionisedFraction,
  URGENT_PPM,
} from "./toxins";
import type {
  EquipmentSpec,
  LightLevel,
  Livestock,
  PlantLevel,
  TankDesign,
  TankSpec,
} from "./types";

/** mg of the ion a test kit reports per mg of nitrogen. */
const AMMONIA_PER_N = 1.216;
const NITRITE_PER_N = 3.284;
const NITRATE_PER_N = 4.427;
/** One milliequivalent per litre is 2.8 degrees of carbonate hardness; 1 mg N is 1/14 mmol. */
const DKH_PER_MG_N = 2.804 / 14.007;
const STEPS_PER_DAY = 48;
const DT = 1 / STEPS_PER_DAY;
/** Points are taken at 08:00, two hours before the lights come on, when oxygen is at its lowest. */
const LIGHTS_ON_HOUR = 2;

/** Doses in a row that must be gone within a day before a new filter counts as ready (article fishless-cycling). */
const PASSES_NEEDED = 2;
/**
 * Removal per square metre while a filter matures without animals, against that of a filter in use. The rate in the
 * knowledge base allows for clogged media and fish waste; the clean fixed media it cites remove 0.46 to 0.73 g, not 0.35.
 */
const CLEAN_MEDIA = 1.5;
/** Ammonia is topped up below this, ppm: 0.5 mg/L as nitrogen in the same article. */
const DOSE_BELOW_PPM = 0.6;
/** Days between doses while a ready filter waits for its first animals. The schedule asks for the same. */
const KEEP_FED_DAYS = 2;
/** And carbonate hardness is brought back to the target when it runs low, dKH. The schedule asks for the same. */
const CYCLE_KH = { low: 3, target: 4 } as const;
/** Water changed once a new filter is ready, percent. Brings nitrate under 20 ppm before any animal arrives. */
export const FLUSH_PERCENT = 80;

export interface ChemistryConstants {
  /** g dry food per day for an adult = this x (body mass in g) ^ 0.8. */
  foodPerMass: number;
  foodProtein: number;
  /** Ammonia nitrogen excreted per g of protein eaten. */
  excretedN: number;
  /** Nitrogen left in faeces and scraps per g of protein. */
  solidN: number;
  /** Share of the solids that breaks down per day at 25 C. */
  mineralisation: number;
  /** Growth and loss per day at 25 C, half-saturation in mg N/L and mg O2/L. */
  aobGrowth: number;
  aobLoss: number;
  aobHalf: number;
  aobOxygenHalf: number;
  nobGrowth: number;
  nobLoss: number;
  nobHalf: number;
  nobOxygenHalf: number;
  /** Free ammonia (mg N/L) that halves the second colony's speed. */
  nobAmmoniaInhibition: number;
  /** Growth factor per degree. */
  aobTheta: number;
  nobTheta: number;
  /** g of ammonia nitrogen a square metre of mature biofilm removes per day. */
  biofilmFlux: number;
  /** g oxygen used by the animals per g of food. */
  oxygenPerFood: number;
  /** Nitrogen a fully grown, densely planted floor takes up at medium light, mg N per square metre per day. */
  plantUptake: number;
  /** Litres lost per square metre of surface and day at 25 C in a heated room, the same as mm a day. */
  evaporationOpen: number;
  evaporationCovered: number;
}

/**
 * Growth, loss and half-saturation are one calibrated set and stay in code. They give a fishless start of about
 * five weeks at 25 C, inside the four to eight weeks of article fishless-cycling, and ammonia near zero
 * afterwards. The maximum rates
 * in the knowledge base (about 0.8 per day at 20 C) come from activated sludge and would finish a filter
 * in ten days. The low ammonia half-saturation reflects comammox Nitrospira, the main oxidiser in home
 * filters (Bartelme 2017, Kits 2017).
 * The rest are fallbacks for the parameters below, used when the knowledge base lacks them.
 */
const FALLBACK: ChemistryConstants = {
  foodPerMass: 0.018,
  foodProtein: 0.42,
  excretedN: 0.092,
  solidN: 0.035,
  mineralisation: 0.12,
  aobGrowth: 0.62,
  aobLoss: 0.15,
  aobHalf: 0.05,
  aobOxygenHalf: 0.5,
  nobGrowth: 0.54,
  nobLoss: 0.12,
  nobHalf: 0.045,
  nobOxygenHalf: 1.1,
  nobAmmoniaInhibition: 0.4,
  aobTheta: 1.08,
  nobTheta: 1.065,
  biofilmFlux: 0.3,
  oxygenPerFood: 0.4,
  plantUptake: 120,
  evaporationOpen: 2.5,
  evaporationCovered: 0.4,
};

/** Knowledge base parameter that replaces each fallback, and the factor from its unit to ours. */
const PARAMETERS: readonly (readonly [keyof ChemistryConstants, id: string, factor: number])[] = [
  ["foodProtein", "dry-feed-protein-fraction", 1],
  // g per kg of protein to g per g.
  ["excretedN", "tan-per-kg-protein", 0.001],
  ["oxygenPerFood", "oxygen-use-per-kg-feed", 1],
  ["biofilmFlux", "nitrification-rate-sponge", 1],
  ["aobOxygenHalf", "aob-half-saturation-oxygen", 1],
  ["nobOxygenHalf", "nob-half-saturation-oxygen", 1],
  ["aobTheta", "aob-temperature-theta", 1],
  ["nobTheta", "nob-temperature-theta", 1],
  // Measured over the whole floor of tanks with about half of it planted. Ours is per planted area.
  ["plantUptake", "plant-n-uptake-medium-light", 2],
  ["evaporationOpen", "evaporation-open-tank", 1],
  ["evaporationCovered", "evaporation-covered-tank", 1],
];

const resolved = new WeakMap<Kb, ChemistryConstants>();

/** Model constants, from the knowledge base where it has them. */
export function constantsFrom(kb: Kb): ChemistryConstants {
  const known = resolved.get(kb);
  if (known) return known;
  const constants = { ...FALLBACK };
  for (const [key, id, factor] of PARAMETERS) {
    const value = kb.parametersById.get(id)?.value;
    if (value !== undefined && value > 0) constants[key] = value * factor;
  }
  resolved.set(kb, constants);
  return constants;
}

export interface WaterChange {
  percent: number;
  everyDays: number;
}

export type ChemistryEvent =
  /** New daily food and waste, for example after adding fish. */
  | { day: number; type: "animals"; foodGPerDay: number; wasteFactor: number }
  /** The filter media in the tank changes. Bacteria living on lost media go with it. */
  | { day: number; type: "filter"; mediaM2: number; turnover: number }
  /** 1 = the normal ration, 2 = twice as much. */
  | { day: number; type: "feeding"; factor: number }
  | { day: number; type: "water-change"; percent: number }
  /** Test results replace the modelled values. */
  | {
      day: number;
      type: "reading";
      ammonia?: number;
      nitrite?: number;
      nitrate?: number;
      kh?: number;
      gh?: number;
    };

/** One group of new animals. */
export interface Arrival {
  /** Days after the filter is ready. */
  day: number;
  /** Its share of the waste of all planned animals, 0..1. */
  share: number;
}

export type ChemistryStart =
  | { kind: "mature"; nitrate?: number }
  /**
   * fishless: ammonia is dosed until the filter clears a dose in a day twice running, then the animals arrive in groups.
   * fish-in: every animal is present from the first day.
   */
  | {
      kind: "new";
      method: "fishless" | "fish-in";
      /** Share of a mature filter's media moved over, 0..1. */
      seed: number;
      dosePpm: number;
      /** Fishless only, soonest first. Without it, all animals arrive the day after the filter is ready. */
      arrivals?: Arrival[];
    };

export interface ChemistryInput {
  constants: ChemistryConstants;
  waterL: number;
  surfaceCm2: number;
  floorCm2: number;
  substrateDepthCm: number;
  tempC: number;
  ph: number;
  kh: number;
  gh: number;
  tap: { kh: number; gh: number; nitrate: number; ammonia: number };
  animals: { foodGPerDay: number; wasteFactor: number };
  filter: { mediaM2: number; turnover: number };
  airStone: boolean;
  lid: boolean;
  plants: { level: PlantLevel; /** 1 = average demand. */ appetite: number };
  light: { level: LightLevel; hours: number };
  co2: EquipmentSpec["co2"];
  /** Fresh soil can release ammonia. Only active aquasoil binds KH (activeDays). */
  soil: { ammoniaN: number; activeDays: number; organic?: boolean } | null;
  /** Carbonate hardness gained per day from limestone or shell in the tank. */
  mineralKhPerDay: number;
  waterChange: WaterChange;
  start: ChemistryStart;
  events: ChemistryEvent[];
}

export interface ChemistryPoint {
  day: number;
  /** "stocking" from the day a new filter is ready until the last group of animals is in. */
  phase: "cycling" | "stocking" | "running";
  /** Share of the planned animals' waste load that lives in the tank, 0..1. */
  stocked: number;
  /** Days on which the first and the last group arrive, known once the filter is ready. They may lie past the last point. */
  arrivals: { first: number; last: number } | null;
  /** Total ammonia, ppm, as a test kit reads it. */
  ammonia: number;
  /** The toxic, un-ionised part of it, ppm. */
  freeAmmonia: number;
  nitrite: number;
  nitrate: number;
  ph: number;
  kh: number;
  gh: number;
  /** Lowest oxygen of the day, mg/L. */
  oxygen: number;
  co2: number;
  /** Share of the planned animals' waste each colony can process, 0..1. */
  aob: number;
  nob: number;
  /** 0 = none, 1 = everything is covered. */
  algae: number;
  /** 0..1 of the planned plant mass. */
  plantMass: number;
  waterL: number;
  /** Percent of water changed on this day, after the reading. */
  waterChanged: number;
  /** Ammonia was dosed on this day, after the reading. */
  dosed: boolean;
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** Oxygen in fresh water in balance with air at sea level, mg/L (Benson and Krause 1984). */
export function oxygenSaturation(tempC: number): number {
  const t = tempC + 273.15;
  return Math.exp(
    -139.34411 + 1.575701e5 / t - 6.642308e7 / t ** 2 + 1.2438e10 / t ** 3 - 8.621949e11 / t ** 4,
  );
}

/** pH from carbonate hardness (degrees) and carbon dioxide (mg/L). */
export function phFrom(kh: number, co2: number, tempC: number): number {
  const kelvin = tempC + 273.15;
  const pK1 = 3404.71 / kelvin + 0.032786 * kelvin - 14.8435;
  const bicarbonate = Math.max(kh, 0.02) / 2.804;
  return pK1 + Math.log10((bicarbonate * 44.01) / Math.max(co2, 0.05));
}

const LIGHT_POWER: Record<LightLevel, number> = { low: 0.5, medium: 1, high: 1.5 };
const LIGHT_ALGAE: Record<LightLevel, number> = { low: 0.35, medium: 0.65, high: 1 };
const CO2_GROWTH: Record<EquipmentSpec["co2"], number> = { none: 1, liquid: 1.2, injected: 2 };
/** Share of a densely planted floor. */
const PLANT_COVER: Record<PlantLevel, number> = { none: 0, light: 0.2, moderate: 0.5, heavy: 1 };
/** Carbon dioxide an injected system holds during the light period, mg/L. */
const INJECTED_CO2 = 25;
const AIR_CO2 = 0.6;
/** mg O2 used while the waste that holds 1 mg of nitrogen rots, and mg O2 plants give off per mg of nitrogen they take up. */
const OXYGEN_PER_SOLID_N = 20;
const OXYGEN_PER_PLANT_N = 15;

/** Litres lost per day. Warmer water gives off more. */
const evaporation = (
  c: ChemistryConstants,
  surfaceCm2: number,
  lid: boolean,
  tempC: number,
): number =>
  (surfaceCm2 / 1e4) * (lid ? c.evaporationCovered : c.evaporationOpen) * 1.08 ** (tempC - 25);

export const evaporationLitres = (
  design: { tank: TankSpec; water: { tempC: number } },
  kb?: Kb,
): number =>
  evaporation(
    kb ? constantsFrom(kb) : FALLBACK,
    surfaceAreaCm2(design.tank),
    design.tank.lid,
    design.water.tempC,
  );

interface State {
  ammonia: number;
  nitrite: number;
  nitrate: number;
  solids: number;
  aob: number;
  nob: number;
  kh: number;
  gh: number;
  co2: number;
  oxygen: number;
  litres: number;
  plantMass: number;
  algae: number;
  soilN: number;
  /** Difference between the keeper's pH reading and the carbonate curve. */
  phShift: number;
}

/** What follows from the input and stays the same between events. */
interface Rates {
  /** Biofilm limit, mg N/L/day. */
  capacity: number;
  /** Gas exchange, per day. */
  exchange: number;
  /** Nitrogen in food per litre per day at the normal ration: excreted, and left as solids. */
  excreted: number;
  solids: number;
  respiration: number;
}

const loadOf = (r: Rates) => r.excreted + r.solids;

function ratesFor(input: ChemistryInput): Rates {
  const { constants: c, waterL } = input;
  const floorM2 = input.floorCm2 / 1e4;
  const surfaceM2 = input.surfaceCm2 / 1e4;
  // Only the top centimetre of the bed sees oxygen, and a little of the glass and leaves is colonised.
  const otherM2 =
    floorM2 * (input.substrateDepthCm > 0 ? 0.8 : 0) +
    floorM2 * 0.3 +
    floorM2 * PLANT_COVER[input.plants.level] * 0.8;
  // Metres per day: still water about 0.4, a rippled surface 1.5 to 2.4, an air stone adds about 1.5.
  const velocity = 0.4 + 0.25 * Math.min(input.filter.turnover, 8) + (input.airStone ? 1.5 : 0);
  const protein = input.animals.foodGPerDay * 1000 * c.foodProtein;
  return {
    capacity: ((input.filter.mediaM2 + otherM2) * c.biofilmFlux * 1000) / waterL,
    exchange: ((velocity * surfaceM2) / (waterL / 1000)) * 1.024 ** (input.tempC - 20),
    excreted: (protein * c.excretedN * input.animals.wasteFactor) / waterL,
    solids: (protein * c.solidN * input.animals.wasteFactor) / waterL,
    respiration: (input.animals.foodGPerDay * 1000 * c.oxygenPerFood) / waterL,
  };
}

/** Response of the bacteria to acidity: half speed at pH 5.7, full from about 7 to 8.5. */
const phResponse = (ph: number) => 1 / (1 + 10 ** (1.2 * (5.7 - ph)) + 10 ** (ph - 9.8));
const heatResponse = (theta: number, tempC: number) =>
  theta ** (tempC - 25) / (1 + Math.exp((tempC - 38) / 1.5));

/** The colony a steady load supports: growth on that load equals losses. */
function steadyColony(load: number, growth: number, loss: number, capacity: number): number {
  if (load <= 0 || capacity <= 0) return 0;
  return (growth * load) / (loss + (growth * load) / capacity);
}

function initialState(input: ChemistryInput, r: Rates): State {
  const { constants: c, start } = input;
  const load = loadOf(r);
  // Tap water that has stood is in balance with the air. A stocked tank holds a little more carbon dioxide.
  const co2 = AIR_CO2 + (start.kind === "mature" ? (r.respiration * 1.24 * 1.3) / r.exchange : 0);
  const base = {
    solids: r.solids / c.mineralisation,
    kh: input.kh,
    gh: input.gh,
    co2,
    oxygen: Math.max(0.5, oxygenSaturation(input.tempC) - (r.respiration * 1.3) / r.exchange),
    litres: input.waterL,
    algae: 0.05,
    soilN: 0,
    // Humic acids, dissolved gas and test error put most readings slightly off the curve. Keeping the
    // difference makes the first point match what the keeper measured.
    phShift: clamp(input.ph - phFrom(input.kh, co2, input.tempC), -1.2, 1.2),
  };
  if (start.kind === "mature")
    return {
      ...base,
      ammonia: 0.02,
      nitrite: 0.01,
      nitrate: (start.nitrate ?? input.tap.nitrate) / NITRATE_PER_N,
      aob: steadyColony(load, c.aobGrowth, c.aobLoss, r.capacity),
      nob: steadyColony(load, c.nobGrowth, c.nobLoss, r.capacity),
      plantMass: 1,
    };
  // A few cells arrive with tap water, plants and hands. Seeded media brings a working colony.
  return {
    ...base,
    ammonia: input.tap.ammonia / AMMONIA_PER_N,
    nitrite: 0,
    nitrate: input.tap.nitrate / NITRATE_PER_N,
    solids: 0,
    aob: 0.004 + start.seed * r.capacity * 0.35,
    nob: 0.0014 + start.seed * r.capacity * 0.3,
    plantMass: 0.35,
    soilN: input.soil?.ammoniaN ?? 0,
  };
}

function changeWater(s: State, input: ChemistryInput, percent: number): void {
  const p = clamp(percent / 100, 0, 1);
  // The volume out is replaced, and evaporated water is made up at the same time.
  const kept = s.litres * (1 - p);
  const fresh = input.waterL - kept;
  const mix = (inTank: number, inTap: number) => (inTank * kept + inTap * fresh) / input.waterL;
  s.ammonia = mix(s.ammonia, input.tap.ammonia / AMMONIA_PER_N);
  s.nitrite = mix(s.nitrite, 0);
  s.nitrate = mix(s.nitrate, input.tap.nitrate / NITRATE_PER_N);
  s.kh = mix(s.kh, input.tap.kh);
  s.gh = mix(s.gh, input.tap.gh);
  s.co2 = mix(s.co2, 2);
  s.oxygen = mix(s.oxygen, oxygenSaturation(input.tempC));
  // Gravel cleaning lifts out about twice the share of solids that the water alone would.
  s.solids *= 1 - Math.min(0.8, p * 2);
  s.litres = input.waterL;
}

interface Run {
  points: ChemistryPoint[];
  state: State;
}

function run(
  given: ChemistryInput,
  days: number,
  from?: State,
  /** Ends the run early. */
  enough?: (point: ChemistryPoint) => boolean,
): Run {
  // Events change the working copy only.
  const input: ChemistryInput = {
    ...given,
    animals: { ...given.animals },
    filter: { ...given.filter },
  };
  const c = input.constants;
  const { start } = input;
  let rates = ratesFor(input);
  const fullLoad = Math.max(
    loadOf(rates),
    start.kind === "new" ? start.dosePpm / AMMONIA_PER_N / 3 : 0.01,
  );
  const s: State = from ? { ...from } : initialState(input, rates);

  const aobHeat = heatResponse(c.aobTheta, input.tempC);
  const nobHeat = heatResponse(c.nobTheta, input.tempC);
  const saturation = oxygenSaturation(input.tempC);
  const plantHeat = clamp(1.06 ** (input.tempC - 25), 0.4, 1.3);
  const cover = PLANT_COVER[input.plants.level];
  const floorM2 = input.floorCm2 / 1e4;
  const lightDose = LIGHT_POWER[input.light.level] * clamp(input.light.hours / 8, 0, 1.5);
  const growthDrive = lightDose * CO2_GROWTH[input.co2] * plantHeat;
  const plantDemand = c.plantUptake * floorM2 * cover * input.plants.appetite * growthDrive;
  const algaeLight = LIGHT_ALGAE[input.light.level] * clamp(input.light.hours / 8, 0, 1.8) ** 1.3;
  const evaporationL = evaporation(c, input.surfaceCm2, input.lid, input.tempC);
  const soilActiveDays = input.soil?.activeDays ?? 0;

  let phase: ChemistryPoint["phase"] = start.kind === "mature" || from ? "running" : "cycling";
  const fishless = phase === "cycling" && start.kind === "new" && start.method === "fishless";
  const groups = (start.kind === "new" && start.arrivals) || [];
  const first = groups[0]?.day ?? 1;
  const last = groups[groups.length - 1]?.day ?? 1;
  let stocked = fishless ? 0 : 1;
  let feeding = 1;
  let readyDay = 0;
  let lastDose = -Infinity;
  /** Doses in a row that were gone a day later. */
  let passes = 0;
  let lastChange = 0;

  const change = (percent: number, point: ChemistryPoint) => {
    changeWater(s, input, percent);
    point.waterChanged = Math.max(point.waterChanged, percent);
    lastChange = point.day;
  };

  const dose = (point: ChemistryPoint, ppmAmmonia: number) => {
    s.ammonia = ppmAmmonia / AMMONIA_PER_N;
    lastDose = point.day;
    point.dosed = true;
  };
  /** Dosed ammonia uses up carbonate hardness. A little bicarbonate restores it before the bacteria stall. */
  const restoreHardness = () => {
    if (s.kh < CYCLE_KH.low) s.kh = CYCLE_KH.target;
  };

  const read = (e: Extract<ChemistryEvent, { type: "reading" }>) => {
    // A clean reading where the model still expects a spike means the colony is ahead of the model.
    const need = loadOf(rates) * 1.5;
    if (e.ammonia !== undefined) {
      if (e.ammonia < CLEAR_PPM && s.ammonia * AMMONIA_PER_N > 0.5) s.aob = Math.max(s.aob, need);
      s.ammonia = e.ammonia / AMMONIA_PER_N;
    }
    if (e.nitrite !== undefined) {
      if (e.nitrite < CLEAR_PPM && s.nitrite * NITRITE_PER_N > 0.5) s.nob = Math.max(s.nob, need);
      s.nitrite = e.nitrite / NITRITE_PER_N;
    }
    if (e.nitrate !== undefined) s.nitrate = e.nitrate / NITRATE_PER_N;
    if (e.kh !== undefined) s.kh = e.kh;
    if (e.gh !== undefined) s.gh = e.gh;
  };

  const apply = (e: ChemistryEvent, point: ChemistryPoint) => {
    if (e.type === "animals") {
      input.animals = { foodGPerDay: e.foodGPerDay, wasteFactor: e.wasteFactor };
      rates = ratesFor(input);
    } else if (e.type === "filter") {
      const before = rates.capacity;
      const lost = Math.max(0, input.filter.mediaM2 - e.mediaM2);
      const share = (lost * c.biofilmFlux * 1000) / input.waterL / before;
      s.aob *= 1 - share;
      s.nob *= 1 - share;
      input.filter = { mediaM2: e.mediaM2, turnover: e.turnover };
      rates = ratesFor(input);
    } else if (e.type === "feeding") {
      feeding = e.factor;
    } else if (e.type === "water-change") {
      change(e.percent, point);
    }
  };

  /** Everything a keeper decides once a day. */
  const morning = (point: ChemistryPoint) => {
    const { day } = point;
    for (const e of input.events) if (e.day === day) apply(e, point);

    if (phase === "cycling" && start.kind === "new") {
      const ammonia = s.ammonia * AMMONIA_PER_N;
      const nitrite = s.nitrite * NITRITE_PER_N;
      const clear = ammonia < CLEAR_PPM && nitrite < CLEAR_PPM;
      if (start.method === "fishless") {
        if (day - lastDose === 1) passes = clear ? passes + 1 : 0;
        // Fresh potting soil supplies nitrogen first. Defer the usual fishless test until it settles.
        if (input.soil?.organic && (day < SOIL_SETTLING_DAYS || !clear)) {
          if (day - lastChange >= input.waterChange.everyDays)
            change(input.waterChange.percent, point);
          return;
        }
        if (passes >= PASSES_NEEDED) {
          phase = "stocking";
          readyDay = day;
        } else {
          if (ammonia < DOSE_BELOW_PPM && nitrite < 2) dose(point, start.dosePpm);
          restoreHardness();
          return;
        }
      } else {
        const need = loadOf(rates);
        if (day > 3 && s.aob > need && s.nob > need && clear) phase = "running";
        if (day - lastChange >= input.waterChange.everyDays)
          change(input.waterChange.percent, point);
        return;
      }
    }
    if (phase === "stocking" && start.kind === "new") {
      const since = day - readyDay;
      for (const group of groups) if (group.day === since) stocked += group.share;
      if (since >= last) {
        stocked = 1;
        phase = "running";
      } else if (since === first - 1) {
        if (s.nitrate * NITRATE_PER_N > 15) change(FLUSH_PERCENT, point);
      } else if (since < first) {
        // The bacteria need food until the first animals bring it.
        if (day - lastDose >= KEEP_FED_DAYS) dose(point, start.dosePpm);
        restoreHardness();
      }
    }
    if (day - lastChange >= input.waterChange.everyDays) change(input.waterChange.percent, point);
  };

  const step = (day: number, hour: number) => {
    const ph = phFrom(s.kh, s.co2, input.tempC) + s.phShift;
    const free = s.ammonia * unionisedFraction(ph, input.tempC);
    const acid = phResponse(ph);
    const lit = hour >= LIGHTS_ON_HOUR && hour < LIGHTS_ON_HOUR + input.light.hours;
    const concentration = input.waterL / s.litres;

    const eaten = Math.min(feeding, 1.3);
    const excreted = rates.excreted * stocked * eaten * concentration;
    const mineralised = s.solids * c.mineralisation * aobHeat;
    const leached = s.soilN * 0.1;
    s.soilN -= leached * DT;
    // Food beyond a third over the normal ration is not eaten and rots with all of its nitrogen.
    const scraps = ((feeding - eaten) * stocked * rates.excreted * 0.16) / c.excretedN;
    s.solids += (rates.solids * stocked * eaten + scraps - mineralised) * DT;

    const aobSpeed = aobHeat * acid * (s.oxygen / (s.oxygen + c.aobOxygenHalf));
    const nobSpeed =
      nobHeat *
      acid *
      (s.oxygen / (s.oxygen + c.nobOxygenHalf)) *
      (1 / (1 + free / c.nobAmmoniaInhibition));

    // Uptake terms are linearised and solved implicitly, which keeps every concentration positive at any load.
    const demand = (plantDemand * s.plantMass) / s.litres;
    const aobPull = (s.aob * aobSpeed) / (c.aobHalf + s.ammonia);
    const plantPull = demand / (0.04 + s.ammonia);
    const ammonia =
      (s.ammonia + (excreted + mineralised + leached) * DT) / (1 + (aobPull + plantPull) * DT);
    const oxidised = aobPull * ammonia;
    const ammoniumTaken = plantPull * ammonia;

    const nobPull = (s.nob * nobSpeed) / (c.nobHalf + s.nitrite);
    const nitrite = (s.nitrite + oxidised * DT) / (1 + nobPull * DT);
    const finished = nobPull * nitrite;

    const nitratePull = Math.max(0, demand - ammoniumTaken) / (0.3 + s.nitrate);
    // Deep beds lose a little nitrate to denitrification in their airless layer.
    const denitrifyPull =
      (clamp(input.substrateDepthCm - 3, 0, 6) * 3 * floorM2) / s.litres / (1 + s.nitrate);
    const nitrate = (s.nitrate + finished * DT) / (1 + (nitratePull + denitrifyPull) * DT);
    const nitrateTaken = nitratePull * nitrate;

    const aobFill = ammonia / (c.aobHalf + ammonia);
    const nobFill = nitrite / (c.nobHalf + nitrite);
    const capacity = rates.capacity * (fishless && stocked === 0 ? CLEAN_MEDIA : 1);
    s.aob +=
      s.aob *
      (c.aobGrowth * aobSpeed * aobFill * (1 - s.aob / capacity) - c.aobLoss * aobHeat) *
      DT;
    s.nob +=
      s.nob *
      (c.nobGrowth * nobSpeed * nobFill * (1 - s.nob / capacity) - c.nobLoss * nobHeat) *
      DT;
    // A trace always survives on wet surfaces.
    s.aob = Math.max(s.aob, 0.001);
    s.nob = Math.max(s.nob, 0.0005);

    const equivalents =
      excreted +
      mineralised -
      2 * oxidised -
      ammoniumTaken +
      nitrateTaken +
      denitrifyPull * nitrate;
    let kh = s.kh + equivalents * DKH_PER_MG_N * DT;
    kh += input.mineralKhPerDay * Math.max(0, 1 - s.kh / 14) * DT;
    if (day < soilActiveDays)
      kh -= Math.max(0, s.kh - 0.6) * 0.25 * (1 - day / soilActiveDays) * DT;
    s.kh = Math.max(0.02, kh);

    const photosynthesis = lit
      ? ((demand * OXYGEN_PER_PLANT_N * 24) / Math.max(input.light.hours, 1)) *
        (s.co2 / (s.co2 + 1.5))
      : 0;
    const plantRespiration = demand * OXYGEN_PER_PLANT_N * 0.25;
    // Soil microbes also consume oxygen and return CO2. Reuse the waste breakdown estimate
    // for the organic fraction only. Actual soil composition is unknown (docs/walstad.md).
    const rotting = (mineralised + (input.soil?.organic ? leached : 0)) * OXYGEN_PER_SOLID_N;
    const oxygenUse =
      rates.respiration * stocked + rotting + plantRespiration + 3.43 * oxidised + 1.14 * finished;
    const carbonOut = (rates.respiration * stocked + rotting + plantRespiration) * 1.24;
    s.oxygen = Math.max(
      0,
      (s.oxygen + (photosynthesis - oxygenUse + rates.exchange * saturation) * DT) /
        (1 + rates.exchange * DT),
    );
    const injected = input.co2 === "injected" && lit ? rates.exchange * INJECTED_CO2 : 0;
    s.co2 = Math.max(
      0.1,
      (s.co2 + (carbonOut + injected + rates.exchange * AIR_CO2 - photosynthesis * 1.375) * DT) /
        (1 + rates.exchange * DT),
    );

    s.ammonia = ammonia;
    s.nitrite = nitrite;
    s.nitrate = nitrate;

    if (cover > 0) {
      const fed = (s.nitrate + s.ammonia) / (0.2 + s.nitrate + s.ammonia);
      s.plantMass = clamp(
        s.plantMass + 0.06 * growthDrive * fed * s.plantMass * (1 - s.plantMass) * DT,
        0.05,
        1,
      );
    }
    const nitratePpm = s.nitrate * NITRATE_PER_N;
    const food = 0.25 + (0.75 * nitratePpm) / (nitratePpm + 15) + Math.min(0.4, s.ammonia * 0.25);
    const shade = 1 - 0.7 * cover * s.plantMass;
    s.algae += ((clamp(algaeLight * food * shade, 0, 1) - s.algae) / 12) * DT;

    // Evaporation removes water and leaves everything dissolved behind. The level is made up at 97 percent.
    const left = s.litres - evaporationL * DT;
    const thicker = s.litres / left;
    s.litres = left;
    s.ammonia *= thicker;
    s.nitrite *= thicker;
    s.nitrate *= thicker;
    s.kh *= thicker;
    s.gh *= thicker;
    if (s.litres < input.waterL * 0.97) changeWater(s, input, 0);
  };

  const progress = (): Pick<ChemistryPoint, "phase" | "stocked" | "arrivals"> => ({
    phase,
    stocked,
    arrivals:
      fishless && groups.length && phase !== "cycling"
        ? { first: readyDay + first, last: readyDay + last }
        : null,
  });

  const sample = (day: number): ChemistryPoint => {
    const ph = phFrom(s.kh, s.co2, input.tempC) + s.phShift;
    const ammonia = s.ammonia * AMMONIA_PER_N;
    const need = Math.max(phase === "running" ? loadOf(rates) : fullLoad, 0.01);
    return {
      day,
      ...progress(),
      ammonia,
      freeAmmonia: ammonia * unionisedFraction(ph, input.tempC),
      nitrite: s.nitrite * NITRITE_PER_N,
      nitrate: s.nitrate * NITRATE_PER_N,
      ph,
      kh: s.kh,
      gh: s.gh,
      oxygen: s.oxygen,
      co2: s.co2,
      aob: clamp(s.aob / need, 0, 1),
      nob: clamp(s.nob / need, 0, 1),
      algae: s.algae,
      plantMass: cover > 0 ? s.plantMass : 0,
      waterL: s.litres,
      waterChanged: 0,
      dosed: false,
    };
  };

  const points: ChemistryPoint[] = [];
  for (let day = 0; day <= days; day += 1) {
    for (const e of input.events) if (e.day === day && e.type === "reading") read(e);
    const point = sample(day);
    points.push(point);
    if (day === days || enough?.(point)) break;
    morning(point);
    Object.assign(point, progress());
    for (let i = 0; i < STEPS_PER_DAY; i += 1) step(day, (i * 24) / STEPS_PER_DAY);
  }
  return { points, state: s };
}

/** Runs the model and returns one point per day, from day 0 to `days`. */
export function simulate(input: ChemistryInput, days: number): ChemistryPoint[] {
  return run(input, Math.max(0, Math.round(days))).points;
}

/** Media surface that carries bacteria, square metres per 100 L of tank at the standard size of each filter. */
const MEDIA_M2_PER_100L: Record<EquipmentSpec["filterType"], number> = {
  sponge: 0.5,
  hob: 0.6,
  internal: 0.5,
  canister: 2,
  matten: 2.4,
  sump: 3.5,
  none: 0,
};
const STRENGTH_MEDIA: Record<EquipmentSpec["filterStrength"], number> = {
  standard: 1,
  heavy: 1.5,
  "very-heavy": 2,
};
/** Dry food the whole stock gets on an ordinary day, with the average waste factor weighted by food. */
export function dailyFood(
  design: TankDesign,
  kb: Kb,
): { foodGPerDay: number; wasteFactor: number } {
  const { foodPerMass } = constantsFrom(kb);
  let foodGPerDay = 0;
  let waste = 0;
  for (const { speciesId, count } of design.livestock) {
    const species = kb.speciesById.get(speciesId);
    if (!species || count <= 0) continue;
    const food = foodPerMass * adultMassG(species) ** 0.8 * count;
    foodGPerDay += food;
    waste += food * species.wasteFactor;
  }
  return { foodGPerDay, wasteFactor: foodGPerDay > 0 ? waste / foodGPerDay : 1 };
}

/** The groups of the stocking order, on the days the schedule gives them. */
function arrivalsOf(design: TankDesign, kb: Kb): Arrival[] {
  const waste = (animals: Livestock[]): number =>
    animals.reduce((sum, { speciesId, count }) => {
      const species = kb.speciesById.get(speciesId);
      return species && count > 0 ? sum + wasteEach(species) * count : sum;
    }, 0);
  const all = waste(design.livestock);
  return stockingOrder(design, kb).map((stage) => ({
    day: arrivalDay(stage),
    share: waste(stage.animals) / all,
  }));
}

/** The substrate record, if there is any in the tank. Older designs may name it in everyday words. */
export function substrateOf(design: TankDesign, kb: Kb): Material | undefined {
  if (!hasBed(design)) return undefined;
  const known = findSubstrate(design.substrateId, kb.materialsById);
  if (known) return known;
  const named = kb.findMaterial(design.substrateId.replaceAll("-", " "))?.item;
  return named?.type === "substrate" ? named : undefined;
}

/** Clay soils for planted tanks bind carbonate hardness until they are spent. */
const isActiveSoil = (m: Material): boolean =>
  m.type === "substrate" && m.ph === "lowers" && m.hardness === "lowers";

/** Ammonia nitrogen that a litre of fresh, fertilised soil releases over its first weeks, mg. */
const SOIL_AMMONIA_MG_PER_L = 33;

/** A minimum observation period for newly flooded potting soil, never a stocking date. */
const SOIL_SETTLING_DAYS = 14;

export function freshSoil(design: TankDesign, now = new Date()): boolean {
  return (
    design.substrateId === DIRT_ID &&
    hasBed(design) &&
    design.status !== "running" &&
    (design.status === "planning" ||
      !design.startedAt ||
      daysSince(design.startedAt, now) < SOIL_SETTLING_DAYS)
  );
}

function newSoil(
  design: TankDesign,
  material: Material | undefined,
  waterL: number,
): ChemistryInput["soil"] {
  if (design.status === "running" || !material) return null;
  if (material.id === DIRT_ID) {
    const { baseL } = splitBed(material.id, bedLitres(design), design.tank);
    return { organic: true, ammoniaN: (SOIL_AMMONIA_MG_PER_L * baseL) / waterL, activeDays: 0 };
  }
  if (!isActiveSoil(material)) return null;
  const { frontCm, backCm } = design.scene.substrate;
  const litres = substrateLitres(design.tank, frontCm, backCm);
  return {
    ammoniaN: material.nutrientRich ? (SOIL_AMMONIA_MG_PER_L * litres) / waterL : 0,
    activeDays: (material.activeMonths ?? 12) * 30,
  };
}

/** Stones of the kinds placed in the scene that dissolve slowly and raise hardness. */
const dissolvingStones = ({ scene }: TankDesign, kb: Kb): number =>
  scene.items.filter(
    ({ kind, asset }) =>
      (kind === "hardscape" || kind === "decor") &&
      materialOfPiece(asset, kb)?.hardness === "raises",
  ).length;

function plantAppetite(design: TankDesign, kb: Kb): number {
  let sum = 0;
  let n = 0;
  for (const { plantId, count } of design.plants) {
    const plant: Plant | undefined = kb.plantsById.get(plantId);
    if (!plant) continue;
    sum += plant.nutrientUptake * count;
    n += count;
  }
  return n ? sum / n / 3 : 1;
}

/** Chloramine leaves ammonia behind once a conditioner has broken it, ppm. */
const CHLORAMINE_AMMONIA_PPM = 0.6;

/** The shortest time a filter takes without help, days, when the knowledge base does not say. */
const SHORTEST_START = 21;

/**
 * How a new filter was started, as far as the plan knows. Animals with a date were in the tank before the plan was.
 * The first group of the schedule follows a fishless start, unless it went in sooner than a filter can be ready.
 */
export function startMethod(design: TankDesign, kb: Kb): "fishless" | "fish-in" {
  if (design.status !== "cycling") return "fishless";
  if (design.livestock.some((l) => l.count > 0 && l.addedAt)) return "fish-in";
  const added = Object.entries(design.tasksDone)
    .filter(([id]) => id.startsWith(ADD_ANIMALS_JOB))
    .map(([, at]) => Date.parse(at));
  if (!added.length) return "fishless";
  const days = (Math.min(...added) - Date.parse(design.startedAt ?? "")) / DAY_MS;
  const shortest = kb.parametersById.get("biofilter-maturation-time")?.low ?? SHORTEST_START;
  return days >= shortest ? "fishless" : "fish-in";
}

/** Turns a saved design into model input. A running tank starts mature, anything else starts new. */
export function chemistryInput(
  design: TankDesign,
  kb: Kb,
  options: ForecastOptions = {},
): ChemistryInput {
  const { tank, water, equipment, scene } = design;
  const waterL = waterLitres(design);
  const surfaceCm2 = surfaceAreaCm2(tank);
  const substrate = substrateOf(design, kb);
  const running = design.status === "running";
  const method = options.method ?? startMethod(design, kb);
  // Unless someone asks about a start with every animal, the ones still to come wait for the filter.
  const present =
    running || options.method || method === "fishless" ? [] : animalsPresent(design, kb);
  return {
    constants: constantsFrom(kb),
    waterL,
    surfaceCm2,
    floorCm2: surfaceCm2,
    substrateDepthCm: (scene.substrate.frontCm + scene.substrate.backCm) / 2,
    tempC: water.tempC,
    ph: water.ph,
    kh: water.kh,
    gh: water.gh,
    tap: {
      kh: water.kh,
      gh: water.gh,
      nitrate: water.tapNitrate,
      ammonia: water.tapTreatment === "chloramine" ? CHLORAMINE_AMMONIA_PPM : 0,
    },
    animals: dailyFood(present.length ? { ...design, livestock: present } : design, kb),
    filter: {
      mediaM2:
        (MEDIA_M2_PER_100L[equipment.filterType] *
          STRENGTH_MEDIA[equipment.filterStrength] *
          waterL) /
        100,
      turnover: equipment.filterType === "none" ? 0 : equipment.turnover,
    },
    airStone: equipment.airStone || equipment.filterType === "sponge",
    lid: tank.lid,
    plants: { level: design.plantLevel, appetite: plantAppetite(design, kb) },
    light: { level: equipment.lightLevel, hours: equipment.lightHours },
    co2: equipment.co2,
    // A running tank's measured pH and hardness already include what its soil does.
    soil: newSoil(design, substrate, waterL),
    mineralKhPerDay: running
      ? 0
      : (substrate?.hardness === "raises" ? 0.08 : 0) + 0.01 * dissolvingStones(design, kb),
    waterChange: options.waterChange ?? plannedWaterChange(design, kb),
    start: running
      ? { kind: "mature" }
      : {
          kind: "new",
          method,
          seed: clamp(options.seed ?? 0, 0, 1),
          dosePpm: 2,
          arrivals: arrivalsOf(design, kb),
        },
    events: options.events ?? [],
  };
}

/** Fish tanks are planned with room to spare below their target. */
const PLANNED_NITRATE = 30;
/** With tap water this close to a target, ppm, water changes alone would hardly get there. */
const TAP_MARGIN = 5;

/**
 * Highest nitrate the planned water changes allow. Tap water close to the target cannot reach it, however much
 * is changed, so the plan then aims for 10 ppm above the tap.
 */
export function plannedNitrate(design: TankDesign, kb: Kb): number {
  const aim = Math.min(PLANNED_NITRATE, nitrateTarget(design, kb));
  const { tapNitrate } = design.water;
  return tapNitrate > aim - TAP_MARGIN ? tapNitrate + 10 : aim;
}

/**
 * Water change that keeps nitrate under the planned level at its weekly high, from the food going in and what the
 * plants take out. High light with injected CO2 gets the usual half per week, which also resets fertiliser.
 */
export function plannedWaterChange(design: TankDesign, kb: Kb): WaterChange {
  const { equipment, water } = design;
  if (equipment.co2 === "injected" && equipment.lightLevel === "high")
    return { percent: 50, everyDays: 7 };
  const aim = plannedNitrate(design, kb);
  const { percent } = waterChangeFor(aim, {
    nitrate: aim,
    tapNitrate: water.tapNitrate,
    risePerDay: nitrateRise(design, kb),
  }).weekly;
  if (percent > 50)
    return { percent: clamp(Math.ceil(percent / 2 / 5) * 5, 30, 50), everyDays: 3.5 };
  return { percent: Math.max(20, percent), everyDays: 7 };
}

/** Nitrate gained per day at full stock after the plants have had their share, ppm. */
export function nitrateRise(design: TankDesign, kb: Kb): number {
  const c = constantsFrom(kb);
  const { foodGPerDay, wasteFactor } = dailyFood(design, kb);
  const litres = waterLitres(design);
  const made =
    (foodGPerDay * 1000 * c.foodProtein * (c.excretedN + c.solidN * 0.6) * wasteFactor) / litres;
  const { lightLevel, lightHours, co2 } = design.equipment;
  const taken =
    (c.plantUptake *
      (surfaceAreaCm2(design.tank) / 1e4) *
      PLANT_COVER[design.plantLevel] *
      plantAppetite(design, kb) *
      LIGHT_POWER[lightLevel] *
      clamp(lightHours / 8, 0, 1.5) *
      CO2_GROWTH[co2]) /
    litres;
  return Math.max(0, made - taken) * NITRATE_PER_N;
}

/**
 * Animals adapt to old water, so nitrate above this comes down over one to two weeks, in changes of 25 to 30% every two
 * or three days (articles nitrate-targets and reading-test-results).
 */
export const OLD_WATER_PPM = 80;
const OLD_WATER_ROUTINES = [
  { percent: 25, everyDays: 3 },
  { percent: 30, everyDays: 2 },
] as const;
const TWO_WEEKS = 14;

export interface WaterChangeAdvice {
  /** One change now that would bring nitrate down to the target. Null when tap water is above the target. */
  percent: number | null;
  /** The changes to make: one, or several smaller ones when it takes more than half a tank or the water is old. */
  steps: number[];
  /** Days between the steps. */
  everyDays: number;
  /** Weekly change that keeps the reading before each change at or below the target. */
  weekly: { percent: number; reachable: boolean };
}

/** How much water to change to reach a nitrate target, and to stay there. */
export function waterChangeFor(
  targetNitrate: number,
  now: { nitrate: number; tapNitrate: number; risePerDay?: number },
): WaterChangeAdvice {
  const { nitrate, tapNitrate, risePerDay = 0 } = now;
  const room = targetNitrate - tapNitrate;
  const rise = risePerDay * 7;
  const weekly =
    room <= 0
      ? { percent: 100, reachable: rise === 0 }
      : {
          percent: Math.min(100, Math.ceil(((rise / room) * 100) / 5) * 5),
          reachable: rise <= room,
        };
  if (nitrate <= targetNitrate) return { percent: 0, steps: [], everyDays: 1, weekly };
  if (room <= 0) return { percent: null, steps: [], everyDays: 1, weekly };
  const share = (nitrate - targetNitrate) / (nitrate - tapNitrate);
  const percent = Math.ceil(share * 100);
  // Changes of p in a row leave (1 - p) ^ n of the excess.
  const changes = (most: number): number =>
    Math.max(1, Math.ceil(Math.log(1 - Math.min(share, 0.999)) / Math.log(1 - most) - 1e-9));
  const [, { percent: atOnce }] = OLD_WATER_ROUTINES;
  if (nitrate > OLD_WATER_PPM && percent > atOnce) {
    const [gentle, brisk] = OLD_WATER_ROUTINES.map((routine) => ({
      steps: Array.from({ length: changes(routine.percent / 100) }, () => routine.percent),
      everyDays: routine.everyDays,
    }));
    const inTime = (gentle.steps.length - 1) * gentle.everyDays <= TWO_WEEKS;
    return { percent, ...(inTime ? gentle : brisk), weekly };
  }
  // Half a tank is as much as animals should face in one day.
  const count = changes(0.5);
  const each = 1 - (1 - share) ** (1 / count);
  return {
    percent,
    steps: Array.from({ length: count }, () => Math.ceil(each * 100)),
    everyDays: 1,
    weekly,
  };
}

export interface NitrateChange {
  /** Water to change today, percent. */
  percent: number;
  /** Days until the same again, or null when one change is enough. */
  everyDays: number | null;
}

/** Nobody measures buckets to the percent, and a smaller change than this is not worth the trouble. */
const LEAST_PERCENT = 20;

/** What a reading above the tank's nitrate target calls for. Null when the tap water holds too much itself. */
export function nitrateChange(design: TankDesign, kb: Kb, nitrate: number): NitrateChange | null {
  const target = nitrateTarget(design, kb);
  const { tapNitrate } = design.water;
  const { steps, everyDays } = waterChangeFor(target, { nitrate, tapNitrate });
  if (tapNitrate > target - TAP_MARGIN || !steps.length) return null;
  return {
    percent: Math.max(LEAST_PERCENT, Math.ceil(steps[0] / 5) * 5),
    everyDays: steps.length > 1 ? everyDays : null,
  };
}

export interface ForecastOptions {
  days?: number;
  /** How a new filter is started. Without it, what the plan knows decides. Ignored for a running tank. */
  method?: "fishless" | "fish-in";
  /** Share of a mature filter's media moved over, 0..1. */
  seed?: number;
  waterChange?: WaterChange;
  events?: ChemistryEvent[];
}

const DAY_MS = 86_400_000;
/** Long enough for the colonies, hardness and nitrate of a running tank to settle. */
const SETTLE_DAYS = 90;

function readingEvents(design: TankDesign): ChemistryEvent[] {
  const tests = design.tests.filter((t) => Number.isFinite(Date.parse(t.at)));
  if (design.status === "running") {
    // Each value from its own newest test: a test of pH alone must not hide the ammonia of the day before.
    const newest = newestReadings(tests, Date.now() - TEST_IS_CURRENT_DAYS * DAY_MS);
    return [
      {
        day: 0,
        type: "reading",
        ammonia: newest.ammonia?.value,
        nitrite: newest.nitrite?.value,
        nitrate: newest.nitrate?.value,
        kh: newest.kh?.value,
        gh: newest.gh?.value,
      },
    ];
  }
  const start = design.startedAt ? Date.parse(design.startedAt) : NaN;
  if (!Number.isFinite(start)) return [];
  return tests
    .map((t) => ({ t, day: Math.round((Date.parse(t.at) - start) / DAY_MS) }))
    .filter(({ day }) => day >= 0)
    .map(({ t: { ammonia, nitrite, nitrate, kh, gh }, day }) => ({
      day,
      type: "reading",
      ammonia,
      nitrite,
      nitrate,
      kh,
      gh,
    }));
}

/** The tank as it is after months of the same routine. */
function settle(input: ChemistryInput): State {
  return run({ ...input, soil: null, start: { kind: "mature" }, events: [] }, SETTLE_DAYS).state;
}

/**
 * Forecast for a saved design. A running tank starts from its settled state and any recent test, so day 0
 * is today. A new tank starts empty on day 0, and its own test results correct the run as it goes.
 */
export function forecast(
  design: TankDesign,
  kb: Kb,
  options: ForecastOptions = {},
): ChemistryPoint[] {
  const { days = 90, events = [] } = options;
  const input = chemistryInput(design, kb, {
    ...options,
    events: [...readingEvents(design), ...events],
  });
  return run(input, days, design.status === "running" ? settle(input) : undefined).points;
}

/** Answers that are kept at a time. One screen of plans asks for about a hundred. */
const KEPT = 500;

/**
 * The planner asks about the same water again and again, for plans that differ in their stand or their price. A run takes
 * longer than everything else about a plan, and its input says all there is to know about it.
 */
function remembered<T>(ask: (input: ChemistryInput) => T): (input: ChemistryInput) => T {
  const known = new Map<string, T>();
  return (input) => {
    const key = JSON.stringify(input);
    const before = known.get(key);
    if (before !== undefined) return before;
    const answer = ask(input);
    if (known.size >= KEPT) known.clear();
    known.set(key, answer);
    return answer;
  };
}

/** Days a new filter gets to be ready. */
const LONGEST_START = 120;
const isStarted = (p: ChemistryPoint): boolean => p.phase !== "cycling";
const startOf = remembered(
  (input): number | null =>
    run(input, LONGEST_START, undefined, isStarted).points.find(isStarted)?.day ?? null,
);
/**
 * The day on which a new filter without animals is likely to be ready, or null when that takes too long to say. With
 * `known`, it starts the way the plan says, which may be with animals.
 */
export const readyDay = (design: TankDesign, kb: Kb, known = false): number | null =>
  design.status === "running"
    ? 0
    : startOf(
        chemistryInput(design, kb, {
          ...(known ? {} : { method: "fishless" }),
          events: readingEvents(design),
        }),
      );

/** Under many plants, nitrite can take six weeks to show after the last group. */
const AFTER_LAST_GROUP = 56;

/**
 * Whether ammonia and nitrite stay below what a test kit shows once the first animals of the stocking order are in,
 * after a fishless start. Any saved tests are left out, because this is about the plan.
 */
export const staysClear = (design: TankDesign, kb: Kb): boolean =>
  runsClear(chemistryInput({ ...design, status: "planning" }, kb));

const runsClear = remembered((input): boolean => {
  const { arrivals = [] } = input.start.kind === "new" ? input.start : {};
  if (!arrivals.length) return true;
  const shows = (p: ChemistryPoint): boolean =>
    p.stocked > 0 && (Math.max(p.ammonia, p.nitrite) >= CLEAR_PPM || isHarmful(p));
  const days = LONGEST_START + arrivals[arrivals.length - 1].day + AFTER_LAST_GROUP;
  const { points } = run(
    input,
    days,
    undefined,
    (p) => shows(p) || (p.arrivals !== null && p.day >= p.arrivals.last + AFTER_LAST_GROUP),
  );
  const last = points[points.length - 1];
  return last.phase === "running" && !shows(last);
});

export interface ChemistryAdvice {
  id: string;
  day: number;
  /** ISO date, when the start date is known. */
  date: string | null;
  tone: "good" | "note" | "warn" | "stop";
  text: string;
  /** What to do about it. */
  action?: string;
}

/** Whole numbers from 10 up, one decimal below. */
const ppm = (v: number) => (v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));

/** Enough of the toxic form to harm gills, which in alkaline water can be less than a test kit shows. */
const isHarmful = (p: ChemistryPoint): boolean => p.freeAmmonia >= FREE_AMMONIA_LIMITS.harm;

const NITRATE_HIGH_PPM = 40;
const OXYGEN_LOW_MG = 5;

/**
 * Turns a run into dated, plain events in the order they happen. With `volume`, which says how much water a share of the
 * tank is, water changes name that too.
 */
export function adviceFrom(
  points: ChemistryPoint[],
  options: { startedAt?: string | null; volume?: (percent: number) => string } = {},
): ChemistryAdvice[] {
  if (points.length < 2) return [];
  const { events: say, actions: act } = CHEMISTRY_COPY;
  const { startedAt, volume } = options;
  const start = startedAt ? Date.parse(startedAt) : NaN;
  const share = (percent: number): string =>
    volume ? `${percent}% (${volume(percent)})` : `${percent}%`;
  const out: ChemistryAdvice[] = [];
  const add = (
    id: string,
    day: number,
    tone: ChemistryAdvice["tone"],
    text: string,
    action?: string,
  ) => {
    const date = Number.isFinite(start) ? new Date(start + day * DAY_MS).toISOString() : null;
    out.push({ id, day, date, tone, text, ...(action ? { action } : {}) });
  };
  const last = points[points.length - 1];
  // In a fresh soil bed the first dose can lie beyond the forecast window.
  const fishless = points[0].phase === "cycling" && points[0].stocked === 0;

  // What dosing does to nitrate, hardness and pH is flushed out before any animal arrives, so it only
  // matters when the start gets stuck.
  const ready = points.find((p) => p.phase !== "cycling");
  const living = fishless && ready ? points.filter((p) => p.stocked > 0) : points;
  const { arrivals } = last;

  // The dosed rise is wanted. One after the animals arrive is not, and must not hide behind it.
  const dosing = !fishless ? [] : ready ? points.filter((p) => p.stocked === 0) : points;
  const spans = [dosing, dosing === points ? [] : living].filter((span) => span.length);
  let spikes = 0;
  for (const key of ["ammonia", "nitrite"] as const) {
    const isAmmonia = key === "ammonia";
    for (const span of spans) {
      const peak = span.reduce((a, b) => (b[key] > a[key] + 1e-6 ? b : a));
      const empty = span === dosing;
      const harmful = isAmmonia && !empty && span.some(isHarmful);
      if (peak[key] < CLEAR_PPM && !harmful) continue;
      spikes += 1;
      const trapped = isAmmonia ? span.some(isTrapped) : isTrapped(peak);
      const action = empty
        ? isAmmonia
          ? act.ammoniaCycling
          : act.nitriteCycling
        : trapped
          ? act.ammoniaTrapped(share(SMALL_CHANGE))
          : harmful
            ? act.ammoniaHarmful(share(50))
            : (isAmmonia ? act.ammoniaWithFish : act.nitriteWithFish)(share(25), share(50));
      add(
        fishless && !empty ? `${key}-rise` : `${key}-peak`,
        peak.day,
        // What is there today is a reading and not a forecast, and any of it harms.
        empty ? "note" : harmful || peak.day === 0 || peak[key] >= URGENT_PPM ? "stop" : "warn",
        peak.day === 0
          ? (isAmmonia ? say.ammoniaStart : say.nitriteStart)(String(Number(peak[key].toFixed(2))))
          : (isAmmonia ? say.ammoniaPeak : say.nitritePeak)(ppm(peak[key]), peak.day),
        action,
      );
    }
    // Each dose brings the reading up again, so what counts is the day after the last one that shows.
    const shown = points.findLastIndex((p) => p[key] >= CLEAR_PPM);
    const clear = shown < 0 ? undefined : points[shown + 1];
    if (clear)
      add(
        `${key}-clear`,
        clear.day,
        "good",
        (isAmmonia ? say.ammoniaClear : say.nitriteClear)(clear.day),
      );
  }

  if (points[0].phase === "cycling") {
    const flush = share(FLUSH_PERCENT);
    if (ready && arrivals && arrivals.first > ready.day + 1)
      add(
        "cycled",
        ready.day,
        "good",
        say.cycledEarly(ready.day, arrivals.first),
        act.cycledEarly(flush),
      );
    else if (ready && fishless)
      add("cycled", ready.day, "good", say.cycled(ready.day), act.cycled(flush));
    else if (ready) add("cycled", ready.day, "good", say.caughtUp(ready.day), act.caughtUp);
    else
      add(
        "not-cycled",
        last.day,
        "warn",
        say.notCycled(last.day),
        // Warm water speeds the bacteria up, but it is the animals' range that counts once they are in.
        fishless ? act.notCycled : act.notCaughtUp,
      );
    if (arrivals && last.phase === "running")
      add("stocked", arrivals.last, "good", say.stocked(arrivals.last));
    else if (arrivals)
      add("not-stocked", last.day, "note", say.notStocked(last.day, arrivals.last), act.notStocked);
  } else if (!spikes) {
    add("clear", 0, "good", say.clear);
  }

  const tooHigh = (p: ChemistryPoint): boolean => p.nitrate > NITRATE_HIGH_PPM;
  const high = living.find(tooHigh);
  const down = living[living.findLastIndex(tooHigh) + 1];
  // A last test that was high is where the water starts. What counts is whether the water changes bring it down. One
  // just at the limit passes it before the first of them.
  const startsHigh = points[0].nitrate > NITRATE_HIGH_PPM * 0.9;
  const falls = startsHigh && down !== undefined;
  if (high && falls)
    add("nitrate-falls", down.day, "note", say.nitrateFalls(String(NITRATE_HIGH_PPM), down.day));
  else if (high)
    add(
      "nitrate-high",
      high.day,
      "warn",
      startsHigh
        ? say.nitrateStays(String(NITRATE_HIGH_PPM))
        : say.nitrateHigh(String(NITRATE_HIGH_PPM), high.day),
      isTrapped(high) ? act.ammoniaFirst : act.nitrateHigh,
    );
  if ((!high || falls) && last.phase === "running" && last.day >= 28) {
    const tail = points.slice(-15).map((p) => p.nitrate);
    add(
      "nitrate-settles",
      last.day,
      "note",
      say.nitrateSettles(ppm(Math.min(...tail)), ppm(Math.max(...tail))),
    );
  }

  const soft = living.find((p) => p.kh < 1);
  if (soft && points[0].kh >= 1)
    add(
      "hardness-low",
      soft.day,
      "warn",
      say.hardnessLow(soft.day),
      isTrapped(soft) ? act.ammoniaFirst : act.hardnessLow,
    );
  const acid = living.reduce((a, b) => (b.ph < a.ph ? b : a), points[0]);
  if (points[0].ph - acid.ph > 0.5)
    add(
      "ph-falls",
      acid.day,
      "warn",
      say.phFalls(points[0].ph.toFixed(1), acid.ph.toFixed(1), acid.day),
    );
  const thin = living.find((p) => p.oxygen < OXYGEN_LOW_MG);
  if (thin) {
    const lowest = living.reduce((a, b) => (b.oxygen < a.oxygen ? b : a));
    const [first, least] = [thin, lowest].map((p) => p.oxygen.toFixed(1));
    add(
      "oxygen-low",
      thin.day,
      lowest.oxygen < 3.5 ? "stop" : "warn",
      say.oxygenLow(first, thin.day, least === first ? null : { mg: least, day: lowest.day }),
      act.oxygenLow,
    );
  }
  const green = living.find((p) => p.algae > 0.5);
  if (green) add("algae", green.day, "warn", say.algae(green.day), act.algae);

  return out.sort((a, b) => a.day - b.day);
}

export interface ChemistrySummary {
  ammoniaPeak: number;
  nitritePeak: number;
  /** Days on which a test kit would show ammonia or nitrite. */
  ammoniaDays: number;
  nitriteDays: number;
  /** Highest nitrate over the last two weeks. */
  nitrate: number;
  /** Lowest morning oxygen. */
  oxygen: number;
  ph: number;
  kh: number;
  algae: number;
}

export function summarise(points: ChemistryPoint[]): ChemistrySummary {
  const max = (key: "ammonia" | "nitrite" | "nitrate", from: ChemistryPoint[]) =>
    Math.max(0, ...from.map((p) => p[key]));
  const last = points[points.length - 1];
  return {
    ammoniaPeak: max("ammonia", points),
    nitritePeak: max("nitrite", points),
    ammoniaDays: points.filter((p) => p.ammonia >= CLEAR_PPM).length,
    nitriteDays: points.filter((p) => p.nitrite >= CLEAR_PPM).length,
    nitrate: max("nitrate", points.slice(-15)),
    oxygen: Math.min(...points.map((p) => p.oxygen)),
    ph: last.ph,
    kh: last.kh,
    algae: last.algae,
  };
}

export interface WhatIf {
  before: { points: ChemistryPoint[]; summary: ChemistrySummary };
  after: { points: ChemistryPoint[]; summary: ChemistrySummary };
  /** Worst first. One plain line per real change, or a single line that says nothing changes. */
  lines: { tone: ChemistryAdvice["tone"]; text: string }[];
}

/**
 * Compares two versions of a tank. The bacteria, nitrate and hardness the first design has settled at are
 * carried into the second, so adding many animals at once or taking the filter away shows its real effect.
 */
export function whatIf(
  before: TankDesign,
  after: TankDesign,
  kb: Kb,
  options: Pick<ForecastOptions, "days" | "waterChange"> = {},
): WhatIf {
  const { days = 42 } = options;
  const waterChange = options.waterChange ?? plannedWaterChange(before, kb);
  const settled = (d: TankDesign) =>
    chemistryInput({ ...d, status: "running", tests: [] }, kb, { waterChange });
  const a = settled(before);
  const b = settled(after);
  const from = settle(a);
  const rateA = ratesFor(a);
  // Bacteria live on surfaces: lost media take their share away, and a larger tank spreads the rest thinner.
  const lostShare =
    (Math.max(0, a.filter.mediaM2 - b.filter.mediaM2) * a.constants.biofilmFlux * 1000) /
    a.waterL /
    rateA.capacity;
  const keep = (1 - lostShare) * (a.waterL / b.waterL);
  const moved: State = {
    ...from,
    aob: from.aob * keep,
    nob: from.nob * keep,
    litres: b.waterL * (from.litres / a.waterL),
  };
  const pointsA = run(a, days, from).points;
  const pointsB = run(b, days, moved).points;
  const x = summarise(pointsA);
  const y = summarise(pointsB);

  const say = CHEMISTRY_COPY.whatIf;
  const lines: WhatIf["lines"] = [];
  if (y.ammoniaPeak >= CLEAR_PPM && y.ammoniaPeak > x.ammoniaPeak * 1.3)
    lines.push({
      tone: y.ammoniaPeak >= URGENT_PPM ? "stop" : "warn",
      text: say.ammoniaWorse(ppm(y.ammoniaPeak), y.ammoniaDays),
    });
  if (y.nitritePeak >= CLEAR_PPM && y.nitritePeak > x.nitritePeak * 1.3)
    lines.push({
      tone: y.nitritePeak >= URGENT_PPM ? "stop" : "warn",
      text: say.nitriteWorse(ppm(y.nitritePeak), y.nitriteDays),
    });
  if (x.oxygen - y.oxygen > 0.4)
    lines.push({
      tone: y.oxygen < 3.5 ? "stop" : y.oxygen < 5 ? "warn" : "note",
      text: say.oxygenLess(ppm(x.oxygen), ppm(y.oxygen)),
    });
  if (y.nitrate - x.nitrate > Math.max(3, x.nitrate * 0.15))
    lines.push({
      tone: y.nitrate > NITRATE_HIGH_PPM ? "warn" : "note",
      text: say.nitrateMore(ppm(x.nitrate), ppm(y.nitrate)),
    });
  if (Math.abs(y.ph - x.ph) >= 0.2)
    lines.push({
      tone: "note",
      text: (y.ph < x.ph ? say.phLess : say.phMore)(x.ph.toFixed(1), y.ph.toFixed(1)),
    });
  if (y.algae - x.algae > 0.1) lines.push({ tone: "note", text: say.algaeMore });
  if (x.nitrate - y.nitrate > Math.max(3, x.nitrate * 0.15))
    lines.push({ tone: "good", text: say.nitrateLess(ppm(x.nitrate), ppm(y.nitrate)) });
  if (y.oxygen - x.oxygen > 0.4)
    lines.push({ tone: "good", text: say.oxygenMore(ppm(x.oxygen), ppm(y.oxygen)) });
  if (x.algae - y.algae > 0.1) lines.push({ tone: "good", text: say.algaeLess });
  if (!lines.length) lines.push({ tone: "good", text: say.same });

  return { before: { points: pointsA, summary: x }, after: { points: pointsB, summary: y }, lines };
}
