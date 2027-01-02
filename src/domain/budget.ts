/**
 * What a tank costs to set up and to run. Prices come from the knowledge base's equipment, material,
 * plant and species records. A line falls back to a typical price when no record covers this tank size,
 * and says so in `basis`.
 */
import { BUDGET_COPY } from "../copy/budget";
import { SCHEDULE_COPY } from "../copy/schedule";
import { SHOPPING_COPY } from "../copy/shopping";
import type { Kb } from "../data/kb";
import type { Equipment, Material, Species } from "../data/schema";
import { bagsFor, bedEstimate, heaterSize, inWholeBags, TURNOVER, usualBag } from "./calculators";
import { dailyFood, plannedWaterChange, startMethod, substrateOf } from "./chemistry";
import { checkTank } from "./compatibility";
import { checkFlow } from "./flow";
import { bedLitres, filledWeightKg, grossLitres, surfaceAreaCm2, waterLitres } from "./geometry";
import { countName, listNames, pluralName, sentence, titleName } from "./names";
import { materialOfPiece, pieceKg, pieceOf, piecePrice } from "./pieces";
import { levelOfPlants } from "./planting";
import { needsRootTabs, stockingOrder } from "./schedule";
import { stocking } from "./stocking";
import { CAP_ID, DIRT_ID } from "./substrate";
import type {
  EquipmentSpec,
  PlacedItem,
  Planting,
  Preferences,
  SceneSpec,
  TankDesign,
  TankSpec,
} from "./types";
import { SHOP_TANKS, tankInSentence, tankSizeName } from "./tankSize";
import { CM_PER_IN, fmtMoney, fmtVolume, fmtWater, fmtWeight, METRIC } from "./units";

export type BudgetGroup =
  | "tank"
  | "equipment"
  | "scape"
  | "plants"
  | "animals"
  | "care"
  | "running";

/** One of the things that a line is made of, as it is bought. */
export interface BudgetPart {
  /** The id of its line, a slash and its own key: "plants/java-fern". Owned parts are saved under it. */
  id: string;
  /** What to ask for in a shop. */
  label: string;
  /** USD. */
  low: number;
  high: number;
  basis: "listed" | "estimate";
  ref?: { kind: "equipment" | "materials" | "plants" | "species"; id: string };
  owned: boolean;
}

/** With parts of which some are owned, the label and the price are those of what is still to buy. */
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
  /** Where it is more than one purchase. Together they cost what the line costs when nothing is owned. */
  parts?: readonly BudgetPart[];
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
  /** Ids of lines the user already has, for example "tank" and "stand", and of parts: "tools/net". */
  owned?: readonly string[];
  /** Offers a starter kit among the swaps as well. It changes the size of the tank, so only the reader can choose it. */
  kits?: boolean;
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

/** The heaters that the plan and the heater tool ask for. A room that keeps the tank warm by itself still gets one. */
export const heatersFor = (
  { tank, water, costs: home }: TankDesign,
  roomTempC = home?.roomTempC ?? COLD_ROOM_C,
): { count: number; eachW: number } =>
  heaterSize({ ...tank, targetC: water.tempC, roomC: roomTempC }) ?? {
    count: 1,
    eachW: SMALLEST_HEATER_W,
  };

/* ---------------------------------------------------------------- starter kits */

/** A record of kits of one size. One that covers several sizes at once cannot say what either of them costs. */
const isOneSize = ({ forTankL: [low, high] }: Equipment): boolean => high <= low * 1.35;
/** Kits differ by a few millimetres from maker to maker. */
const KIT_SLACK = 0.05;

export interface KitSize {
  kit: Equipment;
  tank: Pick<TankSpec, "lengthCm" | "widthCm" | "heightCm">;
}

