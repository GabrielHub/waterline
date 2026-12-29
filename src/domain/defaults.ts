import type { PlacedItem, TankDesign } from "./types";

export const newId = () => crypto.randomUUID().slice(0, 8);

let n = 0;
const item = (
  kind: PlacedItem["kind"],
  asset: string,
  x: number,
  z: number,
  scale = 1,
  rotY = 0,
  extra: Partial<PlacedItem> = {},
): PlacedItem => {
  n += 1;
  return {
    id: `i${n}`,
    kind,
    asset,
    x,
    y: 0,
    z,
    rotY,
    tiltX: 0,
    tiltZ: 0,
    scale,
    seed: n * 7919,
    ...extra,
  };
};

/** The sample tank shown before setup: a planted 90 x 45 x 45 cm community tank in the study. */
export function defaultDesign(): TankDesign {
  n = 0;
  return {
    version: 1,
    id: newId(),
    name: "Sample tank",
    status: "running",
    startedAt: null,
    updatedAt: new Date().toISOString(),
    tank: {
      shape: "rectangle",
      lengthCm: 90,
      widthCm: 45,
      heightCm: 45,
      waterGapCm: 3,
      glass: "low-iron",
      frame: "rimless",
      lid: false,
    },
    water: {
      tempC: 25,
      ph: 6.8,
      gh: 6,
      kh: 4,
      tapNitrate: 5,
      tapTreatment: "chlorine",
      source: "estimated",
    },
    substrateId: "ada-aqua-soil-amazonia",
    equipment: {
      filterId: null,
      filterType: "canister",
      turnover: 6,
      filterStrength: "heavy",
      heater: true,
      airStone: false,
      co2: "none",
      lightLevel: "medium",
      lightHours: 8,
    },
    plantLevel: "heavy",
    livestock: [
      { speciesId: "cardinal-tetra", count: 18 },
      { speciesId: "harlequin-rasbora", count: 8 },
      { speciesId: "pearl-gourami", count: 3 },
      { speciesId: "sterbas-corydoras", count: 6 },
      { speciesId: "cherry-shrimp", count: 10 },
    ],
    plants: [
      { plantId: "vallisneria-spiralis", count: 6 },
      { plantId: "rotala-rotundifolia", count: 3 },
      { plantId: "cryptocoryne-wendtii-green", count: 6 },
      { plantId: "anubias-barteri", count: 4 },
      { plantId: "java-fern", count: 4 },
    ],
    goals: {
      experience: "some",
      activity: 3,
      minutesPerWeek: 45,
      budgetUsd: 700,
      monthlyUsd: 25,
      style: "nature",
      interests: [],
      room: "living",
    },
    scene: {
      roomId: "study",
      time: "evening",
      stand: { style: "antique", material: "mahogany-antique", accent: "aged-brass" },
      background: { type: "blue-gradient" },
      substrate: { asset: "aqua-soil", frontCm: 3, backCm: 8, sculpt: [] },
      lamp: { style: "slim", intensity: 0.9, kelvin: 6500 },
      tannins: 0.12,
      items: [
        item("hardscape", "spider-wood-a", -0.13, -0.03, 1.15, 0.4),
        item("hardscape", "seiryu-a", -0.2, 0.02, 1, 0.3),
        item("hardscape", "seiryu-b", -0.06, 0.07, 0.8, 2.1),
        item("hardscape", "seiryu-c", 0.2, -0.02, 0.9, 1.1),
        item("hardscape", "river-stones", 0.05, 0.13, 0.8, 0),
        item("plant", "vallisneria", 0.36, -0.15, 1, 0),
        item("plant", "vallisneria", 0.27, -0.17, 0.95, 1),
        item("plant", "vallisneria", 0.4, -0.08, 0.9, 2),
        item("plant", "rotala-rotundifolia", -0.34, -0.15, 1.05, 0),
        item("plant", "rotala-rotundifolia", -0.24, -0.17, 0.95, 1.3),
        item("plant", "rotala-rotundifolia", -0.39, -0.06, 0.85, 2.2),
        item("plant", "ludwigia-super-red", -0.1, -0.17, 0.9, 0.6),
        item("plant", "crypt-wendtii-green", 0.1, -0.08, 1, 0.5),
        item("plant", "crypt-wendtii-brown", 0.17, 0.06, 0.85, 1.7),
        item("plant", "crypt-wendtii-green", -0.33, 0.06, 0.85, 2.9),
        item("plant", "anubias-nana-petite", -0.13, 0.05, 1, 0.2, {
          y: 0.045,
          plantId: "anubias-barteri",
        }),
        item("plant", "java-fern", -0.02, -0.04, 0.85, 1.9, { y: 0.05 }),
        item("plant", "bucephalandra", 0.22, 0.03, 0.9, 0.8, { y: 0.03 }),
        item("plant", "dwarf-hairgrass", 0.3, 0.14, 1, 0),
        item("plant", "dwarf-hairgrass", 0.37, 0.1, 1, 1),
        item("plant", "dwarf-hairgrass", -0.37, 0.15, 1, 2),
        item("equipment", "canister-intake-outflow-glass", 0.41, -0.2, 1, 0),
        item("equipment", "heater-rod", 0.31, -0.205, 1, 0),
      ],
    },
    tests: [],
    tasksDone: {},
    stockingMethod: "bioload",
  };
}
