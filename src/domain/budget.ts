/**
 * What a tank costs to set up and to run. Prices come from the knowledge base's equipment, material,
 * plant and species records. A line falls back to a typical price when no record covers this tank size,
 * and says so in `basis`.
 */
import { BUDGET_COPY } from "../copy/budget";
import { SCHEDULE_COPY } from "../copy/schedule";
import type { Kb } from "../data/kb";
import type { Equipment, Material } from "../data/schema";
import { bedEstimate, heaterSize } from "./calculators";
import { dailyFood, plannedWaterChange, substrateOf } from "./chemistry";
import { checkTank } from "./compatibility";
import { bedLitres, filledWeightKg, grossLitres, surfaceAreaCm2, waterLitres } from "./geometry";
import { countName, listNames, pluralName } from "./names";
import { levelOfPlants } from "./planting";
import { stockingOrder } from "./schedule";
import { stocking } from "./stocking";
import { CAP_ID, DIRT_ID } from "./substrate";
import type { EquipmentSpec, Planting, Preferences, SceneSpec, TankDesign } from "./types";
import { tankSizeName } from "./tankSize";
import { fmtMoney, fmtVolume, fmtWater, fmtWeight, METRIC } from "./units";

export type BudgetGroup =
  | "tank"
  | "equipment"
  | "scape"
  | "plants"
  | "animals"
  | "care"
  | "running";

export interface BudgetLine {
  id: string;
  group: BudgetGroup;
  label: string;
  detail?: string;
  /** USD. */
  low: number;
  high: number;
  basis: "listed" | "estimate";
  /** The knowledge base record behind the price. */
  ref?: { kind: "equipment" | "materials" | "species"; id: string };
  /** Already owned, so left out of the totals. */
  owned: boolean;
}

export interface BudgetTotal {
  low: number;
  high: number;
  /** Middle of the range, the figure compared with the user's limit. */
  mid: number;
  limit: number;
  /** How far the middle is above the limit, or 0. */
  over: number;
  text: string;
}

export interface BudgetSwap {
  id: string;
  title: string;
  why: string;
  /** USD saved on setup, and per month. */
  saves: number;
  savesMonthly: number;
  /** Apply this to the design to make the swap. */
  patch: Partial<TankDesign>;
}

export interface PurchaseStage {
  /** Weeks after the filter is ready. */
  week: number;
  label: string;
  low: number;
  high: number;
}

export interface BudgetResult {
  oneOff: BudgetLine[];
  monthly: BudgetLine[];
  setup: BudgetTotal;
  running: BudgetTotal;
  /** Setup cost without animals, which are bought over the weeks that follow. */
  beforeAnimals: { low: number; high: number };
  stages: PurchaseStage[];
  kwhPerMonth: number;
  /** The largest lines, when the design is over the setup limit. */
  drivers: BudgetLine[];
  /** Sensible savings, best first: the smallest one that closes the gap, or the largest when none does. */
  swaps: BudgetSwap[];
}

/** Without these, what the owner of the tank has noted counts, and then what is usual. */
export interface BudgetOptions {
  /** USD per kWh. */
  pricePerKwh?: number;
  /** The coldest the room gets. */
  roomTempC?: number;
  /** Ids of lines the user already has, for example "tank" and "stand". */
  owned?: readonly string[];
  prefs?: Preferences;
}

/** US household average, October 2026 (EIA). The running cost article uses the same. */
export const DEFAULT_PRICE_PER_KWH = 0.186;
const DEFAULT_ROOM_C = 21;
/** The coldest a heated home gets at night, which is what a heater has to cope with. */
export const COLD_ROOM_C = 18;
/** A year's average for a room, from the coldest it gets. The heater is chosen for the one and the power bill follows the other. */
export const averageRoomC = (coldestC = COLD_ROOM_C): number =>
  coldestC + DEFAULT_ROOM_C - COLD_ROOM_C;
const SMALLEST_HEATER_W = 25;
const DAYS_PER_MONTH = 30.4;

/** "$0.17", or "$0.186" where a third decimal says more. */
export const unitPrice = (usd: number): string =>
  `$${usd.toFixed(Math.abs(usd * 100 - Math.round(usd * 100)) > 1e-6 ? 3 : 2)}`;

