import { calmOutlet } from "../../../copy/flow";
import { planCopy } from "../../../copy/plan";
import type { Kb } from "../../../data";
import type { Plant, Species } from "../../../data/schema";
import { COLD_ROOM_C, DEFAULT_PRICE_PER_KWH, heaterAverageWatts } from "../../../domain/budget";
import { heaterSize as heaterFor, REAL_FLOW } from "../../../domain/calculators";
import { parameterWindow } from "../../../domain/compatibility";
import { checkFlow } from "../../../domain/flow";
import { grossLitres } from "../../../domain/geometry";
import { listNames, lowerName, pluralName, sentence } from "../../../domain/names";
import { stocking, stockRows } from "../../../domain/stocking";
import type { HomeCosts, LightLevel, Preferences, TankDesign } from "../../../domain/types";
import { fmtTemp, fmtVolume } from "../../../domain/units";
import type { Health } from "./water";

export type Part = "filter" | "heater" | "light" | "co2" | "air" | "lid";

export interface SizingCheck {
  part: Part;
  health: Health;
  text: string;
  /** More to know, or what to buy. */
  detail?: string;
}

const copy = planCopy.equipment;

const DEFAULT_COSTS: HomeCosts = {
  owned: [],
  roomTempC: COLD_ROOM_C,
  pricePerKwh: DEFAULT_PRICE_PER_KWH,
};
export const costsOf = (design: TankDesign): HomeCosts => design.costs ?? DEFAULT_COSTS;

export interface HeaterSize {
  /** W used on average when the room is at its coldest. */
  average: number;
  /** Rated power of each heater to buy, W. */
  each: number;
  /** Large tanks share the work between two or more, so one failure is not a disaster. */
  count: number;
}

/** The heater that holds the planned temperature on the coldest night, or null when the room does it alone. */
export function heaterSize(design: TankDesign, roomTempC: number): HeaterSize | null {
  const heated = { ...design, equipment: { ...design.equipment, heater: true } };
  const average = heaterAverageWatts(heated, roomTempC);
  const size = heaterFor({ ...design.tank, targetC: design.water.tempC, roomC: roomTempC });
  return average < 1 || !size ? null : { average, each: size.eachW, count: size.count };
}

const names = (plants: readonly Plant[]): string => listNames(plants.map((p) => lowerName(p.name)));

function checkFilter(design: TankDesign, kb: Kb, prefs: Preferences): SizingCheck {
  const { low, high, fit, calm } = checkFlow(design, kb);
  const at = (health: Health, text: string, detail?: string): SizingCheck => ({
    part: "filter",
    health,
    text,
    detail,
  });
  if (fit === "none") return at("warn", copy.flow.none);
  // The library gives these turnovers for the flow on the label.
  const rated = (grossLitres(design.tank) * (low + high)) / 2;
  const pump = copy.flow.pump(fmtVolume(Math.round(rated / 50) * 50, prefs), REAL_FLOW * 100);
  if (fit === "weak") return at("warn", copy.flow.weak(low, high), pump);
  const quiet = calm.length ? calmOutlet(listNames(calm.map((s) => pluralName(s.name)))) : null;
  if (fit === "strong") return at("warn", copy.flow.strong(low, high), quiet ?? pump);
  const words = !design.livestock.length
    ? copy.flow.empty
    : design.equipment.turnover > high
      ? copy.flow.more
      : copy.flow.good;
  return at("good", words(low, high), quiet ?? pump);
}

function checkHeater(design: TankDesign, kb: Kb, prefs: Preferences): SizingCheck {
  const { roomTempC } = costsOf(design);
  const { heater, heaterWatts } = design.equipment;
  const room = fmtTemp(roomTempC, prefs);
  const say = copy.heat;
  const at = (health: Health, text: string, detail?: string): SizingCheck => ({
    part: "heater",
    health,
    text,
    detail,
  });
  if (!heater) {
    const wanted = parameterWindow(design, kb).tempC;
    return wanted && wanted.low > roomTempC
      ? at("warn", say.missing(fmtTemp(wanted.low, prefs), room))
      : at("good", say.notNeeded);
  }
  const size = heaterSize(design, roomTempC);
  if (!size) return at("good", say.notNeeded);
  const target = fmtTemp(design.water.tempC, prefs);
  const buy = size.count > 1 ? say.several(size.count, size.each) : say.watts(size.each);
  const average = say.average(say.watts(Math.max(1, Math.round(size.average / 5) * 5)));
  if (heaterWatts === undefined) return at("good", say.buy(buy, target, room), average);
  const have = say.watts(heaterWatts);
  // Below this it would have to run without a break all night.
  if (heaterWatts < size.average * 1.1) return at("warn", say.small(have, buy, target), average);
  if (heaterWatts > size.each * size.count * 2)
    return at("note", say.large(have, sentence(buy)), average);
  return at("good", say.enough(have, target, room), average);
}