/** Every kit with the tank that shops sell it with. */
export function kitSizes(kb: Kb): KitSize[] {
  return kb.equipment.flatMap((kit) => {
    if (kit.category !== "tank" || !/^tank-kit/.test(kit.id) || !isOneSize(kit)) return [];
    const [low, high] = kit.forTankL;
    const [tank] = SHOP_TANKS.map(({ inches: [length, width, height] }) => ({
      lengthCm: length * CM_PER_IN,
      widthCm: width * CM_PER_IN,
      heightCm: height * CM_PER_IN,
    }))
      .filter((t) => litresOf(t) >= low && litresOf(t) <= high)
      .sort(
        (a, b) =>
          Math.abs(litresOf(a) - mid([low, high])) - Math.abs(litresOf(b) - mid([low, high])),
      );
    return tank ? [{ kit, tank }] : [];
  });
}
export const litresOf = (t: KitSize["tank"]): number =>
  (t.lengthCm * t.widthCm * t.heightCm) / 1000;

/** Filters that come in kits. */
const isKitFilter = (type: EquipmentSpec["filterType"]): boolean =>
  type === "hob" || type === "internal";

/**
 * The kit that a design is bought as, and which lines it takes the place of. Null when the tank is no longer one that the
 * kit comes with. What has been changed since is bought beside it.
 */
function kitOf(
  design: TankDesign,
  kb: Kb,
  roomTempC?: number,
): { kit: Equipment; holds: ReadonlySet<string> } | null {
  const { tank, equipment, costs: home } = design;
  const kit = home?.kit === undefined ? undefined : kb.equipmentById.get(home.kit);
  if (!kit || tank.glass === "acrylic" || tank.frame === "rimless") return null;
  const litres = grossLitres(tank);
  const [low, high] = kit.forTankL;
  if (litres < low * (1 - KIT_SLACK) || litres > high * (1 + KIT_SLACK)) return null;
  const holds = new Set(["tank", "lid"]);
  if (isKitFilter(equipment.filterType)) holds.add("filter");
  if (equipment.lightLevel === "low") holds.add("light");
  // Small kits come without a heater. The power of the whole kit tells, and whether it would be strong enough.
  const { count, eachW } = heatersFor(design, roomTempC);
  if (count * eachW <= (kit.watts?.[1] ?? 0)) holds.add("heater");
  return { kit, holds };
}

/** The same plan in the tank of a kit. Everything in it keeps its place, and the bed its depth as far as that fits. */
function inKit(design: TankDesign, { kit, tank: dims }: KitSize, kb: Kb, owned: readonly string[]) {
  const { tank, scene, equipment, costs: home } = design;
  // The air of a sponge filter goes with it, unless the animals or warm water need more than a pump stirs in.
  const gasping = design.livestock.some(
    (l) => l.count > 0 && kb.speciesById.get(l.speciesId)?.flags.includes("high-oxygen"),
  );
  const airStone =
    equipment.airStone &&
    (equipment.filterType !== "sponge" || design.water.tempC >= 27 || gasping);
  const [kx, kz] = [dims.lengthCm / tank.lengthCm, dims.widthCm / tank.widthCm];
  const deepest = dims.heightCm / 3;
  return {
    tank: {
      ...tank,
      ...dims,
      shape: "rectangle",
      glass: "standard",
      frame: "black",
      lid: true,
      waterGapCm: Math.min(tank.waterGapCm, dims.heightCm / 4),
    },
    scene: {
      ...scene,
      substrate: {
        ...scene.substrate,
        frontCm: Math.min(scene.substrate.frontCm, deepest),
        backCm: Math.min(scene.substrate.backCm, deepest),
      },
      items: scene.items.map((item) => ({ ...item, x: item.x * kx, z: item.z * kz })),
    },
    equipment: {
      ...equipment,
      filterType: isKitFilter(equipment.filterType) ? equipment.filterType : "hob",
      filterId: null,
      filterStrength: "standard",
      turnover: TURNOVER.community[0],
      airStone,
      lightLevel: "low",
    },
    costs: {
      roomTempC: COLD_ROOM_C,
      pricePerKwh: DEFAULT_PRICE_PER_KWH,
      ...home,
      owned: [...owned],
      kit: kit.id,
    },
  } satisfies Partial<TankDesign>;
}