type Range = readonly [number, number];
const mid = ([low, high]: Range): number => (low + high) / 2;
const times = ([low, high]: Range, n: number): Range => [low * n, high * n];
const sum = (lines: BudgetLine[], key: "low" | "high"): number =>
  lines.reduce((total, l) => total + (l.owned ? 0 : l[key]), 0);

/** The records of each filter type, by the start of their id. */
export const FILTER_ROWS: Record<EquipmentSpec["filterType"], RegExp> = {
  sponge: /^sponge/,
  hob: /hang-on|^hob/,
  internal: /^internal/,
  canister: /canister(?!.*heated)/,
  matten: /matten/,
  sump: /sump/,
  none: /^$/,
};

/** Fallback price and wattage as a base plus an amount per litre of tank. */
const FILTER_FALLBACK: Record<
  EquipmentSpec["filterType"],
  { usd: Range; perL: Range; watts: Range }
> = {
  sponge: { usd: [6, 12], perL: [0.02, 0.05], watts: [3, 5] },
  hob: { usd: [20, 40], perL: [0.18, 0.3], watts: [5, 10] },
  internal: { usd: [12, 25], perL: [0.3, 0.45], watts: [4, 9] },
  canister: { usd: [70, 130], perL: [0.45, 0.65], watts: [12, 25] },
  matten: { usd: [10, 25], perL: [0.15, 0.25], watts: [3, 6] },
  sump: { usd: [150, 300], perL: [0.4, 0.7], watts: [30, 60] },
  none: { usd: [0, 0], perL: [0, 0], watts: [0, 0] },
};

/**
 * The record for a tank of this size: one whose range covers it, the most specific first. A tank just
 * outside every range takes the nearest one.
 */
export function equipmentFor(
  kb: Kb,
  category: Equipment["category"],
  litres: number,
  match: RegExp,
): Equipment | undefined {
  const distance = ({ forTankL: [low, high] }: Equipment): number =>
    litres < low ? Math.log(low / litres) : litres > high ? Math.log(litres / high) : 0;
  return kb.equipment
    .filter((e) => e.category === category && match.test(e.id) && distance(e) < 0.4)
    .sort(
      (a, b) =>
        distance(a) - distance(b) ||
        a.forTankL[1] / a.forTankL[0] - b.forTankL[1] / b.forTankL[0] ||
        mid(a.priceUsd) - mid(b.priceUsd),
    )[0];
}

/** The record for heaters of this rated power. */
export const heaterRow = (kb: Kb, watts: number): Equipment | undefined =>
  kb.equipment.find(
    (e) => /^heater-\d/.test(e.id) && e.watts && e.watts[0] <= watts && watts <= e.watts[1],
  );

/** Average heater power over a day, W: what the tank loses to the room, less what the lamp and pump give it. */
export function heaterAverageWatts(
  design: TankDesign,
  roomTempC = averageRoomC(design.costs?.roomTempC),
  otherWatts = 0,
): number {
  if (!design.equipment.heater) return 0;
  const { tank, water } = design;
  const top = surfaceAreaCm2(tank) / 1e4;
  const sides = (2 * tank.heightCm * (tank.lengthCm + tank.widthCm)) / 1e4;
  // W per square metre and degree: glass to still air about 6, open water about 18 because of
  // evaporation, 7 under a lid, 2 through the base.
  const loss = sides * 6 + top * (tank.lid ? 7 : 18) + top * 2;
  return Math.max(0, loss * (water.tempC - roomTempC) - otherWatts * 0.6);
}

const LAMP_ROWS: Record<TankDesign["equipment"]["lightLevel"], RegExp> = {
  low: /^light-led/,
  medium: /^light-planted-mid/,
  high: /^light-planted-high/,
};

/** Power of the filter, the lamp and the smaller gear, W. Usual figures stand in until the library is loaded. */
export function gearWatts(
  { tank, equipment }: Pick<TankDesign, "tank" | "equipment">,
  kb: Kb | null,
): { filterW: number; lightW: number; otherW: number } {
  const { filterType, lightLevel, airStone, co2 } = equipment;
  const watts = (category: "filter" | "light", match: RegExp): number | null => {
    const range = kb && equipmentFor(kb, category, grossLitres(tank), match)?.watts;
    return range ? Math.round(mid(range)) : null;
  };
  return {
    filterW: watts("filter", FILTER_ROWS[filterType]) ?? (filterType === "none" ? 0 : 12),
    lightW: watts("light", LAMP_ROWS[lightLevel]) ?? 30,
    otherW: (airStone ? 3 : 0) + (co2 === "injected" ? 4 : 0),
  };
}

