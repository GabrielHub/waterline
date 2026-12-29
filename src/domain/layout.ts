/**
 * Arranges hardscape and plants in a new tank. Positions follow src/domain/defaults.ts: metres, origin at
 * the centre of the floor, +Z towards the viewer, y above the substrate.
 *
 * Hardscape comes from a composition per style, drawn in fractions of the tank so it fits any size.
 * Plants then fill their zone (back, middle, front, on the wood and stone) in groups of one kind,
 * around the hardscape, because groups read as planting and singles read as clutter.
 */
import type { Plant } from "../data/schema";
import type { EquipmentSpec, Goals, PlacedItem, TankSpec } from "./types";

interface PlantAsset {
  asset: string;
  /** Matched against the scientific and the common name. First match wins. */
  match: RegExp;
  /** Size of the model at scale 1, metres. */
  height: number;
  spread: number;
}

/** Every plant model, with the plants it can stand for. Narrow matches come before the genus they belong to. */
const PLANT_ASSETS: readonly PlantAsset[] = [
  { asset: "anubias-nana-petite", match: /petite|pangolino/i, height: 0.04, spread: 0.1 },
  { asset: "anubias-barteri", match: /anubias/i, height: 0.17, spread: 0.29 },
  {
    asset: "java-fern-narrow",
    match: /java fern.*(narrow|needle|trident)|(narrow|needle|trident).*java fern/i,
    height: 0.14,
    spread: 0.26,
  },
  { asset: "java-fern", match: /microsorum|leptochilus|java fern/i, height: 0.17, spread: 0.28 },
  { asset: "bolbitis", match: /bolbitis/i, height: 0.18, spread: 0.31 },
  { asset: "bucephalandra", match: /bucephalandra/i, height: 0.05, spread: 0.14 },
  {
    asset: "crypt-parva",
    match: /cryptocoryne parva|crypt(ocoryne)? .*lucens/i,
    height: 0.04,
    spread: 0.15,
  },
  {
    asset: "crypt-wendtii-brown",
    match: /crypt.*(brown|bronze|tropica|red|beckettii|undulat|petchii)/i,
    height: 0.11,
    spread: 0.25,
  },
  { asset: "crypt-wendtii-green", match: /cryptocoryne/i, height: 0.12, spread: 0.24 },
  { asset: "amazon-sword", match: /echinodorus|amazon sword/i, height: 0.23, spread: 0.52 },
  { asset: "dwarf-sagittaria", match: /sagittaria/i, height: 0.1, spread: 0.25 },
  { asset: "vallisneria", match: /vallisneria|cyperus|crinum/i, height: 0.42, spread: 0.49 },
  { asset: "aponogeton-crispus", match: /aponogeton/i, height: 0.25, spread: 0.49 },
  { asset: "red-tiger-lotus", match: /nymphaea|nuphar|lotus/i, height: 0.13, spread: 0.29 },
  { asset: "banana-plant", match: /nymphoides/i, height: 0.13, spread: 0.18 },
  { asset: "water-sprite", match: /ceratopteris/i, height: 0.21, spread: 0.43 },
  { asset: "water-wisteria", match: /difformis|wisteria/i, height: 0.28, spread: 0.24 },
  { asset: "rotala-rotundifolia", match: /rotala/i, height: 0.21, spread: 0.14 },
  { asset: "ludwigia-super-red", match: /ludwigia/i, height: 0.24, spread: 0.16 },
  { asset: "alternanthera-reineckii", match: /alternanthera/i, height: 0.18, spread: 0.18 },
  { asset: "pogostemon-stellatus", match: /pogostemon/i, height: 0.22, spread: 0.2 },
  { asset: "bacopa-caroliniana", match: /bacopa|lysimachia/i, height: 0.23, spread: 0.15 },
  { asset: "cabomba", match: /cabomba|limnophila|myriophyllum/i, height: 0.31, spread: 0.18 },
  { asset: "hornwort", match: /ceratophyllum|egeria|elodea|najas/i, height: 0.29, spread: 0.19 },
  {
    asset: "hygrophila-polysperma",
    match: /hygrophila|ammannia|staurogyne/i,
    height: 0.3,
    spread: 0.22,
  },
  { asset: "dwarf-hairgrass", match: /eleocharis|lilaeopsis/i, height: 0.06, spread: 0.12 },
  {
    asset: "monte-carlo",
    match: /micranthemum|hemianthus|glossostigma|marsilea|elatine/i,
    height: 0.03,
    spread: 0.1,
  },
  { asset: "christmas-moss", match: /vesicularia|fissidens|riccia/i, height: 0.04, spread: 0.12 },
  {
    asset: "java-moss",
    match: /taxiphyllum|moss(?! ball)|s[uü]sswassertang/i,
    height: 0.04,
    spread: 0.12,
  },
  { asset: "moss-ball", match: /aegagropila|marimo|moss ball/i, height: 0.05, spread: 0.06 },
  { asset: "frogbit", match: /limnobium|hydrocharis/i, height: 0.05, spread: 0.1 },
  { asset: "red-root-floater", match: /phyllanthus/i, height: 0.04, spread: 0.08 },
  { asset: "salvinia", match: /salvinia/i, height: 0.03, spread: 0.08 },
  { asset: "water-lettuce", match: /pistia/i, height: 0.07, spread: 0.12 },
  { asset: "duckweed", match: /lemna|spirodela|azolla|wolffia/i, height: 0.01, spread: 0.06 },
];

