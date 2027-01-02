import type { Kb } from "../../data";
import type { Material, Plant, Species } from "../../data/schema";
import { goodTogether } from "../../domain/additions";
import { UNHEATED_C } from "../../domain/compatibility";
import { defaultDesign } from "../../domain/defaults";
import { layoutScene, plantAsset, zoneOf } from "../../domain/layout";
import type { Stone, Wood } from "../../domain/layout";
import { copesWith } from "../../domain/limits";
import { growsUnderWater } from "../../domain/planting";
import { DEFAULT_ANSWERS } from "../../domain/recommend";
import { tankFit } from "../../domain/stocking";
import { DIRT_ID, WALSTAD_BED } from "../../domain/substrate";
import type {
  EquipmentSpec,
  LightLevel,
  Livestock,
  PlacedItem,
  Planting,
  PlantLevel,
  SceneSpec,
  TankDesign,
  TankSpec,
} from "../../domain/types";
import { modelFor } from "../../ui";
import { sourceOf } from "../../domain/water";
import { MARKS, sizeOf, tapWater, testedOf } from "./form";
import type { Bed, Dims, FilterChoice, Flow, RoomLook, SetupForm } from "./form";

type Range = readonly [number, number];

/* ---------------------------------------------------------------- tank and water */

export function tankSpec({ lengthCm, widthCm, heightCm }: Dims, lid: boolean): TankSpec {
  return {
    shape: lengthCm === widthCm && widthCm === heightCm ? "cube" : "rectangle",
    lengthCm,
    widthCm,
    heightCm,
    waterGapCm: heightCm < 35 ? 2 : 3,
    glass: "standard",
    frame: "rimless",
    lid,
  };
}

export const TEMPERATURE: Record<Exclude<SetupForm["temperature"], null | "any">, Range> = {
  unheated: [18, 22],
  cool: [18, 22.5],
  tropical: [23, 26.5],
  warm: [26, 29],
};
export const TYPICAL_C = 25;

/** Temperatures the answers leave open, or null while nothing has been said. */
export function temperatureRange(form: SetupForm): Range | null {
  if (form.start === "existing") return form.tempC === null ? null : [form.tempC, form.tempC];
  return form.temperature === null || form.temperature === "any"
    ? null
    : TEMPERATURE[form.temperature];
}

/* ---------------------------------------------------------------- substrate */

const BED_RULE: Record<Exclude<Bed, "bare" | "any">, (m: Material) => boolean> = {
  walstad: (m) => m.id === DIRT_ID,
  soil: (m) => m.nutrientRich && m.hardness === "lowers",
  sand: (m) => m.ph === "neutral" && (m.grainMm?.[0] ?? 0) >= 0.3 && (m.grainMm?.[1] ?? 9) <= 1.6,
  gravel: (m) => m.ph === "neutral" && (m.grainMm?.[0] ?? 0) >= 1.5 && (m.grainMm?.[1] ?? 9) <= 6,
  coral: (m) => m.hardness === "raises" && (m.grainMm?.[0] ?? 9) < 1,
};
const BED_ASSET: Record<Bed, string> = {
  walstad: WALSTAD_BED.asset,
  soil: "aqua-soil",
  sand: "natural-sand",
  gravel: "river-gravel",
  coral: "white-aragonite",
  bare: "natural-sand",
  any: "natural-sand",
};

/** The record that stands for a kind of substrate: the plainest one, which is the cheapest. */
export const bedMaterial = (bed: Bed, kb: Kb): Material | undefined =>
  bed === "bare" || bed === "any"
    ? undefined
    : kb.materials
        .filter((m) => m.type === "substrate" && BED_RULE[bed](m))
        .toSorted((a, b) => a.priceUsdPerKg[0] - b.priceUsdPerKg[0])[0];

/** The surface that looks most like a substrate picked by name. */
export function materialAsset(m: Material): string {
  if (m.id === DIRT_ID) return WALSTAD_BED.asset;
  if (m.ph === "lowers") return "aqua-soil";
  if (m.hardness === "raises") return "white-aragonite";
  if ((m.grainMm?.[1] ?? 0) > 2.5) return "river-gravel";
  return /black|dark/i.test(m.name) ? "black-sand" : "natural-sand";
}

