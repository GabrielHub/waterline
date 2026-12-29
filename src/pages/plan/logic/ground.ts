import { planCopy } from "../../../copy/plan";
import type { Kb } from "../../../data";
import type { Material } from "../../../data/schema";
import { bagsFor, bedEstimate, floorAdvice, usualBag } from "../../../domain/calculators";
import type { FloorAdvice, SubstrateInput } from "../../../domain/calculators";
import { bedLitres, grossLitres, surfaceAreaCm2, tankWeight } from "../../../domain/geometry";
import type { WeightResult } from "../../../domain/geometry";
import { listNames, lowerName, pluralName, sentence } from "../../../domain/names";
import { stockRows } from "../../../domain/stocking";
import { CAP_ID, DIRT_ID, WALSTAD_BED } from "../../../domain/substrate";
import type { Issue, Preferences, TankDesign } from "../../../domain/types";
import { fmtVolume, fmtWeight } from "../../../domain/units";
import { bedMaterial } from "../../stock/logic/bed";

const copy = planCopy.ground;

interface Layer {
  name: string;
  litres: number;
  depth: number;
  kg: number;
  bags: Pick<SubstrateInput, "bagSize" | "bagUnit"> & { count: number };
}

export interface Bed {
  material: Material | undefined;
  litres: number;
  kg: number;
  price: readonly [number, number] | null;
  layers: Layer[];
}

export const bagText = ({ bags: { count, bagSize, bagUnit } }: Layer, prefs: Preferences) =>
  copy.bags(count, bagUnit === "l" ? fmtVolume(bagSize, prefs) : fmtWeight(bagSize, prefs));

/** How much substrate the planned depth takes, and what that is in the shop. */
export function bedAmount(design: TankDesign, kb: Kb, prefs: Preferences): Bed {
  const material = bedMaterial(design, kb);
  const litres = bedLitres(design);
  const cap = kb.materialsById.get(CAP_ID);
  const { baseL, capL, baseKg, capKg, kg, price } = bedEstimate(
    design.tank,
    design.substrateId,
    litres,
    material,
    cap,
  );
  const layer = (m: Material | undefined, name: string, volume: number, mass: number): Layer => {
    const bag = usualBag(m, prefs);
    return {
      name,
      litres: volume,
      kg: mass,
      depth: (volume * 1000) / surfaceAreaCm2(design.tank),
      bags: { ...bag, count: bagsFor(bag.bagUnit === "l" ? volume : mass, bag.bagSize) },
    };
  };
  const layers =
    capL > 0
      ? [layer(material, copy.soil, baseL, baseKg), layer(cap, copy.cap, capL, capKg)]
      : [layer(material, material?.name ?? design.substrateId, baseL, baseKg)];
  return { material, litres, kg, price, layers };
}

/** For the middle of a sentence. Products keep their capitals, and "Natural fine gravel, 2 to 5 mm" loses its size. */
export function bedName(material: Material): string {
  const [short] = material.name.split(",");
  return /\s[A-Z]/.test(short) ? short : lowerName(short);
}

/** Animals that stay healthy only in water softer than this, dGH. A limy bed takes the water past it. */
const SOFT_WATER_GH = 10;

/** The shared checks know rock that hardens the water. Coral sand and limy gravel do the same, only faster. */
export function hardeningBed(design: TankDesign, kb: Kb): Issue | null {
  const material = bedMaterial(design, kb);
  if (material?.hardness !== "raises") return null;
  const species = stockRows(design, kb)
    .map((row) => row.species)
    .filter((s) => s.gh[1] <= SOFT_WATER_GH);
  if (!species.length) return null;
  const animals = listNames(species.map((s) => pluralName(s.name)));
  return {
    id: "substrate-soft-fish",
    severity: "warn",
    topic: "hardness",
    speciesIds: species.map((s) => s.id),
    title: copy.hardens(sentence(bedName(material)), animals),
    detail: copy.hardensDetail,
    fix: copy.hardensFix,
  };
}

/** The look of a substrate in the tank view, which has five kinds. */
export function assetFor(material: Material): string {
  if (material.id === DIRT_ID) return WALSTAD_BED.asset;
  if (material.nutrientRich || material.hardness === "lowers") return "aqua-soil";
  if (material.hardness === "raises") return "white-aragonite";
  if ((material.grainMm?.[1] ?? 0) > 2) return "river-gravel";
  return /black|basalt|dark/i.test(material.name) ? "black-sand" : "natural-sand";
}

export interface Stone {
  key: string;
  /** Null when the piece is not in the knowledge base. */
  material: Material | null;
  count: number;
}

const isStone = (m: Material): boolean => m.type === "rock" || m.type === "wood";

/** Rock and wood placed in the tank, counted by kind. "seiryu-b" is a second shape of the same stone. */
export function stones(design: TankDesign, kb: Kb): Stone[] {
  const found = new Map<string, Stone>();
  for (const { kind, asset } of design.scene.items) {
    if (kind !== "hardscape") continue;
    const key = asset.replace(/-[a-z]$/, "");
    const known = found.get(key);
    if (known) known.count += 1;
    else {
      const material =
        kb.materialsById.get(key) ??
        kb.materials.find((m) => isStone(m) && m.id.startsWith(`${key.split("-")[0]}-`)) ??
        null;
      found.set(key, { key, material, count: 1 });
    }
  }
  return [...found.values()];
}

/**
 * What the filled tank weighs, and what that asks of the floor. Nothing in the plan says what the floor is made of,
 * so the advice is the one for timber.
 */
export function floorLoad(
  design: TankDesign,
  kb: Kb,
): { weight: WeightResult; floor: FloorAdvice } {
  const weight = tankWeight(design, bedMaterial(design, kb), kb.materialsById.get(CAP_ID));
  return { weight, floor: floorAdvice(grossLitres(design.tank), "timber", weight) };
}