/** Stand-ins by growth form, for plants that have no model of their own. */
const FORM_ASSET: Record<Plant["form"], string> = {
  rosette: "crypt-wendtii-green",
  stem: "hygrophila-polysperma",
  carpet: "dwarf-hairgrass",
  epiphyte: "anubias-barteri",
  moss: "java-moss",
  floating: "salvinia",
  bulb: "aponogeton-crispus",
  fern: "java-fern",
  "algae-ball": "moss-ball",
};

const assetByName = new Map(PLANT_ASSETS.map((a) => [a.asset, a]));

interface PlantModel extends PlantAsset {
  /** Whether the model is of this plant or a close relative, rather than one of the same form. */
  exact: boolean;
}

const models = new WeakMap<Plant, PlantModel>();

/** The model that stands for a plant. */
export function plantAsset(plant: Plant): PlantModel {
  let model = models.get(plant);
  if (!model) {
    const text = `${plant.scientific} ${plant.name}`;
    const own = PLANT_ASSETS.find((a) => a.match.test(text));
    model = own
      ? { ...own, exact: true }
      : { ...(assetByName.get(FORM_ASSET[plant.form]) ?? PLANT_ASSETS[0]), exact: false };
    models.set(plant, model);
  }
  return model;
}

export type Stone = "seiryu" | "dragon" | "lava" | "slate" | "river" | "sandstone" | "limestone";
export type Wood = "spider-wood" | "malaysian-driftwood" | "none";

/** Width, height and depth of the models at scale 1, metres. */
const PIECE_SIZE = {
  "spider-wood-a": [0.39, 0.29, 0.25],
  "malaysian-driftwood-a": [0.32, 0.22, 0.17],
  "seiryu-a": [0.21, 0.21, 0.11],
  "seiryu-b": [0.31, 0.14, 0.11],
  "seiryu-c": [0.12, 0.09, 0.09],
  "dragon-a": [0.16, 0.24, 0.1],
  "dragon-b": [0.24, 0.13, 0.12],
  "lava-a": [0.16, 0.16, 0.13],
  "lava-b": [0.13, 0.09, 0.1],
  "slate-shard": [0.19, 0.32, 0.11],
  "slate-stack": [0.2, 0.12, 0.14],
  "river-boulder": [0.23, 0.15, 0.17],
  "river-stones": [0.22, 0.05, 0.18],
  "sandstone-ledge": [0.32, 0.15, 0.18],
  "texas-holey-rock": [0.22, 0.2, 0.15],
} as const;
type PieceAsset = keyof typeof PIECE_SIZE;