interface BedPlan {
  id: string;
  asset: string;
  frontCm: number;
  backCm: number;
}

function bedPlan(form: SetupForm, level: PlantLevel, kb: Kb | null): BedPlan {
  const named = form.substrateId ? kb?.materialsById.get(form.substrateId) : undefined;
  if (named?.id === DIRT_ID || (!named && form.bed === "walstad")) return WALSTAD_BED;
  if (named) {
    const soil = named.ph === "lowers";
    return { id: named.id, asset: materialAsset(named), frontCm: 3, backCm: soil ? 7 : 5 };
  }
  const asked = form.bed ?? "any";
  // The planner decides in the end. Until then the drawing keeps to what the question says about it.
  const dense = form.start !== "existing" && level === "heavy";
  const bed = asked === "any" ? (dense ? "soil" : "sand") : asked;
  if (bed === "bare") return { id: "none", asset: BED_ASSET.bare, frontCm: 0, backCm: 0 };
  const id = kb ? bedMaterial(bed, kb)?.id : undefined;
  return {
    id: id ?? BED_ASSET[bed],
    asset: BED_ASSET[bed],
    frontCm: 3,
    backCm: bed === "soil" ? 7 : 5,
  };
}

/* ---------------------------------------------------------------- plants and hardscape */

const LIGHT_RANK: Record<LightLevel, number> = { low: 0, medium: 1, high: 2 };
const KINDS: Record<PlantLevel, number> = { none: 0, light: 2, moderate: 4, heavy: 6 };
const POTS_PER_M2: Record<PlantLevel, number> = { none: 0, light: 14, moderate: 32, heavy: 56 };
const ZONES = ["back", "attached", "middle", "front"] as const;

/** Common plants that fit the light and the tank, to draw an amount of planting nobody has named yet. */
export function samplePlants(
  level: PlantLevel,
  light: LightLevel,
  tank: TankSpec,
  kb: Kb,
): { plant: Plant; count: number }[] {
  const usable = kb.plants
    .filter(growsUnderWater)
    .filter(
      (p) =>
        LIGHT_RANK[p.light] <= LIGHT_RANK[light] &&
        p.difficulty === "easy" &&
        (p.co2 !== "required" || light === "high") &&
        plantAsset(p).exact &&
        p.heightCm[0] < tank.heightCm - tank.waterGapCm - 6,
    )
    // The most light a plant can use without needing more shows what better light buys.
    .toSorted((a, b) => LIGHT_RANK[b.light] - LIGHT_RANK[a.light] || a.priceUsd[0] - b.priceUsd[0]);
  const chosen: Plant[] = [];
  for (let i = 0; chosen.length < KINDS[level] && i < KINDS[level] * 2; i += 1) {
    const zone = ZONES[i % ZONES.length];
    const next = usable.find(
      (p) => zoneOf(p) === zone && !chosen.some((o) => plantAsset(o).asset === plantAsset(p).asset),
    );
    if (next) chosen.push(next);
  }
  const pots = ((tank.lengthCm * tank.widthCm) / 1e4) * POTS_PER_M2[level];
  return chosen.map((plant) => ({
    plant,
    count: Math.max(1, Math.round(pots / chosen.length)),
  }));
}

const FLOW_TURNOVER: Record<Flow, number> = { any: 5, gentle: 4.5, medium: 6, strong: 9 };
const STRENGTH: Record<EquipmentSpec["filterType"], EquipmentSpec["filterStrength"]> = {
  sponge: "standard",
  hob: "standard",
  internal: "standard",
  canister: "heavy",
  matten: "heavy",
  sump: "very-heavy",
  none: "standard",
};

