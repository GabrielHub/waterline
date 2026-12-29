import { tank as copy } from "../../../copy/tank";
import type { Kb } from "../../../data/kb";
import type { Plant } from "../../../data/schema";
import { layoutScene } from "../../../domain/layout";
import type { LayoutInput } from "../../../domain/layout";
import { listNames, lowerName, sentence } from "../../../domain/names";
import type { PlacedItem, SceneSpec, TankDesign } from "../../../domain/types";
import { offerForSubstrate } from "./planOffer";
import type { PlanOffer } from "./planOffer";

export type ScapeId = keyof (typeof copy)["decorate"]["scapes"]["list"];

/** An ornament at a fraction of the tank's length and width. */
interface Ornament {
  asset: string;
  x: number;
  z: number;
  scale: number;
  rotY: number;
}

export interface Scape {
  id: ScapeId;
  layout: Pick<LayoutInput, "style" | "stone" | "wood" | "seed">;
  composition?: "reef";
  /** Names as a shop would write them, and pots for a 90 cm tank. */
  plants: readonly (readonly [name: string, pots: number])[];
  plantLevel: TankDesign["plantLevel"];
  ornaments?: readonly Ornament[];
  ground: Pick<SceneSpec["substrate"], "asset" | "frontCm" | "backCm">;
  background: SceneSpec["background"];
  tannins: number;
}

export const SCAPES: readonly Scape[] = [
  {
    id: "nature",
    layout: { style: "nature", stone: "seiryu", wood: "spider-wood", seed: 4 },
    plantLevel: "moderate",
    plants: [
      ["Rotala rotundifolia", 4],
      ["Vallisneria", 4],
      ["Cryptocoryne wendtii green", 4],
      ["Java fern", 3],
      ["Anubias nana petite", 3],
      ["Dwarf hairgrass", 3],
    ],
    ground: { asset: "aqua-soil", frontCm: 3, backCm: 8 },
    background: { type: "black" },
    tannins: 0.08,
  },
  {
    id: "iwagumi",
    layout: { style: "iwagumi", stone: "seiryu", wood: "none", seed: 2 },
    plantLevel: "moderate",
    plants: [
      ["Dwarf hairgrass", 8],
      ["Monte Carlo", 5],
    ],
    ground: { asset: "aqua-soil", frontCm: 3, backCm: 9 },
    background: { type: "frosted" },
    tannins: 0,
  },
  {
    id: "jungle",
    layout: { style: "jungle", stone: "dragon", wood: "malaysian-driftwood", seed: 3 },
    plantLevel: "heavy",
    plants: [
      ["Amazon sword", 3],
      ["Vallisneria", 6],
      ["Water wisteria", 4],
      ["Cryptocoryne wendtii brown", 5],
      ["Java fern", 5],
      ["Anubias barteri", 3],
      ["Java moss", 2],
    ],
    ground: { asset: "aqua-soil", frontCm: 4, backCm: 8 },
    background: { type: "black" },
    tannins: 0.22,
  },
  {
    id: "blackwater",
    layout: { style: "biotope", stone: "river", wood: "malaysian-driftwood", seed: 6 },
    plantLevel: "light",
    plants: [
      ["Amazon sword", 1],
      ["Salvinia", 4],
    ],
    ground: { asset: "natural-sand", frontCm: 3, backCm: 5 },
    background: { type: "black" },
    tannins: 0.62,
  },
  {
    id: "ruins",
    layout: { style: "bare", stone: "sandstone", wood: "none", seed: 1 },
    plantLevel: "moderate",
    plants: [
      ["Java fern", 4],
      ["Anubias barteri", 3],
      ["Cryptocoryne wendtii green", 5],
      ["Vallisneria", 5],
      ["Java moss", 2],
    ],
    ornaments: [
      { asset: "travertine-temple-ruin", x: -0.27, z: -0.1, scale: 1.05, rotY: 0.3 },
      { asset: "broken-marble-column", x: 0.27, z: -0.08, scale: 1, rotY: -0.5 },
      { asset: "amphora-broken", x: 0.03, z: 0.22, scale: 0.8, rotY: 0.9 },
    ],
    ground: { asset: "natural-sand", frontCm: 3, backCm: 6 },
    background: { type: "blue-gradient" },
    tannins: 0.04,
  },
  {
    id: "riftlake",
    layout: { style: "bare", stone: "limestone", wood: "none", seed: 2 },
    composition: "reef",
    plantLevel: "none",
    plants: [],
    ground: { asset: "white-aragonite", frontCm: 3, backCm: 4 },
    background: { type: "blue-gradient" },
    tannins: 0,
  },
  {
    id: "dutch",
    layout: { style: "dutch", stone: "river", wood: "none", seed: 5 },
    plantLevel: "heavy",
    plants: [
      ["Rotala rotundifolia", 6],
      ["Bacopa caroliniana", 5],
      ["Ludwigia super red", 5],
      ["Hygrophila polysperma", 4],
      ["Pogostemon stellatus", 4],
      ["Alternanthera reineckii", 4],
      ["Cryptocoryne parva", 6],
    ],
    ground: { asset: "aqua-soil", frontCm: 4, backCm: 6 },
    background: { type: "black" },
    tannins: 0,
  },
  {
    id: "quiet",
    layout: { style: "bare", stone: "river", wood: "spider-wood", seed: 8 },
    plantLevel: "light",
    plants: [
      ["Anubias nana petite", 2],
      ["Marimo moss ball", 3],
    ],
    ground: { asset: "natural-sand", frontCm: 3, backCm: 4 },
    background: { type: "white" },
    tannins: 0,
  },
];