const LIGHT: Record<LightLevel, number> = { low: 0, medium: 1, high: 2 };

export function plantRows(design: TankDesign, kb: Kb): { plant: Plant; count: number }[] {
  return design.plants.flatMap(({ plantId, count }) => {
    const plant = kb.plantsById.get(plantId);
    return plant && count > 0 ? [{ plant, count }] : [];
  });
}

export const needsMoreLight = (plant: Plant, design: TankDesign): boolean =>
  LIGHT[plant.light] > LIGHT[design.equipment.lightLevel];

function checkLight(design: TankDesign, plants: readonly Plant[]): SizingCheck {
  const { lightLevel, lightHours, co2 } = design.equipment;
  const say = copy.lit;
  const at = (health: Health, text: string): SizingCheck => ({ part: "light", health, text });
  if (!plants.length) return at("good", say.noPlants);
  const dim = plants.filter((p) => needsMoreLight(p, design));
  if (dim.length) return at("warn", say.dim(names(dim)));
  if (lightHours > 10) return at("warn", say.long);
  if (lightHours < 6) return at("note", say.short);
  if (lightLevel === "high" && co2 !== "injected") return at("warn", say.algae);
  return at("good", say.good);
}

function checkCo2(design: TankDesign, plants: readonly Plant[]): SizingCheck {
  const { co2 } = design.equipment;
  const say = copy.carbon;
  const at = (health: Health, text: string): SizingCheck => ({ part: "co2", health, text });
  if (!plants.length) return at(co2 === "none" ? "good" : "note", say.noPlants);
  if (co2 === "injected") return at("good", say.care);
  const required = plants.filter((p) => p.co2 === "required");
  if (required.length) return at("warn", say.required(sentence(names(required))));
  if (co2 === "liquid") return at("good", say.good);
  const helpful = plants.filter((p) => p.co2 === "helpful");
  return at("good", helpful.length ? say.helpful(sentence(names(helpful))) : say.notNeeded);
}

function checkAir(design: TankDesign, percent: number): SizingCheck {
  const { airStone, co2, filterType } = design.equipment;
  const say = copy.airText;
  const at = (health: Health, text: string): SizingCheck => ({ part: "air", health, text });
  if (airStone) return co2 === "injected" ? at("note", say.gas) : at("good", say.on);
  const short = design.water.tempC >= 27 && percent > 70 && filterType !== "sponge";
  return short ? at("note", say.warm) : at("good", say.fine);
}

function checkLid(design: TankDesign, animals: readonly Species[]): SizingCheck {
  const say = copy.lidText;
  if (design.tank.lid) return { part: "lid", health: "good", text: say.on };
  const jumpers = animals.filter((s) => s.flags.includes("jumper"));
  if (!jumpers.length) return { part: "lid", health: "good", text: say.open };
  const who = sentence(listNames(jumpers.map((s) => pluralName(s.name))));
  return { part: "lid", health: "warn", text: say.jumpers(who) };
}

/** Each piece of equipment against the size of the tank and what lives in it. */
export function checkEquipment(
  design: TankDesign,
  kb: Kb,
  prefs: Preferences,
): Record<Part, SizingCheck> {
  const plants = plantRows(design, kb).map((r) => r.plant);
  const animals = stockRows(design, kb).map((r) => r.species);
  return {
    filter: checkFilter(design, kb, prefs),
    heater: checkHeater(design, kb, prefs),
    light: checkLight(design, plants),
    co2: checkCo2(design, plants),
    air: checkAir(design, stocking(design, kb).percent),
    lid: checkLid(design, animals),
  };
}