/** Large, medium and small piece of each kind of stone. */
const STONES: Record<Stone, readonly [PieceAsset, PieceAsset, PieceAsset]> = {
  seiryu: ["seiryu-a", "seiryu-b", "seiryu-c"],
  dragon: ["dragon-a", "dragon-b", "dragon-b"],
  lava: ["lava-a", "lava-a", "lava-b"],
  slate: ["slate-shard", "slate-stack", "slate-stack"],
  river: ["river-boulder", "river-boulder", "river-stones"],
  sandstone: ["sandstone-ledge", "sandstone-ledge", "river-stones"],
  limestone: ["texas-holey-rock", "texas-holey-rock", "texas-holey-rock"],
};

export interface LayoutInput {
  tank: TankSpec;
  /** Mean depth of the bed, cm. */
  substrateCm: number;
  style: Goals["style"];
  stone: Stone;
  wood: Wood;
  plants: readonly { plant: Plant; count: number }[];
  equipment: Pick<EquipmentSpec, "filterType" | "heater" | "airStone">;
  /** Changes the arrangement, and mirrors it when odd. */
  seed: number;
}

/** x and z as fractions of the tank, z from -0.5 at the back to 0.5 at the front. */
interface Piece {
  what: "wood" | "large" | "medium" | "small";
  x: number;
  z: number;
  scale: number;
  tilt?: number;
}

const COMPOSITIONS: Record<Goals["style"] | "reef", readonly Piece[]> = {
  // One focal point a third of the way along, a lower answer on the far side, open water between.
  nature: [
    { what: "wood", x: -0.15, z: -0.08, scale: 1.15 },
    { what: "large", x: -0.23, z: 0.04, scale: 1 },
    { what: "medium", x: -0.07, z: 0.14, scale: 0.8 },
    { what: "small", x: 0.23, z: -0.05, scale: 0.85 },
    { what: "small", x: 0.15, z: 0.12, scale: 0.55 },
  ],
  // Main stone off centre, the rest smaller and leaning the same way, always an odd number.
  iwagumi: [
    { what: "large", x: -0.14, z: -0.04, scale: 1.3, tilt: 0.14 },
    { what: "medium", x: 0.06, z: 0.04, scale: 0.95, tilt: 0.1 },
    { what: "small", x: -0.31, z: 0.07, scale: 0.9, tilt: 0.12 },
    { what: "small", x: 0.25, z: -0.06, scale: 0.75, tilt: 0.08 },
    { what: "small", x: -0.02, z: 0.2, scale: 0.5, tilt: 0.05 },
  ],
  dutch: [],
  jungle: [
    { what: "wood", x: -0.2, z: -0.1, scale: 1.25 },
    { what: "wood", x: 0.24, z: -0.14, scale: 0.95 },
    { what: "small", x: -0.06, z: 0.1, scale: 0.7 },
  ],
  biotope: [
    { what: "wood", x: -0.17, z: -0.12, scale: 1.2 },
    { what: "wood", x: 0.13, z: -0.05, scale: 0.85 },
    { what: "small", x: 0.27, z: 0.1, scale: 0.7 },
    { what: "small", x: -0.3, z: 0.15, scale: 0.5 },
  ],
  classical: [
    { what: "large", x: -0.2, z: -0.1, scale: 1.05 },
    { what: "large", x: 0.21, z: -0.1, scale: 0.95 },
    { what: "medium", x: 0, z: -0.02, scale: 0.8 },
  ],
  bare: [
    { what: "wood", x: -0.08, z: -0.04, scale: 1 },
    { what: "small", x: 0.14, z: 0.06, scale: 0.8 },
  ],
  // A wall of rock with gaps to swim through, for cichlids of the African lakes.
  reef: [
    { what: "large", x: -0.33, z: -0.16, scale: 1.1 },
    { what: "large", x: -0.13, z: -0.2, scale: 1.25 },
    { what: "medium", x: 0.08, z: -0.17, scale: 1 },
    { what: "large", x: 0.29, z: -0.16, scale: 1.2 },
    { what: "small", x: -0.23, z: 0.04, scale: 0.85 },
    { what: "small", x: 0.18, z: 0.05, scale: 0.9 },
    { what: "medium", x: 0.39, z: 0.02, scale: 0.7 },
  ],
};