/** Filter type and current as a patch for the equipment. Only what was asked for is set. */
export const filterPatch = (filter: FilterChoice | null, flow: Flow): Partial<EquipmentSpec> => ({
  ...(filter && filter !== "any" ? { filterType: filter, filterStrength: STRENGTH[filter] } : {}),
  ...(flow === "any" ? {} : { turnover: FLOW_TURNOVER[flow] }),
});

interface SceneInput {
  tank: TankSpec;
  scene: SceneSpec;
  equipment: EquipmentSpec;
  plants: readonly { plant: Plant; count: number }[];
  style: TankDesign["goals"]["style"];
  stone: Stone | "none";
  wood: Wood;
}

function placeItems({
  tank,
  scene,
  equipment,
  plants,
  style,
  stone,
  wood,
}: SceneInput): PlacedItem[] {
  const { frontCm, backCm } = scene.substrate;
  const items = layoutScene({
    tank,
    substrateCm: (frontCm + backCm) / 2,
    style,
    stone: stone === "none" ? "river" : stone,
    wood,
    plants,
    equipment,
    seed: 2,
  });
  // The composition always places stones; a tank without any keeps only its wood.
  return stone === "none"
    ? items.filter((i) => i.kind !== "hardscape" || i.asset.startsWith(wood))
    : items;
}

/** Only the filter, heater and air stone, for swapping the equipment of a finished layout. */
export function equipmentItems(design: TankDesign): PlacedItem[] {
  return layoutScene({
    tank: design.tank,
    substrateCm: (design.scene.substrate.frontCm + design.scene.substrate.backCm) / 2,
    style: "dutch",
    stone: "river",
    wood: "none",
    plants: [],
    equipment: design.equipment,
    seed: 2,
  }).map((item) => ({ ...item, id: `e${item.id}` }));
}

/* ---------------------------------------------------------------- the room */

export const ROOM_LOOKS: Record<
  Exclude<RoomLook, "any">,
  Pick<SceneSpec, "stand"> & { lamp: SceneSpec["lamp"]["style"] }
> = {
  mahogany: {
    stand: { style: "antique", material: "mahogany-antique", accent: "aged-brass" },
    lamp: "pendant-brass",
  },
  walnut: {
    stand: { style: "cabinet", material: "walnut", accent: "aged-brass" },
    lamp: "wood",
  },
  oak: {
    stand: { style: "cabinet", material: "oak", accent: "blackened-steel" },
    lamp: "slim",
  },
  marble: {
    stand: { style: "plinth", material: "carrara-marble", accent: "aged-brass" },
    lamp: "slim",
  },
  noir: {
    stand: { style: "plinth", material: "nero-marquina-marble", accent: "aged-brass" },
    lamp: "pendant-brass",
  },
  pine: {
    stand: { style: "frame", material: "reclaimed-pine", accent: "blackened-steel" },
    lamp: "pendant-black",
  },
};

/** The parts of the scene that follow from the room, for any design. */
export function dressed(scene: SceneSpec, form: SetupForm): SceneSpec {
  const look = form.roomLook === "any" ? null : ROOM_LOOKS[form.roomLook];
  return {
    ...scene,
    roomId: form.roomId ?? scene.roomId,
    time: form.daylight === "indirect" || form.daylight === "direct" ? "day" : scene.time,
    stand: look?.stand ?? scene.stand,
    lamp: look ? { ...scene.lamp, style: look.lamp } : scene.lamp,
  };
}

/* ---------------------------------------------------------------- which animals suit */

/** Whether an animal passes every answer given so far that can rule it out. */
export function suits(s: Species, form: SetupForm, design: TankDesign): boolean {
  if ((form.tank || form.space) && !tankFit(design, s).workable) return false;
  const range = temperatureRange(form);
  if (range && (s.tempC[1] < range[0] || s.tempC[0] > range[1])) return false;
  // The plans count on the coldest night in a tank without a heater.
  if (form.start !== "existing" && form.temperature === "unheated" && s.tempC[0] > UNHEATED_C)
    return false;
  if (form.tap !== null && form.tap !== "unsure" && !copesWith(s, tapWater(form))) return false;
  return !form.avoid.includes(s.id);
}