/** Average power over a year of a heater in this tank, W, whether or not the design has one. */
export function heaterYearWatts(design: TankDesign, kb: Kb | null): number {
  const { filterW, lightW, otherW } = gearWatts(design, kb);
  return heaterAverageWatts(
    { ...design, equipment: { ...design.equipment, heater: true } },
    averageRoomC(design.costs?.roomTempC),
    filterW + otherW + (lightW * design.equipment.lightHours) / 24,
  );
}

/** Rock and wood in the scene: how many pieces, and the price of the material each asset is named after. */
function hardscape(design: TankDesign, kb: Kb): { pieces: number; usd: Range; known: boolean } {
  const LITRES_EACH = 0.6;
  const stock = kb.materials.filter((m) => m.type === "rock" || m.type === "wood");
  const named = (asset: string): Material | undefined => {
    const key = asset.replace(/-[a-z]$/, "");
    return (
      stock.find((m) => m.id === key) ?? stock.find((m) => m.id.startsWith(`${key.split("-")[0]}-`))
    );
  };
  let pieces = 0;
  let low = 0;
  let high = 0;
  let known = true;
  for (const item of design.scene.items) {
    if (item.kind !== "hardscape") continue;
    const m = named(item.asset);
    if (!m) known = false;
    const weight = LITRES_EACH * item.scale ** 3 * (m?.densityKgPerL ?? 2);
    pieces += 1;
    low += weight * (m?.priceUsdPerKg[0] ?? 4);
    high += weight * (m?.priceUsdPerKg[1] ?? 10);
  }
  return { pieces, usd: [low, high], known };
}

const PLAIN_STAND: SceneSpec["stand"] = {
  style: "frame",
  material: "blackened-steel",
  accent: "blackened-steel",
};
const isPlainStand = ({ scene, tank }: TankDesign): boolean =>
  scene.stand.style === "frame" && tank.frame !== "rimless";

/** Half of the plants, the cheaper half. A few pots are no saving, and too few no help against algae. */
function halfOf(plants: readonly Planting[], kb: Kb): Planting[] | null {
  const pots = plants
    .flatMap(({ plantId, count }) =>
      Array.from({ length: count }, () => ({
        plantId,
        cost: mid(kb.plantsById.get(plantId)?.priceUsd ?? [5, 10]),
      })),
    )
    .sort((a, b) => a.cost - b.cost);
  if (pots.length < 4) return null;
  const kept = pots.slice(0, Math.max(3, Math.ceil(pots.length / 2)));
  return plants.flatMap((p) => {
    const count = kept.filter(({ plantId }) => plantId === p.plantId).length;
    return count ? [{ ...p, count }] : [];
  });
}

interface Costs {
  oneOff: BudgetLine[];
  monthly: BudgetLine[];
  kwhPerMonth: number;
}

