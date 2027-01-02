import type { Kb } from "../data/kb";
import type { Equipment, Product } from "../data/schema";
import { FILTER_ROWS, heatersFor, lampRows } from "./budget";
import { checkFlow } from "./flow";
import { grossLitres } from "./geometry";
import { materialClashes } from "./materialClash";
import type { MaterialClash } from "./materialClash";
import { harmsOf, unprovenFor, worstOf } from "./productRisks";
import type { Harm } from "./productRisks";
import type { LightLevel, TankDesign } from "./types";

/*
 * Whether a product suits a tank. This is the one rule for the library, Ask and the shopping list, and each of them has
 * its own words for the reason. A product is judged by what the app says the tank needs and not by the tank sizes on the
 * box, except where the box is all there is.
 */

export type FitReason =
  /** By the tank sizes on the box, or of its type. */
  | "size"
  | "tooSmall"
  | "tooLarge"
  | "flow"
  | "weakFlow"
  | "strongFlow"
  | "heat"
  | "weakHeat"
  | "strongHeat"
  /** One record for every power it comes in. */
  | "anyPower"
  | "sameTank"
  | "smallerTank"
  | "largerTank"
  /** A kit that leaves out the heater this tank needs. */
  | "noHeater"
  | "light"
  | "lightAnyLength"
  /** Too weak for the plants that are in the tank. */
  | "dimLight"
  | "otherLight"
  | "tooLong"
  | "tooShort"
  | "material"
  | "clash"
  | "piece"
  | "tooWide"
  | "tooTall"
  | "chloramine"
  | "harm";

export interface ProductFit {
  level: "yes" | "maybe" | "no";
  reason: FitReason;
  /** How far from exactly right, to put the best first. */
  away: number;
  /** Set where only the maker's own tank sizes speak for it. */
  byMaker?: true;
  /** The heaters that the tank needs. */
  heaters?: { count: number; eachW: number };
  /** With "clash". */
  clash?: MaterialClash;
  /** With "harm". */
  harms?: readonly Harm[];
}

/** A heater this much stronger than needed still holds the temperature, and a stuck one does not boil the tank. */
export const STRONGEST_HEATER = 1.5;
/** Tank sizes on a box are round numbers, and kits that are called the same size differ more. */
const SIZE_SLACK = 0.1;
const KIT_SLACK = 0.15;
/** How the notes of a kit say that its box holds none, or that nobody is sure. */
const WITHOUT_HEATER = /\bno heater\b/i;
const ROUNDING = 0.5;

const yes = (reason: FitReason, away = 0): ProductFit => ({ level: "yes", reason, away });
const maybe = (reason: FitReason, away = 1): ProductFit => ({ level: "maybe", reason, away });
const no = (reason: FitReason, away = 2): ProductFit => ({ level: "no", reason, away });

/** By a range of tank sizes. One figure, or none to start from, means "up to". */
function byRange([low, high]: readonly [number, number], litres: number): ProductFit {
  const away = Math.abs(Math.log(high / litres));
  if (litres > high * (1 + SIZE_SLACK)) return no("tooSmall", 2 + away);
  return low > 1 && low < high && litres < low * (1 - SIZE_SLACK)
    ? maybe("tooLarge", 1 + away)
    : yes("size", away);
}

/** By the sizes that the maker names, or else by those that things of its type are made for. */
function bySize({ makerTankL }: Product, type: Equipment | undefined, litres: number) {
  if (makerTankL) return { ...byRange(makerTankL, litres), byMaker: true } as const;
  return type ? byRange(type.forTankL, litres) : null;
}

const typeOf = ({ equipmentId }: Product, kb: Kb): Equipment | undefined =>
  kb.equipmentById.get(equipmentId ?? "");

function filterFit(p: Product, design: TankDesign, kb: Kb): ProductFit | null {
  const litres = grossLitres(design.tank);
  if (p.ratedLph === undefined) return bySize(p, typeOf(p, kb), litres);
  // The flow on the box is that of an empty filter, and so are the figures the tank is judged by.
  const turnover = p.ratedLph / litres;
  const types = Object.keys(FILTER_ROWS) as (keyof typeof FILTER_ROWS)[];
  const filterType =
    types.find((type) => FILTER_ROWS[type].test(p.equipmentId ?? "")) ?? "canister";
  const { fit, low, high } = checkFlow(
    { ...design, equipment: { ...design.equipment, filterType, turnover } },
    kb,
  );
  const away = Math.abs(Math.log(turnover / ((low + high) / 2)));
  if (fit === "weak") return no("weakFlow", 2 + away);
  return fit === "strong" ? maybe("strongFlow", 1 + away) : yes("flow", away);
}

function heaterFit(p: Product, design: TankDesign, kb: Kb): ProductFit | null {
  const { watts } = p;
  const heaters = heatersFor(design);
  if (!watts) {
    // "Heater, 25, 35 and 50 W": its name says how far the powers go.
    const strongest = /(\d+) W\b/.exec(p.model)?.[1];
    if (strongest && Number(strongest) < heaters.eachW) return { ...no("weakHeat"), heaters };
    const size = bySize(p, typeOf(p, kb), grossLitres(design.tank));
    return size?.level === "yes" ? { ...size, reason: "anyPower", heaters } : size;
  }
  const away = Math.abs(Math.log(watts / heaters.eachW));
  const fit =
    watts < heaters.eachW
      ? no("weakHeat", 2 + away)
      : watts > heaters.eachW * STRONGEST_HEATER
        ? maybe("strongHeat", 1 + away)
        : yes("heat", away);
  return { ...fit, heaters };
}