/** A tank much smaller or larger than the one that was planned is another plan. */
export const KIT_REACH = Math.log(1.5);

/**
 * The kit closest in size in which the same animals and plants do as well, and the change to the design that it takes.
 * Null for plants that need more than its light, and for a tank that is there already. `only` asks about one kit.
 */
export function kitFor(
  design: TankDesign,
  kb: Kb,
  owned: readonly string[] = design.costs?.owned ?? [],
  only?: string,
): (KitSize & { patch: Partial<TankDesign> & Pick<TankDesign, "tank"> }) | null {
  const { equipment, plants, plantLevel, costs: home } = design;
  const known = plants.length > 0 || plantLevel === "none";
  const dim = plants.every(({ plantId }) => kb.plantsById.get(plantId)?.light === "low");
  // Nobody swaps a tank that holds water for a box from the shop.
  const there = design.status !== "planning" || home?.kit || owned.includes("tank");
  if (there || !known || !dim || equipment.co2 === "injected") return null;
  const away = ({ tank }: KitSize): number =>
    Math.abs(Math.log(litresOf(tank) / grossLitres(design.tank)));
  return (
    kitSizes(kb)
      .filter((k) => away(k) <= KIT_REACH && (only === undefined || k.kit.id === only))
      .sort((a, b) => away(a) - away(b))
      .map((k) => ({ ...k, patch: inKit(design, k, kb, owned) }))
      .find(
        ({ patch }) =>
          animalsCope(design, patch, kb) && checkFlow({ ...design, ...patch }, kb).fit !== "weak",
      ) ?? null
  );
}

const LAMP_ROWS: Record<TankDesign["equipment"]["lightLevel"], RegExp> = {
  low: /^light-led/,
  medium: /^light-planted-mid/,
  high: /^light-planted-high/,
};

/** The records of the light to buy. Without plants, anything but a strong one is there to see by. */
export const lampRows = ({
  equipment: { lightLevel },
  plantLevel,
}: Pick<TankDesign, "equipment" | "plantLevel">): RegExp =>
  lightLevel === "high"
    ? /planted-high/
    : lightLevel === "medium" && plantLevel !== "none"
      ? /planted-mid|nano-planted/
      : /budget/;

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

type PartDraft = Omit<BudgetPart, "id" | "owned"> & {
  /** What tells it from the other parts of its line. */
  key: string;
  /** How many pieces, pots or packs. */
  count?: number;
};

/** What stands in for a stone of which the library knows no price, USD per kg, and for such an ornament, USD each. */
const UNKNOWN_STONE: Range = [4, 10];
const UNKNOWN_ORNAMENT: Range = [8, 25];

/** Rock, wood and leaves in the scene, by what they are made of: a shop weighs the one and counts the other. */
function hardscape(
  design: TankDesign,
  kb: Kb,
  prefs: Preferences,
): (PartDraft & { loose: boolean })[] {
  const found = new Map<string, { item: PlacedItem; count: number; kg: number; usd: Range }>();
  for (const item of design.scene.items) {
    if (item.kind !== "hardscape") continue;
    const key = pieceOf(item.asset)?.materialId ?? item.asset.replace(/-[a-z]$/, "");
    const known = found.get(key) ?? { item, count: 0, kg: 0, usd: [0, 0] };
    const kg = pieceKg(item);
    const [low, high] = piecePrice(item, kb) ?? times(UNKNOWN_STONE, kg);
    found.set(key, {
      item,
      count: known.count + 1,
      kg: known.kg + kg,
      usd: [known.usd[0] + low, known.usd[1] + high],
    });
  }
  return [...found].map(
    ([
      key,
      {
        item,
        count,
        kg,
        usd: [low, high],
      },
    ]) => {
      const material = materialOfPiece(item.asset, kb);
      const name = titleName(material?.name ?? key.replaceAll("-", " "));
      const loose = material?.type === "botanical";
      const say = SHOPPING_COPY.scape;
      return {
        key,
        label: loose
          ? say.packs(name, count)
          : pieceOf(item.asset)?.priceUsd
            ? say.pieces(name, count)
            : say.weight(name, fmtWeight(kg, prefs), count),
        count,
        loose,
        low,
        high,
        // Single pieces have a usual price. Only what is sold by weight has one in the library.
        basis: material && !pieceOf(item.asset)?.priceUsd ? "listed" : "estimate",
        ...(material ? { ref: { kind: "materials", id: material.id } as const } : {}),
      };
    },
  );
}