function costs(design: TankDesign, kb: Kb, options: BudgetOptions): Costs {
  const { costs: home } = design;
  const {
    pricePerKwh = home?.pricePerKwh ?? DEFAULT_PRICE_PER_KWH,
    roomTempC = home?.roomTempC,
    owned = home?.owned ?? [],
    prefs = METRIC,
  } = options;
  const { tank, water, equipment } = design;
  const litres = grossLitres(tank);
  const say = BUDGET_COPY;
  const oneOff: BudgetLine[] = [];
  const monthly: BudgetLine[] = [];
  const yearly: Range[] = [];

  const add = (
    id: string,
    group: BudgetGroup,
    label: string,
    [low, high]: Range,
    extra: Pick<BudgetLine, "detail" | "ref"> & { basis?: BudgetLine["basis"] } = {},
  ): void => {
    const { basis = extra.ref ? "listed" : "estimate", detail, ref } = extra;
    (group === "running" ? monthly : oneOff).push({
      id,
      group,
      label,
      low,
      high,
      basis,
      owned: owned.includes(id),
      ...(detail ? { detail } : {}),
      ...(ref ? { ref } : {}),
    });
  };
  /** Adds the matching record, or a typical price, and returns what is needed for running costs. */
  const gear = (
    id: string,
    group: BudgetGroup,
    label: string,
    category: Equipment["category"],
    match: RegExp,
    fallback: Range,
    detail?: string,
    /** The part of the price range that the design is in. */
    part = (range: Range): Range => range,
  ): Equipment | undefined => {
    const row = equipmentFor(kb, category, litres, match);
    add(id, group, label, part(row?.priceUsd ?? fallback), {
      detail: detail ?? (row ? row.name : say.details.estimate),
      ...(row ? { ref: { kind: "equipment", id: row.id } } : {}),
    });
    if (row) yearly.push(row.replacementUsdPerYear);
    return row;
  };

  const tankRows =
    tank.glass === "acrylic" ? /acrylic/ : tank.frame === "rimless" ? /rimless/ : /glass/;
  const perLitre: Range =
    tank.glass === "acrylic" ? [3, 5] : tank.frame === "rimless" ? [2.4, 4] : [0.5, 1.2];
  gear(
    "tank",
    "tank",
    say.lines.tank(tankSizeName(tank, prefs)),
    "tank",
    tankRows,
    times(perLitre, litres),
  );

  const substrate = substrateOf(design, kb);
  const cap = kb.materialsById.get(CAP_ID);
  if (litres >= 38) {
    const weight = fmtWeight(filledWeightKg(design, substrate, cap), prefs);
    const cabinet = tank.frame === "rimless" ? /rimless/ : /^stand-\d/;
    gear(
      "stand",
      "tank",
      say.lines.stand,
      "stand",
      cabinet,
      [60 + litres * 0.6, 120 + litres * 1.1],
      say.details.stand(weight),
      // Steel frames make up the lower half of the range, and cabinets the upper one.
      (range) => (isPlainStand(design) ? [range[0], mid(range)] : range),
    );
  }
  if (tank.lid)
    gear("lid", "tank", say.lines.lid, "lid", /glass/, [15 + litres * 0.1, 25 + litres * 0.2]);

  let pumpWatts = 0;
  if (equipment.filterType !== "none") {
    const type = equipment.filterType;
    const { usd, perL, watts } = FILTER_FALLBACK[type];
    const row = gear("filter", "equipment", say.lines.filter, "filter", FILTER_ROWS[type], [
      usd[0] + perL[0] * litres,
      usd[1] + perL[1] * litres,
    ]);
    pumpWatts += mid(row?.watts ?? watts);
  }
  if (
    equipment.airStone ||
    equipment.filterType === "sponge" ||
    equipment.filterType === "matten"
  ) {
    const row = gear("air", "equipment", say.lines.air, "air", /^air-pump(?!.*battery)/, [12, 28]);
    // The sponge filter's own wattage already is that of its air pump.
    if (equipment.filterType !== "sponge" && equipment.filterType !== "matten")
      pumpWatts += mid(row?.watts ?? [3, 4]);
  }
  if (equipment.heater) {
    // The size that the plan and the heater tool ask for. A room that keeps the tank warm by itself still gets one.
    const { count, eachW } = heaterSize({
      ...tank,
      targetC: water.tempC,
      roomC: roomTempC ?? COLD_ROOM_C,
    }) ?? { count: 1, eachW: SMALLEST_HEATER_W };
    const row = heaterRow(kb, eachW);
    const each = row?.priceUsd ?? ([14 + eachW * 0.12, 30 + eachW * 0.25] as const);
    add("heater", "equipment", say.lines.heater(count, eachW), times(each, count), {
      ...(row ? { ref: { kind: "equipment", id: row.id } } : { detail: say.details.estimate }),
    });
  }

  const strong = equipment.lightLevel === "high";
  const planted = design.plantLevel !== "none";
  const lightRows = strong
    ? /planted-high/
    : equipment.lightLevel === "medium" && planted
      ? /planted-mid|nano-planted/
      : /budget/;
  const lightPrice: Range = strong
    ? [80 + litres, 130 + litres * 1.6]
    : lightRows.test("budget")
      ? [20 + litres * 0.1, 40 + litres * 0.2]
      : [60 + litres * 0.5, 110 + litres];
  const lamp = gear("light", "equipment", say.lines.light, "light", lightRows, lightPrice);
  const lampWatts = mid(lamp?.watts ?? times(strong ? [0.4, 0.6] : [0.12, 0.25], litres));

  if (equipment.co2 === "injected") {
    const row = gear("co2", "equipment", say.lines.co2, "co2", /regulator|paintball/, [160, 280]);
    pumpWatts += (mid(row?.watts ?? [2, 5]) * equipment.lightHours) / 24;
  } else if (equipment.co2 === "liquid")
    gear("co2", "equipment", say.lines.liquidCarbon, "fertiliser", /liquid-carbon/, [10, 20]);

  const bedL = bedLitres(design);
  if (bedL > 0) {
    const { baseKg, capKg, kg, price } = bedEstimate(
      tank,
      design.substrateId,
      bedL,
      substrate,
      cap,
    );
    // One purchase in the saved plan, including both layers when the soil needs a cap.
    add(
      "substrate",
      "scape",
      capKg > 0
        ? say.lines.cappedSoil(fmtWeight(baseKg, prefs), fmtWeight(capKg, prefs))
        : substrate
          ? say.lines.substrate(substrate.name, fmtWeight(kg, prefs))
          : say.lines.substrateUnknown,
      price ?? times([1, 3], kg),
      substrate && price ? { ref: { kind: "materials", id: substrate.id } } : {},
    );
  }
  const stones = hardscape(design, kb);
  if (stones.pieces > 0)
    add("hardscape", "scape", say.lines.hardscape(stones.pieces), stones.usd, {
      basis: stones.known ? "listed" : "estimate",
    });

  let plantCount = 0;
  let plantCost: Range = [0, 0];
  for (const { plantId, count } of design.plants) {
    const price = kb.plantsById.get(plantId)?.priceUsd ?? ([5, 10] as const);
    plantCount += count;
    plantCost = [plantCost[0] + price[0] * count, plantCost[1] + price[1] * count];
  }
  if (plantCount)
    add("plants", "plants", say.lines.plants(plantCount), plantCost, { basis: "listed" });

  for (const { speciesId, count } of design.livestock) {
    const species = kb.speciesById.get(speciesId);
    if (species && count > 0)
      add(
        `animal-${speciesId}`,
        "animals",
        countName(species, count),
        times(species.priceUsd, count),
        {
          ref: { kind: "species", id: species.id },
        },
      );
  }

  gear("test-kit", "care", say.lines.testKit, "test", /liquid-master/, [30, 50]);
  gear(
    "conditioner",
    "care",
    say.lines.conditioner,
    "conditioner",
    design.water.tapTreatment === "chloramine" ? /ammonia-binding/ : /basic/,
    [8, 16],
  );
  add("tools", "care", say.lines.tools, [25 + litres * 0.03, 45 + litres * 0.06]);

  const heat = heaterAverageWatts(
    design,
    averageRoomC(roomTempC),
    pumpWatts + (lampWatts * equipment.lightHours) / 24,
  );
  const kwhPerMonth =
    ((pumpWatts * 24 + lampWatts * equipment.lightHours + heat * 24) * DAYS_PER_MONTH) / 1000;
  const power = kwhPerMonth * pricePerKwh;
  add("electricity", "running", say.lines.electricity, [power * 0.8, power * 1.2], {
    detail: say.details.electricity(Math.round(kwhPerMonth), unitPrice(pricePerKwh)),
  });
  const grams = dailyFood(design, kb).foodGPerDay * DAYS_PER_MONTH;
  if (grams > 0)
    // Dry food runs from 5 to 15 cents a gram in ordinary tubs. Small tubs go stale before they are empty.
    add(
      "food",
      "running",
      say.lines.food,
      [Math.max(0.8, grams * 0.05), Math.max(2, grams * 0.15)],
      {
        detail: say.details.food(Math.max(1, Math.round(grams))),
      },
    );
  const wear = yearly.reduce<Range>((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]);
  add("consumables", "running", say.lines.consumables, wear[1] > 0 ? times(wear, 1 / 12) : [2, 6]);
  if (planted && substrate?.id !== DIRT_ID) {
    const need =
      { none: 0, light: 0.4, moderate: 0.7, heavy: 1 }[design.plantLevel] *
      (equipment.co2 === "injected" ? 2.5 : 1);
    add(
      "fertiliser",
      "running",
      say.lines.fertiliser,
      times([0.6 + litres * 0.006, 1.2 + litres * 0.014], need),
    );
  }
  if (equipment.co2 === "injected") add("co2-refill", "running", say.lines.co2Refill, [2, 6]);
  const { percent, everyDays } = plannedWaterChange(design, kb);
  const each = (waterLitres(design) * percent) / 100;
  const changed = each * (DAYS_PER_MONTH / everyDays);
  // Mains water and sewer together, 2 to 6 USD per 1,000 L.
  add("water", "running", say.lines.water, times([0.002, 0.006], changed), {
    detail: say.details.water({
      percent,
      each: fmtVolume(each, prefs),
      often: SCHEDULE_COPY.every.days(everyDays).toLowerCase(),
      month: fmtWater(changed, prefs),
    }),
  });
  return { oneOff, monthly, kwhPerMonth };
}