function kitFit({ makerTankL, watchOut }: Product, design: TankDesign): ProductFit | null {
  if (!makerTankL) return null;
  const litres = grossLitres(design.tank);
  const [low, high] = makerTankL;
  const size = low > 1 ? (low + high) / 2 : high;
  const away = Math.abs(Math.log(size / litres));
  if (litres >= size * (1 - KIT_SLACK) && litres <= size * (1 + KIT_SLACK))
    return design.equipment.heater && WITHOUT_HEATER.test(watchOut ?? "")
      ? maybe("noHeater", 1 + away)
      : yes("sameTank", away);
  return maybe(size < litres ? "smallerTank" : "largerTank", 1 + away);
}

const BRIGHTNESS: Record<LightLevel, number> = { low: 1, medium: 2, high: 3 };
/** What a class of lamp is good for, by its page in the library: 1 is enough to see by and for undemanding plants. */
export const brightnessOf = ({ equipmentId = "" }: Pick<Product, "equipmentId">): number =>
  /high/.test(equipmentId) ? 3 : /mid|nano-planted/.test(equipmentId) ? 2 : 1;
/** How bright a lamp has to be for these plants. 0 without any. */
export const brightnessFor = (plants: readonly { light: LightLevel }[]): number =>
  Math.max(0, ...plants.map(({ light }) => BRIGHTNESS[light]));

function lightFit(p: Product, design: TankDesign, kb: Kb): ProductFit | null {
  const { tank } = design;
  const plants = design.plants.flatMap(({ plantId, count }) =>
    count > 0 ? (kb.plantsById.get(plantId) ?? []) : [],
  );
  if (brightnessOf(p) < brightnessFor(plants)) return no("dimLight");
  if (!lampRows(design).test(p.equipmentId ?? "")) return maybe("otherLight");
  const length = p.sizeCm?.[0];
  if (length !== undefined) {
    const away = Math.abs(Math.log(length / tank.lengthCm));
    // One that is too long falls in, and a short one leaves the ends dark.
    if (length > tank.lengthCm * 1.05) return no("tooLong", 2 + away);
    return length < tank.lengthCm * 0.5 ? maybe("tooShort", 1 + away) : yes("light", away);
  }
  const size = bySize(p, typeOf(p, kb), grossLitres(tank));
  return size && size.level !== "yes" ? size : yes("lightAnyLength", size?.away);
}

/** Whether it goes in, either way round, and whether its material works against the animals. */
function pieceFit(p: Product, design: TankDesign, kb: Kb): ProductFit | null {
  const { tank } = design;
  const material = kb.materialsById.get(p.materialId ?? "");
  const clashes = material ? materialClashes(design, kb, material) : [];
  const stop = clashes.find((c) => c.severity === "stop");
  const clash = stop ?? clashes.find((c) => c.severity === "warn");
  if (clash) return { ...(stop ? no("clash", 3) : maybe("clash", 2)), clash };
  if (!p.sizeCm) return p.kind === "substrate" && material ? yes("material") : null;
  const [length, width, height] = p.sizeCm;
  const lies = (a: number, b: number): boolean => a <= tank.lengthCm && b <= tank.widthCm;
  const depth = tank.heightCm - tank.waterGapCm - design.scene.substrate.frontCm;
  if (!lies(length, width) && !lies(width, length)) return no("tooWide");
  return height > depth + ROUNDING ? maybe("tooTall") : yes("piece");
}

/** By size, flow, power and material alone. Null where the tank makes no difference, such as for food. */
export function sizeFit(p: Product, design: TankDesign, kb: Kb): ProductFit | null {
  switch (p.kind) {
    case "filter":
      return filterFit(p, design, kb);
    case "heater":
      return heaterFit(p, design, kb);
    case "kit":
      return kitFit(p, design);
    case "light":
      return lightFit(p, design, kb);
    case "substrate":
    case "ornament":
    case "plastic-plant":
      return pieceFit(p, design, kb);
    case "conditioner":
      return design.water.tapTreatment === "chloramine" &&
        p.equipmentId !== "conditioner-ammonia-binding"
        ? maybe("chloramine")
        : null;
    case "air":
      return bySize(p, typeOf(p, kb), grossLitres(design.tank));
    default:
      return bySize(p, undefined, grossLitres(design.tank));
  }
}

/** The same with whom it may harm. Null also for medicines, which are never called suitable. */
export function productFit(p: Product, design: TankDesign, kb: Kb): ProductFit | null {
  const harms = harmsOf(p, design, kb);
  const level = worstOf(harms);
  const fit = sizeFit(p, design, kb);
  if (p.kind === "medicine" || level === "info") return fit;
  // A hide that does not fit in the tank is out, whatever its notes say about the betta.
  const onlyNotes = harms.every((h) => h.mentioned || h.level === "info");
  if (onlyNotes && fit && fit.level !== "yes") return fit;
  return { ...(level === "no" ? no("harm") : maybe("harm")), harms };
}

/** Whether it stays in a list of what suits the tank: nothing in the tank speaks against it. */
export function isForTank(p: Product, design: TankDesign, kb: Kb): boolean {
  if (p.kind !== "medicine") return (productFit(p, design, kb)?.level ?? "yes") === "yes";
  const harms = harmsOf(p, design, kb);
  return worstOf(harms) === "info" && !unprovenFor(harms, design, kb).length;
}