/** Radius that a piece keeps free of plants at scale 1, metres. */
const FOOTPRINT: Record<Piece["what"], number> = {
  wood: 0.07,
  large: 0.09,
  medium: 0.1,
  small: 0.06,
};

/** Free space between a piece and the glass, metres. */
const GLASS_GAP = 0.01;
/** Stone looks heavy, so it leaves open water above it and beside it. Shares of the height for wood and of the length. */
const STONE_HEIGHT = 0.8;
const STONE_LENGTH = 0.5;

/** Small, fast, repeatable random numbers (mulberry32). */
function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Clumps that one shop pot is split into when it is planted. */
const CLUMPS: Partial<Record<Plant["form"], number>> = { carpet: 4, stem: 2, moss: 2 };
/** Enough to look full. More would cost frame rate without adding to the picture. */
const MAX_PLANTS = 70;

const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));
const round = (v: number): number => Math.round(v * 1000) / 1000;

type Zone = "back" | "middle" | "front" | "attached" | "surface";

/** Back and front edge of each planting zone, as fractions of the tank's width. */
const ZONE_DEPTH: Record<"back" | "middle" | "front", readonly [number, number]> = {
  back: [-0.4, -0.2],
  middle: [-0.16, 0.12],
  front: [0.12, 0.42],
};

export function zoneOf(plant: Plant): Zone {
  const { form, placement, heightCm } = plant;
  if (form === "floating") return "surface";
  if (
    form === "epiphyte" ||
    form === "moss" ||
    (form === "fern" && placement.includes("hardscape"))
  )
    return "attached";
  if (form === "carpet" || form === "algae-ball") return "front";
  if (placement.includes("foreground") && heightCm[1] <= 15) return "front";
  return placement.includes("background") && heightCm[1] >= 25 ? "back" : "middle";
}

/** Where along the tank each group of a zone is centred. The first group takes the focal side. */
const GROUP_CENTRES: Record<"back" | "middle" | "front", readonly number[]> = {
  back: [0.36, -0.36, -0.04, 0.16, -0.2],
  middle: [0.14, -0.34, 0.34, -0.02],
  front: [0.26, -0.28, 0],
};

/** The model of each kind of filter. A sump stands under the tank, so only its pipes show. */
export const FILTER_ASSET: Record<EquipmentSpec["filterType"], string | null> = {
  canister: "canister-intake-outflow-glass",
  sponge: "sponge-filter",
  hob: "hob-filter",
  internal: "internal-filter",
  matten: "matten-filter-panel",
  sump: "canister-intake-outflow-glass",
  none: null,
};