/** Ornaments and hides in the scene, each kind once. */
function ornaments(design: TankDesign, kb: Kb): PartDraft[] {
  const found = new Map<string, PartDraft & { count: number }>();
  for (const item of design.scene.items) {
    if (item.kind !== "decor") continue;
    const [low, high] = piecePrice(item, kb) ?? UNKNOWN_ORNAMENT;
    const known = found.get(item.asset);
    const count = (known?.count ?? 0) + 1;
    const material = materialOfPiece(item.asset, kb);
    found.set(item.asset, {
      key: item.asset,
      label: SHOPPING_COPY.ornament(item.asset, count),
      count,
      low: (known?.low ?? 0) + low,
      high: (known?.high ?? 0) + high,
      basis: "estimate",
      ...(material ? { ref: { kind: "materials", id: material.id } } : {}),
    });
  }
  return [...found.values()];
}

const countOf = (parts: readonly PartDraft[]): number =>
  parts.reduce((sum, { count = 1 }) => sum + count, 0);

/** What a shop packs the bed in: "Aquarium quartz sand, 2 bags of 20 lb". */
export function bagLabel(
  name: string,
  material: Material | undefined,
  { litres, kg }: { litres: number; kg: number },
  prefs: Preferences,
): string {
  const { bagSize, bagUnit } = usualBag(material, prefs);
  const byVolume = bagUnit === "l";
  return SHOPPING_COPY.bags(
    name,
    bagsFor(byVolume ? litres : kg, bagSize),
    // Soil is sold by the litre everywhere, so that is the figure on the bag.
    byVolume ? fmtVolume(bagSize, METRIC) : fmtWeight(bagSize, prefs),
  );
}

/** Words of a food in an animal's record, by the record of the pack that holds it. */
const FOOD_ROWS: readonly (readonly [id: string, words: RegExp])[] = [
  ["food-shrimp", /shrimp (pellet|food)/i],
  ["food-algae-wafers", /algae wafer|spirulina (wafer|tablet)|^wafers$/i],
  ["food-sinking-wafers", /sinking (carnivore )?(pellet|wafer|tablet)/i],
  [
    "food-goldfish-cichlid-pellets",
    /(cichlid|goldfish|mbuna|koi|large|floating|carnivore) pellet/i,
  ],
  [
    "food-micro-pellets",
    /micro ?(pellet|granule)|(small|fine).*(pellet|granule)|^(pellets|granules)$/i,
  ],
  ["food-flakes", /flake/i],
];
/** For animals that take nothing dry, such as most puffers. */
const FROZEN_ROW = ["food-frozen", /frozen|bloodworm|daphnia|brine shrimp|mysis|krill/i] as const;

/** Packs that suit an animal, by the foods in its record. */
function packsFor({ group, foods }: Species): string[] {
  if (group === "betta") return ["food-betta-pellets"];
  const holding = ([, words]: readonly [string, RegExp]): boolean =>
    foods.some((food) => words.test(food));
  const dry = FOOD_ROWS.filter(holding).map(([id]) => id);
  return dry.length ? dry : holding(FROZEN_ROW) ? [FROZEN_ROW[0]] : [];
}