export const countSuitable = (form: SetupForm, design: TankDesign, kb: Kb): number =>
  kb.species.reduce((n, s) => n + (suits(s, form, design) ? 1 : 0), 0);

const RARELY_SUGGESTED = [
  "not-recommended",
  "invasive-regulated",
  "brackish",
  "venomous",
  "electric",
  "species-only",
];

/** How good an animal is as a picture and as an example: photographed, common, easy. */
export function showcase(s: Species): number {
  const model = modelFor(s);
  return (
    (model?.exact ? 2 : 0) +
    { easy: 1.5, moderate: 0.4, advanced: -1 }[s.difficulty] +
    Math.min(1, (s.covers.length + s.varieties.length) * 0.12) -
    (s.flags.some((f) => RARELY_SUGGESTED.includes(f)) ? 5 : 0)
  );
}

/** The animal with the highest score, the first by id among equals. Scores take time, so each is worked out once. */
export function bestOf(
  species: readonly Species[],
  score: (s: Species) => number,
): Species | undefined {
  let best: { s: Species; n: number } | undefined;
  for (const s of species) {
    const n = score(s);
    if (!best || n > best.n || (n === best.n && s.id.localeCompare(best.s.id) < 0)) best = { s, n };
  }
  return best?.s;
}

const vividness = (s: Species): number => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(s.look.primary.slice(i, i + 2), 16) / 255);
  return Math.max(r, g, b) - Math.min(r, g, b);
};
const ODD: ReadonlySet<Species["group"]> = new Set(["oddball", "puffer", "goby", "loach"]);

/** How well an animal matches one wish for the look, 0 not at all .. about 1.5 very well. */
export const LOOK_SCORE: Record<SetupForm["looks"][number], (s: Species) => number> = {
  colourful: (s) => vividness(s) * 1.5,
  natural: (s) => (s.flags.includes("hybrid") ? 0 : 1 - vividness(s)),
  centrepiece: (s) =>
    s.minGroup <= 2 && s.sizeCm >= 5 && s.temperament !== "aggressive" ? 1.4 : 0,
  shoal: (s) => (s.minGroup >= 6 && s.sizeCm <= 6 ? 1.6 - s.sizeCm * 0.12 : 0),
  tiny: (s) => (s.sizeCm <= 3 ? 1.4 : 0),
  large: (s) => Math.min(1.4, Math.max(0, (s.sizeCm - 8) / 8)),
  unusual: (s) => (ODD.has(s.group) ? 1.3 : 0),
};

/** Whether an animal is at ease at the temperature the answers point to, not merely able to bear a part of it. */
export function atHome(s: Species, form: SetupForm): boolean {
  const [low, high] = temperatureRange(form) ?? TEMPERATURE.tropical;
  const aim = (low + high) / 2;
  return s.tempC[0] <= aim && s.tempC[1] >= aim;
}

/** Fish that need at least this many of their own kind swim as a shoal. */
const SHOAL = 6;

/**
 * Animals that match the answers and go with those already in the design, up to three kinds in all. They
 * show what the answers lead to. They are not a plan: that comes at the end.
 */