/** A 90 x 45 cm floor, the size the pot counts are written for. */
const REFERENCE_FLOOR_CM2 = 90 * 45;

export function scapePlants(
  scape: Scape,
  design: TankDesign,
  kb: Kb,
): { plant: Plant; count: number }[] {
  const { lengthCm, widthCm } = design.tank;
  const size = Math.min(3, (lengthCm * widthCm) / REFERENCE_FLOOR_CM2);
  return scape.plants.flatMap(([name, pots]) => {
    const plant = kb.findPlant(name)?.item;
    return plant ? [{ plant, count: Math.max(1, Math.round(pots * size)) }] : [];
  });
}

/** Tells the pieces of a layout from those that were in the tank before. */
const idIn = (scape: Scape, id: string): string => `${scape.id}-${id}`;

/** The scene of a layout, fitted to this tank. The room, the stand and the lamp stay as they are. */
export function applyScape(
  scape: Scape,
  design: TankDesign,
  kb: Kb,
  hasOrnament: (asset: string) => boolean,
): SceneSpec {
  const { tank, equipment, scene } = design;
  const { frontCm, backCm } = scape.ground;
  // Deep beds would fill a low tank, so depth follows its height.
  const depth = Math.min(1, tank.heightCm / 40);
  const ground = {
    asset: scape.ground.asset,
    frontCm: Math.max(1, Math.round(frontCm * depth * 2) / 2),
    backCm: Math.max(1, Math.round(backCm * depth * 2) / 2),
    sculpt: [],
  };
  const items = layoutScene(
    {
      tank,
      substrateCm: (ground.frontCm + ground.backCm) / 2,
      ...scape.layout,
      plants: scapePlants(scape, design, kb),
      equipment,
    },
    scape.composition,
  );
  // Two ruins stand side by side, so in a short tank neither may take more than half of the length.
  const fit = Math.min(1.2, Math.max(0.45, tank.heightCm / 45), tank.lengthCm / 65);
  const ornaments = (scape.ornaments ?? [])
    .filter(({ asset }) => hasOrnament(asset))
    .map((ornament, n): PlacedItem => ({
      id: `o${n + 1}`,
      kind: "decor",
      asset: ornament.asset,
      x: (ornament.x * tank.lengthCm) / 100,
      y: 0,
      z: (ornament.z * tank.widthCm) / 100,
      rotY: ornament.rotY,
      tiltX: 0,
      tiltZ: 0,
      scale: ornament.scale * fit,
      seed: 31 + n,
    }));
  return {
    ...scene,
    background: scape.background,
    substrate: ground,
    tannins: scape.tannins,
    items: [...ornaments, ...items].map((item) => ({ ...item, id: idIn(scape, item.id) })),
  };
}

/** Everything out but the equipment, on a level bed. */
export function emptyScene(scene: SceneSpec): SceneSpec {
  return {
    ...scene,
    substrate: { ...scene.substrate, sculpt: [] },
    items: scene.items.filter((item) => item.kind === "equipment"),
  };
}

/** Brings the plant list and the substrate of the plan in line with a layout that was just placed. */
export function offerForScape(scape: Scape, design: TankDesign, kb: Kb): PlanOffer | null {
  // Undone, or cleared out by hand.
  if (!design.scene.items.some(({ id }) => id.startsWith(idIn(scape, "")))) return null;
  const { offer, ground } = copy.decorate;
  const names: Readonly<Record<string, string>> = ground.names;
  const { asset } = scape.ground;
  const substrate = offerForSubstrate(design, kb, asset, names[asset] ?? asset);
  const plants = scapePlants(scape, design, kb);
  const planned = new Map(design.plants.map((row) => [row.plantId, row.count]));
  if (
    planned.size === plants.length &&
    plants.every(({ plant, count }) => planned.get(plant.id) === count)
  )
    return substrate;
  const words = plants.length ? offer.scape : offer.bareScape;
  return {
    id: `scape:${scape.id}`,
    text: substrate ? words.withSubstrate : words.plants,
    detail: plants.length
      ? sentence(
          listNames(
            plants.map(({ plant }) => lowerName(plant.name)),
            6,
          ),
        )
      : null,
    apply: (now) => ({
      ...substrate?.apply?.(now),
      plants: plants.map(({ plant, count }) => ({ plantId: plant.id, count })),
      plantLevel: scape.plantLevel,
    }),
  };
}