/** As few packs as feed everyone, each with the animals it is for. */
export function firstFoods(
  design: TankDesign,
  kb: Kb,
): { food: Equipment; speciesIds: readonly string[] }[] {
  let hungry = design.livestock.flatMap(({ speciesId, count }) => {
    const species = kb.speciesById.get(speciesId);
    const packs = species && count > 0 ? packsFor(species) : [];
    return packs.some((id) => kb.equipmentById.has(id)) ? [{ speciesId, packs }] : [];
  });
  const out: { food: Equipment; speciesIds: string[] }[] = [];
  while (hungry.length) {
    const eaters = (id: string): number => hungry.filter((h) => h.packs.includes(id)).length;
    const [food] = [...new Set(hungry.flatMap((h) => h.packs))]
      .flatMap((id) => kb.equipmentById.get(id) ?? [])
      .sort((a, b) => eaters(b.id) - eaters(a.id) || mid(a.priceUsd) - mid(b.priceUsd));
    const fed = hungry.filter((h) => h.packs.includes(food.id));
    out.push({ food, speciesIds: fed.map((h) => h.speciesId) });
    hungry = hungry.filter((h) => !fed.includes(h));
  }
  return out;
}

const lowerStart = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** A bottle of ammonium chloride or plain ammonia, USD. No record has its price, so it is an estimate. */
const AMMONIA_USD: Range = [7, 15];