/** Above this stocking level there is no margin left for a smaller filter. */
const COMFORT_PERCENT = 90;

/** Whether the animals would do as well with the changed equipment: enough capacity and nothing new to warn about. */
function animalsCope(design: TankDesign, patch: Partial<TankDesign>, kb: Kb): boolean {
  const after = { ...design, ...patch };
  if (stocking(after, kb).percent > COMFORT_PERCENT) return false;
  const warnings = (d: TankDesign): string[] =>
    checkTank(d, kb).flatMap((i) => (i.severity === "note" ? [] : [i.id]));
  const before = new Set(warnings(design));
  return warnings(after).every((id) => before.has(id));
}

function swapsFor(design: TankDesign, kb: Kb, options: BudgetOptions, base: Costs): BudgetSwap[] {
  const { tank, equipment, scene } = design;
  const say = BUDGET_COPY.swaps;
  const midOf = (lines: BudgetLine[]): number => (sum(lines, "low") + sum(lines, "high")) / 2;
  const setup = midOf(base.oneOff);
  const monthly = midOf(base.monthly);
  const out: BudgetSwap[] = [];
  const offer = (
    id: string,
    words: { title: string; why: string },
    patch: Partial<TankDesign>,
  ): void => {
    const next = costs({ ...design, ...patch }, kb, options);
    const saves = Math.round(setup - midOf(next.oneOff));
    const savesMonthly = Math.round((monthly - midOf(next.monthly)) * 10) / 10;
    if (saves >= 5 || savesMonthly >= 1) out.push({ id, ...words, saves, savesMonthly, patch });
  };
  const withGear = (patch: Partial<EquipmentSpec>): Partial<TankDesign> => ({
    equipment: { ...equipment, ...patch },
  });
  const plants = design.plants.flatMap(({ plantId }) => kb.plantsById.get(plantId) ?? []);

  if (tank.frame === "rimless" && tank.glass !== "acrylic")
    offer("framed", say.framed, { tank: { ...tank, frame: "black", glass: "standard" } });
  const litres = grossLitres(tank);
  const simpler =
    equipment.filterType === "canister" || equipment.filterType === "sump"
      ? litres <= 300
        ? "hob"
        : null
      : equipment.filterType === "hob" && litres <= 110
        ? "sponge"
        : null;
  if (simpler) {
    const { filters } = BUDGET_COPY;
    // The plain version of the simpler type, which is what the price and the check are for.
    const patch = withGear({
      filterType: simpler,
      filterId: null,
      filterStrength: "standard",
      ...(simpler === "sponge" ? { turnover: 5, airStone: true } : {}),
    });
    if (animalsCope(design, patch, kb))
      offer("filter", say.filter(filters[equipment.filterType], filters[simpler]), patch);
  }
  const bare = design.plantLevel === "none" && !plants.length;
  /** What a plan without a plant list will need cannot be known. */
  const known = bare || plants.length > 0;
  // Injected CO2 only makes sense under a stronger light, so that goes first.
  if (
    known &&
    equipment.lightLevel !== "low" &&
    equipment.co2 !== "injected" &&
    plants.every((p) => p.light === "low")
  )
    offer("light", bare ? say.lightNoPlants : say.light, withGear({ lightLevel: "low" }));
  if (known && equipment.co2 === "injected" && plants.every((p) => p.co2 !== "required"))
    offer("no-co2", bare ? say.noCo2NoPlants : say.noCo2, withGear({ co2: "none" }));
  const sand = kb.materialsById.get("pool-filter-sand");
  const current = substrateOf(design, kb);
  if (
    sand &&
    current &&
    current.id !== DIRT_ID &&
    mid(current.priceUsdPerKg) > 2.5 &&
    plants.every((p) => p.form !== "carpet")
  )
    offer("sand", known && !plants.some((p) => p.richSubstrate) ? say.sandOnly : say.sand, {
      substrateId: sand.id,
      scene: { ...scene, substrate: { ...scene.substrate, asset: "natural-sand" } },
    });
  if (tank.frame !== "rimless" && !isPlainStand(design))
    offer("stand", say.stand, { scene: { ...scene, stand: PLAIN_STAND } });
  // The soil bed needs dense planting from the start.
  const half = current?.id === DIRT_ID ? null : halfOf(design.plants, kb);
  const level = half && levelOfPlants({ plants: half, tank }, kb);
  if (half && level && animalsCope(design, { plants: half, plantLevel: level }, kb))
    offer("fewer-plants", say.fewerPlants(half.reduce((n, p) => n + p.count, 0)), {
      plants: half,
      plantLevel: level,
    });
  if (!tank.lid && equipment.heater) offer("lid", say.lid, { tank: { ...tank, lid: true } });

  const dearest = design.livestock
    .flatMap(({ speciesId, count }) => {
      const species = kb.speciesById.get(speciesId);
      return species ? [{ species, count, cost: mid(species.priceUsd) * count }] : [];
    })
    .filter(({ species, count }) => count > species.minGroup)
    .sort((a, b) => b.cost - a.cost)[0];
  if (dearest) {
    const { species } = dearest;
    offer("fewer", say.fewer(pluralName(species.name), species.minGroup), {
      livestock: design.livestock.map((l) =>
        l.speciesId === species.id ? { ...l, count: species.minGroup } : l,
      ),
    });
  }
  return out;
}

