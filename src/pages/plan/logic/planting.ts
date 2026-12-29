import { planCopy } from "../../../copy/plan";
import type { Kb } from "../../../data";
import type { Plant } from "../../../data/schema";
import { zoneOf } from "../../../domain/layout";
import { coverOf, levelOfCover } from "../../../domain/planting";
import type { PlantLevel, Preferences, TankDesign } from "../../../domain/types";
import { fmtRange } from "../../../domain/units";
import { bedMaterial } from "../../stock/logic/bed";
import { needsMoreLight, plantRows } from "./sizing";

export type Zone = ReturnType<typeof zoneOf>;
export const ZONES: readonly Zone[] = ["back", "middle", "front", "attached", "surface"];

export interface PlantRow {
  plant: Plant;
  count: number;
  zone: Zone;
  /** Distance between two of them, cm. Null for plants that do not root in the floor. */
  spacingCm: number | null;
  remarks: Remark[];
}

/** What the plant needs that the plan does not offer. */
export interface Remark {
  /** A warning also shows in "What to do next". A note does not: the plant lives, or a regular job covers it. */
  health: "warn" | "note";
  text: string;
}

export interface PlantingPlan {
  rows: PlantRow[];
  total: number;
  /** Share of the floor covered once grown in, 0..100. */
  cover: number;
  /** The plant level that this comes closest to. */
  level: PlantLevel;
}

function remarksFor(
  plant: Plant,
  design: TankDesign,
  richBed: boolean,
  prefs: Preferences,
): Remark[] {
  const { co2 } = design.equipment;
  const { tempC } = design.water;
  const [coldest, warmest] = plant.tempC;
  const say = planCopy.plants.warnings;
  const remark = (applies: boolean, health: Remark["health"], text: string): Remark[] =>
    applies ? [{ health, text }] : [];
  return [
    ...remark(needsMoreLight(plant, design), "warn", say.light),
    ...remark(plant.co2 === "required" && co2 !== "injected", "warn", say.co2),
    ...remark(plant.richSubstrate && !richBed, "note", say.soil),
    ...remark(
      tempC < coldest || tempC > warmest,
      "note",
      say.temp(fmtRange("temp", plant.tempC, prefs)),
    ),
  ];
}

/** The plants to buy, where each goes, and how much of the tank they fill. */
export function plantingPlan(design: TankDesign, kb: Kb, prefs: Preferences): PlantingPlan {
  const richBed = bedMaterial(design, kb)?.nutrientRich ?? false;
  let covered = 0;
  const rows = plantRows(design, kb).map(({ plant, count }): PlantRow => {
    const zone = zoneOf(plant);
    const width = (plant.widthCm[0] + plant.widthCm[1]) / 2;
    covered += count * coverOf(plant, design.tank);
    return {
      plant,
      count,
      zone,
      // Neighbours may touch once grown, but not on the day they are planted.
      spacingCm:
        zone === "attached" || zone === "surface" ? null : Math.max(2, Math.round(width * 0.6)),
      remarks: remarksFor(plant, design, richBed, prefs),
    };
  });
  rows.sort((a, b) => ZONES.indexOf(a.zone) - ZONES.indexOf(b.zone));
  const cover = Math.min(100, covered);
  return {
    rows,
    total: rows.reduce((sum, r) => sum + r.count, 0),
    cover,
    level: levelOfCover(cover),
  };
}