export function exampleStock(form: SetupForm, design: TankDesign, kb: Kb): Livestock[] {
  const wanted = form.activity ?? DEFAULT_ANSWERS.activity;
  const looks = form.looks.length ? form.looks : DEFAULT_ANSWERS.looks;
  const kinds = form.looks.includes("shoal") ? 2 : 3;
  const ranked = kb.species
    .filter(
      (s) =>
        s.kind === "fish" &&
        s.temperament !== "aggressive" &&
        atHome(s, form) &&
        suits(s, form, design),
    )
    .map((s) => ({
      s,
      score:
        showcase(s) +
        (form.activity === null ? 0 : 1.6 * (1 - Math.abs(s.activity - wanted) / 2)) +
        (2 * looks.reduce((sum, look) => sum + LOOK_SCORE[look](s), 0)) / looks.length,
    }))
    .toSorted((a, b) => b.score - a.score || a.s.id.localeCompare(b.s.id));
  const groups = (rows: typeof ranked): Livestock[] =>
    rows.map(({ s }) => ({ speciesId: s.id, count: s.minGroup }));
  const peaceful = groups(ranked.filter(({ s }) => s.temperament === "peaceful"));

  // Like the plans, the drawing gets a lid as soon as something in it jumps.
  const covered = { ...design, tank: { ...design.tank, lid: true } };
  const left = kinds - design.livestock.length;
  // The shoal comes first, because it needs the most room.
  const shoals = peaceful
    .filter(({ count }) => count >= SHOAL)
    .map((l) => ({ ...l, count: l.count * 3 }));
  const shoal =
    form.looks.includes("shoal") && !design.livestock.length
      ? goodTogether(covered, kb, shoals, { limit: 1 })
      : [];
  const rest = goodTogether(
    { ...covered, livestock: [...design.livestock, ...shoal] },
    kb,
    peaceful,
    { limit: left - shoal.length },
  );
  if (design.livestock.length + shoal.length + rest.length) return [...shoal, ...rest];
  // One that defends its place, such as a betta, is an example only by itself.
  return goodTogether(covered, kb, groups(ranked), { limit: 1 });
}

/** Room for a favourite's own group, as many as fit up to that number. */
function favouriteStock(form: SetupForm, kb: Kb): Livestock[] {
  return form.favourites.flatMap((id) => {
    const s = kb.speciesById.get(id);
    return s ? [{ speciesId: id, count: s.minGroup }] : [];
  });
}

/** Shrimp and snails for the picture: the most common kind of each that suits the water. */
function invertebrateStock(form: SetupForm, design: TankDesign, kb: Kb): Livestock[] {
  return form.invertebrates.flatMap((wish) => {
    const kind = wish === "shrimp" ? "shrimp" : "snail";
    const best = bestOf(
      kb.species.filter(
        (s) => s.kind === kind && !form.favourites.includes(s.id) && suits(s, form, design),
      ),
      showcase,
    );
    if (!best) return [];
    const room = Math.floor((design.tank.lengthCm * design.tank.widthCm) / 400);
    return [{ speciesId: best.id, count: kind === "shrimp" ? Math.max(best.minGroup, room) : 3 }];
  });
}

/* ---------------------------------------------------------------- the whole tank */

const LAMP_HOURS = 8;
/** Hours taken off the lamp where the sun reaches the glass. */
export const SUN_HOURS = 2;

/**
 * The tank as far as it has been described. Parts nobody has been asked about yet are left out, so the
 * drawing fills up answer by answer. `complete` fills them in with defaults instead.
 */