export function budget(design: TankDesign, kb: Kb, options: BudgetOptions = {}): BudgetResult {
  const base = costs(design, kb, options);
  const { oneOff, monthly, kwhPerMonth } = base;
  const say = BUDGET_COPY.status;
  const total = (
    lines: BudgetLine[],
    limit: number,
    fits: (t: string, l: string) => string,
    beyond: (t: string, l: string, by: string) => string,
  ): BudgetTotal => {
    const low = sum(lines, "low");
    const high = sum(lines, "high");
    const middle = (low + high) / 2;
    const over = Math.max(0, middle - limit);
    const money = (v: number): string => fmtMoney(Math.round(v));
    return {
      low,
      high,
      mid: middle,
      limit,
      over,
      text:
        over >= 1
          ? beyond(money(middle), money(limit), money(over))
          : fits(money(middle), money(limit)),
    };
  };
  const { budgetUsd, monthlyUsd } = design.goals;
  const setup = total(oneOff, budgetUsd, say.fits, say.over);
  const running = total(monthly, monthlyUsd, say.monthlyFits, say.monthlyOver);

  const price = new Map(oneOff.map((l) => [l.id, l]));
  const stages = stockingOrder(design, kb).map(({ week, animals }): PurchaseStage => {
    let low = 0;
    let high = 0;
    const names: string[] = [];
    for (const { speciesId, count } of animals) {
      const species = kb.speciesById.get(speciesId);
      if (!species || price.get(`animal-${speciesId}`)?.owned) continue;
      names.push(countName(species, count));
      low += species.priceUsd[0] * count;
      high += species.priceUsd[1] * count;
    }
    return { week, label: listNames(names), low, high };
  });
  const lasting = oneOff.filter((l) => l.group !== "animals");

  const drivers =
    setup.over > 0
      ? oneOff
          .filter((l) => !l.owned)
          .sort((a, b) => b.low + b.high - a.low - a.high)
          .slice(0, 3)
      : [];
  const gap = setup.over;
  const closes = (s: BudgetSwap): boolean => s.saves >= gap;
  const swaps = swapsFor(design, kb, options, base).sort((a, b) => {
    if (closes(a) !== closes(b)) return closes(a) ? -1 : 1;
    return gap > 0 && closes(a) ? a.saves - b.saves : b.saves - a.saves;
  });
  if (drivers.length)
    setup.text += ` ${say.drivers(listNames(drivers.map((l) => l.label.charAt(0).toLowerCase() + l.label.slice(1))))}`;

  return {
    oneOff,
    monthly,
    setup,
    running,
    beforeAnimals: { low: sum(lasting, "low"), high: sum(lasting, "high") },
    stages: stages.filter((s) => s.label !== ""),
    kwhPerMonth,
    drivers,
    swaps,
  };
}