export function layoutScene(input: LayoutInput, composition?: "reef"): PlacedItem[] {
  const { tank, style, wood: timber, seed } = input;
  const length = tank.lengthCm / 100;
  const width = tank.widthCm / 100;
  const water = (tank.heightCm - tank.waterGapCm - input.substrateCm) / 100;
  const random = randomFrom(seed * 7919 + 17);
  const mirror = seed % 2 ? -1 : 1;
  const items: PlacedItem[] = [];
  const add = (
    kind: PlacedItem["kind"],
    asset: string,
    x: number,
    z: number,
    scale: number,
    rotY: number,
    extra: Partial<Pick<PlacedItem, "y" | "tiltX" | "tiltZ" | "plantId">> = {},
  ): void => {
    const n = items.length + 1;
    items.push({
      id: `i${n}`,
      kind,
      asset,
      ...(extra.plantId && { plantId: extra.plantId }),
      x: round(x),
      y: round(extra.y ?? 0),
      z: round(z),
      rotY: round(rotY),
      tiltX: extra.tiltX ?? 0,
      tiltZ: round(extra.tiltZ ?? 0),
      scale: round(scale),
      seed: n * 7919 + seed,
    });
  };

  // The models suit a 45 cm tall, 90 cm long tank at scale 1. Height decides most of the look.
  const fit = clamp((water / 0.36) ** 0.8 * (length / 0.9) ** 0.35, 0.42, 1.55);
  // Wood may end just below the surface.
  const highest = Math.max(0.03, water - 0.02);
  /** Keeps a piece of this extent clear of the glass. */
  const inGlass = (v: number, size: number, extent: number): number => {
    const edge = (size - extent) / 2 - GLASS_GAP;
    return clamp(v, -edge, edge);
  };
  const rocks: { x: number; z: number; r: number; wood: boolean; scale: number }[] = [];
  const pieces = [...COMPOSITIONS[composition ?? style]];
  // A long tank needs a second, smaller scene so the far end does not look unfinished.
  if (length >= 1.15 && !composition && pieces.length)
    pieces.push(
      { what: "medium", x: 0.34, z: -0.1, scale: 0.9 },
      { what: "small", x: 0.4, z: 0.06, scale: 0.75 },
    );
  for (const piece of pieces) {
    const wood = piece.what === "wood" && timber !== "none";
    const [large, medium, small] = STONES[input.stone];
    const asset: PieceAsset = wood
      ? `${timber}-a`
      : piece.what === "small"
        ? small
        : piece.what === "medium"
          ? medium
          : large;
    const [wide, tall, deep] = PIECE_SIZE[asset];
    const across = Math.hypot(wide, deep);
    const scale = Math.min(
      piece.scale * fit * (0.95 + random() * 0.1),
      (wood ? highest : highest * STONE_HEIGHT) / tall,
      (wood ? length - 2 * GLASS_GAP : length * STONE_LENGTH) / across,
      (width - 2 * GLASS_GAP) / deep,
    );
    // In a narrow tank a long piece can turn only until its ends touch the glass.
    const widest =
      Math.asin(Math.min(1, (width - 2 * GLASS_GAP) / (across * scale))) - Math.atan2(deep, wide);
    const turn = clamp((random() - 0.5) * 1.2, -widest, widest);
    const [cos, sin] = [Math.cos(turn), Math.abs(Math.sin(turn))];
    const x = inGlass(piece.x * mirror * length, length, (cos * wide + sin * deep) * scale);
    const z = inGlass(piece.z * width, width, (sin * wide + cos * deep) * scale);
    add("hardscape", asset, x, z, scale, turn + (mirror < 0 ? Math.PI : 0), {
      tiltZ: (piece.tilt ?? 0) * mirror,
    });
    rocks.push({ x, z, r: FOOTPRINT[piece.what] * scale, wood, scale });
  }

  const taken: { x: number; z: number; r: number }[] = rocks.map(({ x, z, r }) => ({
    x,
    z,
    r: r * 0.8,
  }));
  const groups = { back: 0, middle: 0, front: 0 };
  let perch = 0;
  /** Keeps a plant far enough from the glass that its leaves stay in the tank. */
  const inside = (v: number, reach: number, size: number): number => {
    const edge = size / 2 - clamp(reach * 0.4, 0.02, size * 0.3);
    return clamp(v, -edge, edge);
  };

  /** Scales a model to the plant's usual height, and never past the water above the bed or the length of the tank. */
  const sized = (plant: Plant, { height, spread }: PlantAsset): number => {
    const usual = (plant.heightCm[0] + plant.heightCm[1]) / 200;
    const most = Math.max(0.03, water - 0.03);
    return (
      clamp(Math.min(Math.min(usual, most) / height, (length * 0.8) / spread), 0.35, 1.15) *
      (0.9 + random() * 0.15)
    );
  };

  const clumps = input.plants.map(({ plant, count }) => ({
    plant,
    count: count * (CLUMPS[plant.form] ?? 1),
  }));
  const thin = Math.min(1, MAX_PLANTS / clumps.reduce((sum, p) => sum + p.count, 1));
  for (const { plant, count: wanted } of clumps) {
    const count = Math.max(1, Math.round(wanted * thin));
    const model = plantAsset(plant);
    const zone = zoneOf(plant);

    if (zone === "surface") {
      // Kept to one end, so light still reaches the plants below.
      for (let i = 0; i < count; i += 1) {
        const x = mirror * length * (0.12 + random() * 0.33);
        add(
          "plant",
          model.asset,
          x,
          (random() - 0.5) * width * 0.75,
          0.9 + random() * 0.2,
          random() * 6.28,
          { plantId: plant.id },
        );
      }
      continue;
    }

    if (zone === "attached" && rocks.length) {
      for (let i = 0; i < count; i += 1) {
        const host = rocks[perch % rocks.length];
        const lap = Math.floor(perch / rocks.length);
        perch += 1;
        // Fan out over the side the viewer sees.
        const angle =
          Math.PI * (0.5 + (lap % 2 ? -1 : 1) * (0.12 + 0.17 * lap) + (random() - 0.5) * 0.2);
        const scale = Math.min(sized(plant, model), 0.65 + host.scale * 0.35);
        const reach = model.spread * scale;
        const x = inside(host.x + Math.cos(angle) * host.r * 0.8, reach, length);
        const z = inside(host.z + Math.sin(angle) * host.r * 0.8, reach, width);
        add("plant", model.asset, x, z, scale, random() * 6.28, {
          y: (host.wood ? 0.05 : 0.03) * host.scale,
          plantId: plant.id,
        });
      }
      continue;
    }

    const bed = zone === "attached" ? "middle" : zone;
    const centres = GROUP_CENTRES[bed];
    const centre = centres[groups[bed] % centres.length] * mirror * length;
    groups[bed] += 1;
    // In an iwagumi the carpet runs back between the stones.
    const [back, front] = bed === "front" && style === "iwagumi" ? [-0.3, 0.42] : ZONE_DEPTH[bed];
    const scale = sized(plant, model);
    // Neighbours of one kind overlap by about a third, which closes the group.
    const reach = model.spread * scale;
    const gap = Math.max(0.03, reach * 0.6);
    const spots: { x: number; z: number; off: number }[] = [];
    const [near, far] = [inside(back * width, reach, width), inside(front * width, reach, width)];
    const edge = inside(length, reach, length);
    const middle = (near + far) / 2;
    for (let row = 0; near + row * gap * 0.85 <= Math.max(near, far); row += 1)
      for (let x = (row % 2) * gap * 0.5 - edge; x <= edge; x += gap) {
        const spot = {
          x: inside(x + (random() - 0.5) * gap * 0.35, reach, length),
          z: inside(near + row * gap * 0.85 + (random() - 0.5) * gap * 0.3, reach, width),
        };
        // Depth counts more, so groups run along the tank instead of towards the glass.
        spots.push({ ...spot, off: Math.hypot(spot.x - centre, (spot.z - middle) * 1.6) });
      }
    const clearance = ({ x, z }: { x: number; z: number }): number =>
      Math.min(...taken.map((t) => Math.hypot(t.x - x, t.z - z) - t.r), length);
    const plantAt = ({ x, z }: { x: number; z: number }): void => {
      add("plant", model.asset, x, z, scale * (0.92 + random() * 0.16), random() * 6.28, {
        plantId: plant.id,
      });
      taken.push({ x, z, r: gap * 0.36 });
    };
    let left = count;
    for (const spot of spots.sort((a, b) => a.off - b.off)) {
      if (!left) break;
      if (clearance(spot) < gap * 0.36) continue;
      plantAt(spot);
      left -= 1;
    }
    // A crowded zone still gets one of each plant on the list, in the widest gap there is.
    if (left === count && spots.length)
      plantAt(spots.reduce((a, b) => (clearance(b) > clearance(a) ? b : a)));
  }

  const { filterType, heater, airStone } = input.equipment;
  const filter = FILTER_ASSET[filterType];
  const backWall = 0.025 - width / 2;
  const gear = clamp(water / 0.36, 0.55, 1.2);
  // The mat closes off one end of the tank. Everything else hangs or stands at the back glass.
  if (filterType === "matten")
    add(
      "equipment",
      "matten-filter-panel",
      mirror * (length / 2 - 0.09),
      0,
      (width - 0.01) / 0.43,
      (-mirror * Math.PI) / 2,
    );
  else if (filter) add("equipment", filter, mirror * (length / 2 - 0.04), backWall, gear, 0);
  if (heater)
    add("equipment", "heater-rod", -mirror * (length / 2 - 0.03), backWall, Math.min(1, gear), 0);
  if (airStone && filterType !== "sponge")
    add("equipment", "air-stone", -mirror * (length / 2 - 0.09), backWall + 0.02, 1, 0);
  return items;
}