/** What cleaning and moving fish take. The library has no record of a bucket or an algae pad. */
function toolsFor(kb: Kb, litres: number): PartDraft[] {
  const say = SHOPPING_COPY.tools;
  const listed = (key: string, label: string, row: Equipment | undefined, usual: Range) => ({
    key,
    label,
    low: row?.priceUsd[0] ?? usual[0],
    high: row?.priceUsd[1] ?? usual[1],
    basis: row ? ("listed" as const) : ("estimate" as const),
    ...(row ? { ref: { kind: "equipment" as const, id: row.id } } : {}),
  });
  return [
    listed("vacuum", say.vacuum, equipmentFor(kb, "tool", litres, /^gravel-vacuum/), [12, 25]),
    listed("net", say.net, equipmentFor(kb, "tool", litres, /^fish-net/), [4, 8]),
    listed(
      "thermometer",
      say.thermometer,
      equipmentFor(kb, "test", litres, /thermometer/),
      [4, 12],
    ),
    listed("bucket", say.bucket, undefined, [4, 10]),
    listed("pad", say.pad, undefined, [3, 10]),
  ];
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
  const { tank, equipment } = design;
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
  /** A line of several purchases. It names and prices what is not owned yet, or all of it once everything is. */
  const addParts = <T extends PartDraft>(
    id: string,
    group: BudgetGroup,
    drafts: readonly T[],
    name: (left: readonly T[]) => string,
    extra: Pick<BudgetLine, "detail"> = {},
  ): void => {
    if (!drafts.length) return;
    const has = (key: string): boolean => owned.includes(id) || owned.includes(`${id}/${key}`);
    const left = drafts.filter(({ key }) => !has(key));
    const counted = left.length ? left : drafts;
    const total = (end: "low" | "high"): number => counted.reduce((sum, d) => sum + d[end], 0);
    oneOff.push({
      id,
      group,
      label: name(counted),
      low: total("low"),
      high: total("high"),
      basis: counted.every((d) => d.basis === "listed") ? "listed" : "estimate",
      owned: !left.length,
      parts: drafts.map(({ key, label, low, high, basis, ref }) => ({
        id: `${id}/${key}`,
        label,
        low,
        high,
        basis,
        owned: has(key),
        ...(ref ? { ref } : {}),
      })),
      ...extra,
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
    if (bought?.holds.has(id)) return row;
    add(id, group, label, part(row?.priceUsd ?? fallback), {
      detail: detail ?? (row ? row.name : say.details.estimate),
      ...(row ? { ref: { kind: "equipment", id: row.id } } : {}),
    });
    if (row) yearly.push(row.replacementUsdPerYear);
    return row;
  };

  const bought = kitOf(design, kb, roomTempC);
  if (bought) {
    const { kit, holds } = bought;
    add("kit", "tank", say.lines.kit(tankSizeName(tank, prefs)), kit.priceUsd, {
      detail: say.details.kit(equipment.heater && !holds.has("heater")),
      ref: { kind: "equipment", id: kit.id },
    });
    yearly.push(kit.replacementUsdPerYear);
  }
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
  if (equipment.heater && !bought?.holds.has("heater")) {
    const { count, eachW } = heatersFor(design, roomTempC);
    const row = heaterRow(kb, eachW);
    const each = row?.priceUsd ?? ([14 + eachW * 0.12, 30 + eachW * 0.25] as const);
    add("heater", "equipment", say.lines.heater(count, eachW), times(each, count), {
      ...(row ? { ref: { kind: "equipment", id: row.id } } : { detail: say.details.estimate }),
    });
  }

  const strong = equipment.lightLevel === "high";
  const planted = design.plantLevel !== "none";
  const lightRows = lampRows(design);
  const lightPrice: Range = strong
    ? [80 + litres, 130 + litres * 1.6]
    : lightRows.test("budget")
      ? [20 + litres * 0.1, 40 + litres * 0.2]
      : [60 + litres * 0.5, 110 + litres];
  const lamp = gear("light", "equipment", say.lines.light, "light", lightRows, lightPrice);
  const lampWatts = mid(lamp?.watts ?? times(strong ? [0.4, 0.6] : [0.12, 0.25], litres));

  if (equipment.co2 === "injected") {
    const row = equipmentFor(kb, "co2", litres, /regulator|paintball/);
    const checker = equipmentFor(kb, "co2", litres, /drop-checker/);
    const draft = (key: string, label: string, r: Equipment | undefined, usual: Range) => {
      if (r) yearly.push(r.replacementUsdPerYear);
      const [low, high] = r?.priceUsd ?? usual;
      const part: PartDraft = { key, label, low, high, basis: r ? "listed" : "estimate" };
      return r ? { ...part, ref: { kind: "equipment" as const, id: r.id } } : part;
    };
    addParts(
      "co2",
      "equipment",
      [
        draft("system", say.lines.co2, row, [160, 280]),
        draft("drop-checker", say.lines.dropChecker, checker, [8, 20]),
      ],
      ([first]) => first.label,
    );
    pumpWatts += (mid(row?.watts ?? [2, 5]) * equipment.lightHours) / 24;
  } else if (equipment.co2 === "liquid")
    gear("co2", "equipment", say.lines.liquidCarbon, "fertiliser", /liquid-carbon/, [10, 20]);

  const bedL = bedLitres(design);
  if (bedL > 0) {
    const { baseL, capL, baseKg, capKg, kg, price } = bedEstimate(
      tank,
      design.substrateId,
      bedL,
      substrate,
      cap,
      0,
      prefs,
    );
    const layer = (
      key: string,
      m: Material | undefined,
      amount: { litres: number; kg: number },
    ): PartDraft => {
      const [low, high] = times(
        m?.priceUsdPerKg ?? [1, 3],
        inWholeBags(amount, usualBag(m, prefs)),
      );
      return {
        key,
        label: bagLabel(m ? titleName(m.name) : say.lines.substrateUnknown, m, amount, prefs),
        low,
        high,
        basis: m ? "listed" : "estimate",
        ...(m ? { ref: { kind: "materials", id: m.id } } : {}),
      };
    };
    if (capKg > 0) {
      const layers = [
        layer("soil", substrate, { litres: baseL, kg: baseKg }),
        layer("cap", cap, { litres: capL, kg: capKg }),
      ];
      addParts("substrate", "scape", layers, (left) =>
        left.length > 1
          ? say.lines.cappedSoil(fmtWeight(baseKg, prefs), fmtWeight(capKg, prefs))
          : left[0].label,
      );
    } else
      add(
        "substrate",
        "scape",
        substrate
          ? say.lines.substrate(substrate.name, fmtWeight(kg, prefs))
          : say.lines.substrateUnknown,
        price ?? times([1, 3], inWholeBags({ litres: bedL, kg }, usualBag(substrate, prefs))),
        substrate && price ? { ref: { kind: "materials", id: substrate.id } } : {},
      );
  }
  addParts("hardscape", "scape", hardscape(design, kb, prefs), (left) =>
    say.lines.hardscape(
      countOf(left.filter((p) => !p.loose)),
      countOf(left.filter((p) => p.loose)),
    ),
  );
  addParts("ornaments", "scape", ornaments(design, kb), (left) =>
    say.lines.ornaments(countOf(left)),
  );

  const pots = new Map<string, number>();
  for (const { plantId, count } of design.plants)
    if (count > 0) pots.set(plantId, (pots.get(plantId) ?? 0) + count);
  addParts(
    "plants",
    "plants",
    [...pots].map(([plantId, count]): PartDraft => {
      const plant = kb.plantsById.get(plantId);
      const [low, high] = times(plant?.priceUsd ?? [5, 10], count);
      const name = titleName(plant?.name ?? plantId.replaceAll("-", " "));
      return {
        key: plantId,
        label: SHOPPING_COPY.plant(name, plant?.form, count),
        count,
        low,
        high,
        basis: plant ? "listed" : "estimate",
        ...(plant ? { ref: { kind: "plants", id: plantId } } : {}),
      };
    }),
    (left) => say.lines.plants(countOf(left)),
  );
  // Without a list of plants the plan says how much is planted, and the jobs ask for the same.
  const fed = planted && substrate?.id !== DIRT_ID;
  if (fed)
    gear(
      "first-fertiliser",
      "plants",
      say.lines.firstFertiliser,
      "fertiliser",
      /all-in-one/,
      [12, 25],
    );
  if (needsRootTabs(design, kb))
    gear("root-tabs", "plants", say.lines.rootTabs, "fertiliser", /root-tabs/, [10, 25]);

  const heads = new Map<string, number>();
  for (const { speciesId, count } of design.livestock)
    if (count > 0) heads.set(speciesId, (heads.get(speciesId) ?? 0) + count);
  const groups = heads.size ? stockingOrder(design, kb) : [];
  for (const [speciesId, count] of heads) {
    const species = kb.speciesById.get(speciesId);
    if (!species) continue;
    const ref = { kind: "species", id: speciesId } as const;
    const id = `animal-${speciesId}`;
    const batches = groups.flatMap(({ animals }, i) => {
      const now = animals.find((l) => l.speciesId === speciesId)?.count ?? 0;
      return now ? [{ key: String(i + 1), count: now }] : [];
    });
    const later = batches.reduce((sum, b) => sum + b.count, 0);
    // What the order leaves out is in the water already.
    if (later < count) batches.unshift({ key: "in", count: count - later });
    if (batches.length > 1)
      addParts(
        id,
        "animals",
        batches.map(({ key, count: n }): PartDraft => {
          const [low, high] = times(species.priceUsd, n);
          return { key, label: countName(species, n), count: n, low, high, basis: "listed", ref };
        }),
        (left) => countName(species, countOf(left)),
      );
    else add(id, "animals", countName(species, count), times(species.priceUsd, count), { ref });
  }
  addParts(
    "first-food",
    "care",
    firstFoods(design, kb).map(({ food }): PartDraft => ({
      key: food.id,
      label: food.name,
      low: food.priceUsd[0],
      high: food.priceUsd[1],
      basis: "listed",
      ref: { kind: "equipment", id: food.id },
    })),
    (left) =>
      sentence(
        listNames(
          left.map((p) => lowerStart(p.label)),
          9,
        ),
      ),
  );

  gear("test-kit", "care", say.lines.testKit, "test", /liquid-master/, [30, 50]);
  gear(
    "conditioner",
    "care",
    say.lines.conditioner,
    "conditioner",
    design.water.tapTreatment === "chloramine" ? /ammonia-binding/ : /basic/,
    [8, 16],
  );
  // The master kit has no test for hardness, which the start of a filter and every later check ask for.
  gear("test-hardness", "care", say.lines.testHardness, "test", /gh-kh/, [10, 18]);
  // Without a fishless start there is nothing to feed: the soil or the animals give off ammonia themselves.
  if (design.substrateId !== DIRT_ID && startMethod(design, kb) === "fishless")
    add("ammonia", "care", say.lines.ammonia, AMMONIA_USD, { detail: say.details.ammonia });
  const tools = toolsFor(kb, litres);
  addParts("tools", "care", tools, (left) =>
    left.length === tools.length
      ? say.lines.tools
      : sentence(
          listNames(
            left.map((p) => lowerStart(p.label)),
            9,
          ),
        ),
  );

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
  if (fed) {
    const need =
      { none: 0, light: 0.4, moderate: 0.7, heavy: 1 }[design.plantLevel] *
      (equipment.co2 === "injected" ? 2.5 : 1);
    add(
      "fertiliser",
      "running",
      say.lines.fertiliser,
      times([0.6 + litres * 0.006, 1.2 + litres * 0.014], need),
      { detail: say.details.fertiliser },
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

/** What there is to buy once, without the savings and totals that take longer to work out. */
export const oneOffLines = (
  design: TankDesign,
  kb: Kb,
  options: BudgetOptions = {},
): readonly BudgetLine[] => costs(design, kb, options).oneOff;

/** Above this stocking level there is no margin left for a smaller filter. */
const COMFORT_PERCENT = 90;

/** Whether the animals would do as well with the changed equipment: enough capacity and nothing new to warn about. */
function animalsCope(design: TankDesign, patch: Partial<TankDesign>, kb: Kb): boolean {
  const after = { ...design, ...patch };
  if (stocking(after, kb).percent > COMFORT_PERCENT) return false;
  const before = new Map(checkTank(design, kb).map((i) => [i.id, i.severity]));
  // A warning that turns into a stop is as new as one that was not there.
  return checkTank(after, kb).every(
    ({ id, severity }) =>
      severity === "note" || before.get(id) === severity || before.get(id) === "stop",
  );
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

  const kit = options.kits ? kitFor(design, kb, options.owned) : null;
  if (kit) {
    const size = (t: TankSpec): string => tankInSentence(t, options.prefs ?? METRIC);
    const resized = Math.abs(litresOf(kit.tank) / litresOf(tank) - 1) > KIT_SLACK;
    offer("kit", say.kit(size(kit.patch.tank), resized), kit.patch);
  }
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

  const drivers =
    setup.over > 0
      ? oneOff
          .filter((l) => !l.owned)
          .sort((a, b) => b.low + b.high - a.low - a.high)
          .slice(0, 3)
      : [];
  const gap = setup.over;
  const closes = (s: BudgetSwap): boolean => s.saves >= gap;
  // Each one is a whole sum of its own. Most callers only want the totals, so they wait until somebody asks.
  let swaps: BudgetSwap[] | undefined;
  if (drivers.length)
    setup.text += ` ${say.drivers(listNames(drivers.map((l) => lowerStart(l.label))))}`;

  return {
    oneOff,
    monthly,
    setup,
    running,
    stages: stages.filter((s) => s.label !== ""),
    kwhPerMonth,
    drivers,
    get swaps() {
      swaps ??= swapsFor(design, kb, options, base).sort((a, b) => {
        if (closes(a) !== closes(b)) return closes(a) ? -1 : 1;
        return gap > 0 && closes(a) ? a.saves - b.saves : b.saves - a.saves;
      });
      return swaps;
    },
  };
}