export function designFrom(form: SetupForm, kb: Kb | null, complete = false): TankDesign {
  const sample = defaultDesign();
  const existing = form.start === "existing";
  const { lengthCm, widthCm, heightCm } = sizeOf(form);
  const tank = tankSpec({ lengthCm, widthCm, heightCm }, existing ? form.lid : false);

  const plantsKnown = complete || form.plants !== null || form.light !== null;
  const { plants: level, light } = existing ? MARKS.planted(form) : MARKS.plants(form);
  const bedKnown = complete || form.bed !== null || form.substrateId !== null;
  const bed = bedKnown
    ? bedPlan(form, level, kb)
    : { id: BED_ASSET.any, asset: BED_ASSET.any, frontCm: 0, backCm: 0 };
  const named = form.planted.flatMap(({ plantId, count }) => {
    const plant = kb?.plantsById.get(plantId);
    return plant ? [{ plant, count }] : [];
  });
  const plants =
    named.length || !kb || !(plantsKnown || existing)
      ? named
      : samplePlants(level, light, tank, kb);

  const equipment: EquipmentSpec = {
    filterId: null,
    filterType: "hob",
    turnover: FLOW_TURNOVER.any,
    filterStrength: "standard",
    heater: existing ? form.heater : form.temperature !== "unheated",
    airStone: form.airStone,
    co2: (existing ? form.co2 : light === "high") ? "injected" : "none",
    lightLevel: light,
    lightHours: LAMP_HOURS - (form.daylight === "direct" ? SUN_HOURS : 0),
    ...filterPatch(form.filter, form.flow),
  };

  const wants = answersGoals(form);
  const scene: SceneSpec = dressed(
    {
      ...sample.scene,
      substrate: { asset: bed.asset, frontCm: bed.frontCm, backCm: bed.backCm, sculpt: [] },
      lamp: { ...sample.scene.lamp, style: "slim" },
      background: { type: "black" },
      tannins: form.wood === "malaysian-driftwood" ? 0.22 : 0,
      items: [],
    },
    form,
  );
  const scaped = complete || plantsKnown || form.style !== null || plants.length > 0;
  const items = scaped
    ? placeItems({
        tank,
        scene,
        equipment,
        plants,
        style: wants.style,
        stone: form.stone ?? (existing ? "none" : "river"),
        wood: form.wood ?? (existing ? "none" : "spider-wood"),
      }).filter((i) => i.kind !== "equipment" || complete || form.filter !== null)
    : [];

  const tapped = tapWater(form);
  const { ph, gh, kh } = form.readings;
  const design: TankDesign = {
    ...sample,
    id: "setup",
    status: existing ? "running" : "planning",
    startedAt: null,
    tank,
    water: {
      ...tapped,
      tempC: middle(temperatureRange(form)) ?? TYPICAL_C,
      ph: ph ?? tapped.ph,
      gh: gh ?? tapped.gh,
      kh: kh ?? tapped.kh,
      // Water changes in a tank, so tap water results do not count as measurements of one that is running.
      ...(existing
        ? { source: sourceOf(testedOf(form.readings)), measured: testedOf(form.readings) }
        : {}),
    },
    substrateId: bed.id,
    equipment,
    plantLevel: level,
    livestock: [],
    plants: existing ? form.planted : asPlanting(plants),
    goals: wants,
    scene: { ...scene, items },
    tests: [],
  };
  if (!kb) return design;
  if (existing) return { ...design, livestock: form.stock };
  const wished = {
    ...design,
    livestock: [...favouriteStock(form, kb), ...invertebrateStock(form, design, kb)],
  };
  const livestock =
    form.looks.length || form.activity !== null
      ? [...wished.livestock, ...exampleStock(form, wished, kb)]
      : wished.livestock;
  const jumps = livestock.some(({ speciesId }) =>
    kb.speciesById.get(speciesId)?.flags.some((f) => f === "jumper" || f === "escape-artist"),
  );
  return { ...wished, livestock, tank: { ...tank, lid: jumps } };
}

const middle = (range: Range | null): number | null =>
  range === null ? null : (range[0] + range[1]) / 2;

const asPlanting = (rows: readonly { plant: Plant; count: number }[]): Planting[] =>
  rows.map(({ plant, count }) => ({ plantId: plant.id, count }));

function answersGoals(form: SetupForm): TankDesign["goals"] {
  const d = DEFAULT_ANSWERS;
  return {
    experience: form.experience ?? d.experience,
    activity: form.activity ?? d.activity,
    minutesPerWeek: form.minutes ?? d.minutesPerWeek,
    budgetUsd: form.budgetUsd ?? d.budgetUsd,
    monthlyUsd: form.monthlyUsd ?? d.monthlyUsd,
    style: form.style ?? d.style,
    interests: [...form.looks],
    room: form.room ?? d.room,
  };
}

/** The fish in the drawing that nobody has asked for by name, and how many there are of each. */
export const examplesIn = (
  form: SetupForm,
  design: TankDesign,
  kb: Kb,
): { species: Species; count: number }[] =>
  form.start === "new"
    ? design.livestock.flatMap(({ speciesId, count }) => {
        const species = kb.speciesById.get(speciesId);
        return species?.kind === "fish" && !form.favourites.includes(species.id)
          ? [{ species, count }]
          : [];
      })
    : [];
