import {
  FLOOR_KINDS,
  FLOW_NEEDS,
  GLASS_SAFETY,
  heatLossPerDegree,
  LIFE_STAGES,
  LIGHT_NEEDS,
  SALT_USES,
  UNIT_KINDS,
  unitsOf,
  usualBag,
} from "../../domain/calculators";
import type { FertiliserPlan, LightNeed } from "../../domain/calculators";
import { averageRoomC, COLD_ROOM_C, DEFAULT_PRICE_PER_KWH, gearWatts } from "../../domain/budget";
import { plannedWaterChange } from "../../domain/chemistry";
import { nitrateTarget } from "../../domain/limits";
import { flowNeedOf } from "../../domain/flow";
import {
  bedLitres,
  SHAPE_DIMS,
  substrateLitres,
  surfaceAreaCm2,
  weightInput,
} from "../../domain/geometry";
import type { TankShape } from "../../domain/geometry";
import { newestReadings } from "../../domain/readings";
import type { Measure } from "../../domain/readings";
import type { EquipmentSpec, TankDesign } from "../../domain/types";
import type { ToolContext } from "./context";
import { flag, number, oneOf, recordId } from "./params";
import type { Spec } from "./params";
import { changeToday } from "./work";

/** The inputs of one tool, and how they are filled from the person's tank. */
export interface ToolModel<V extends object> {
  spec: Spec<V>;
  defaults: (ctx: ToolContext) => V;
}
/** In two steps, so the inputs fix the types before the defaults are checked against them. */
const model =
  <V extends object>(spec: Spec<V>) =>
  (defaults: (ctx: ToolContext) => V): ToolModel<V> => ({ spec, defaults });

const SIDE = number(1, 1000);
const DEPTH = number(0, 100);
const LITRES = number(0.1, 100_000);
const PH = number(4, 10);
const TEMP = number(0, 40);
const PPM = number(0, 500);
const DEGREES = number(0, 40);

export const SHAPES = Object.keys(SHAPE_DIMS) as TankShape[];

/** The newest test that measured this, because a tank's water changes faster than its plan. A reading of 0 counts. */
const latest = (ctx: ToolContext, key: Measure): number | null =>
  newestReadings(ctx.design.tests)[key]?.value ?? null;

/** Inputs whose reading has never been taken. They start from an example, which must not pass for a reading. */
export const untested = <K extends string>(ctx: ToolContext, inputs: Record<K, Measure>): K[] =>
  (Object.keys(inputs) as K[]).filter((input) => latest(ctx, inputs[input]) === null);

const averageBed = ({ design }: ToolContext): number =>
  (design.scene.substrate.frontCm + design.scene.substrate.backCm) / 2;

/** Whatever geometry.ts takes off for rock and wood, so both pages report the same water. */
function decorLitres({ design, waterL }: ToolContext): number {
  const { frontCm, backCm } = design.scene.substrate;
  const { tank } = design;
  const filled = (surfaceAreaCm2(tank) * Math.max(0, tank.heightCm - tank.waterGapCm)) / 1000;
  const grains = substrateLitres(tank, frontCm, backCm) * 0.6;
  return Math.max(0, Math.round((filled - grains - waterL) * 10) / 10);
}

export const volume = model({
  shape: oneOf(SHAPES),
  lengthCm: SIDE,
  widthCm: SIDE,
  heightCm: SIDE,
  diameterCm: SIDE,
  sideCm: SIDE,
  radiusCm: SIDE,
  bowCm: SIDE,
  cutLengthCm: SIDE,
  cutWidthCm: SIDE,
  gap: DEPTH,
  bed: DEPTH,
  decor: number(0, 10_000),
})((ctx) => {
  const { tank } = ctx.design;
  return {
    shape: tank.shape,
    lengthCm: tank.lengthCm,
    widthCm: tank.widthCm,
    heightCm: tank.heightCm,
    diameterCm: tank.widthCm,
    sideCm: tank.shape === "cube" ? tank.lengthCm : tank.heightCm,
    radiusCm: tank.widthCm,
    bowCm: 10,
    cutLengthCm: Math.round(tank.lengthCm / 2),
    cutWidthCm: Math.round(tank.widthCm / 2),
    gap: tank.waterGapCm,
    bed: averageBed(ctx),
    decor: decorLitres(ctx),
  };
});

const bagFields = ({ bagSize, bagUnit }: ReturnType<typeof usualBag>) => ({
  bag: bagSize,
  bagUnit,
});

/** The tool has only two depths. Include sculpted hills in the average so it buys the same amount as Plan. */
function bedDepths(design: TankDesign) {
  const { frontCm, backCm, sculpt } = design.scene.substrate;
  if (!sculpt.length) return { front: frontCm, back: backCm };
  const average = (bedLitres(design) * 1000) / surfaceAreaCm2(design.tank);
  const rise = Math.max(-average, Math.min(average, (backCm - frontCm) / 2));
  return { front: average - rise, back: average + rise };
}

export const substrate = model({
  lengthCm: SIDE,
  widthCm: SIDE,
  front: DEPTH,
  back: DEPTH,
  material: recordId,
  bag: number(0.1, 1000),
  bagUnit: oneOf(["l", "kg"]),
  spare: flag,
})(({ design, kb, prefs }) => ({
  lengthCm: design.tank.lengthCm,
  widthCm: design.tank.widthCm,
  ...bedDepths(design),
  material: design.substrateId,
  ...bagFields(usualBag(kb?.materialsById.get(design.substrateId), prefs)),
  // The plan shows the amount without extra, and both have to give the same answer.
  spare: false,
}));

/** Below the usual factor for braced glass there is nothing to gain and a tank to lose. */
export const SAFETY_RANGE = [GLASS_SAFETY.braced, 8] as const;

export const glass = model({
  lengthCm: SIDE,
  heightCm: SIDE,
  edge: oneOf(["braced", "rimless"]),
  safety: number(...SAFETY_RANGE),
})(({ design: { tank } }) => {
  const edge = tank.frame === "rimless" ? "rimless" : "braced";
  return { lengthCm: tank.lengthCm, heightCm: tank.heightCm, edge, safety: GLASS_SAFETY[edge] };
});

export const weight = model({
  lengthCm: SIDE,
  widthCm: SIDE,
  heightCm: SIDE,
  bed: DEPTH,
  material: recordId,
  rock: number(0, 5000),
  stand: number(0, 2000),
  floor: oneOf(FLOOR_KINDS),
})(({ design }) => {
  // Not rounded, so that the tool starts from the weight on the plan page.
  const { lengthCm, widthCm, heightCm, bedCm, rockKg, standKg } = weightInput(design, undefined);
  return {
    lengthCm,
    widthCm,
    heightCm,
    bed: bedCm,
    material: design.substrateId,
    rock: rockKg,
    stand: standKg,
    floor: "timber",
  };
});

export const ROUTINES = { twice: 3.5, weekly: 7, fortnight: 14 } as const;
export type Routine = keyof typeof ROUTINES;

/** The change that the plan asks for again and again. */
export const usualChange = ({ design, kb }: ToolContext): { percent: number; every: Routine } => {
  const planned = kb ? plannedWaterChange(design, kb) : { percent: 25, everyDays: 7 };
  return { percent: planned.percent, every: planned.everyDays < 7 ? "twice" : "weekly" };
};

export const waterChange = model({
  goal: oneOf(["share", "nitrate"]),
  litres: LITRES,
  percent: number(1, 100),
  /** Once, today, when the last test asks for it. */
  every: oneOf(["today", "twice", "weekly", "fortnight"]),
  from: PPM,
  to: PPM,
  tap: PPM,
})((ctx) => {
  const { design, kb, waterL } = ctx;
  const today = changeToday(ctx);
  return {
    goal: "share",
    litres: waterL,
    ...(today && !today.trapped
      ? { percent: today.percent, every: "today" as const }
      : usualChange(ctx)),
    from: latest(ctx, "nitrate") ?? 40,
    to: kb ? nitrateTarget(design, kb) : 20,
    tap: design.water.tapNitrate,
  };
});

export const topUp = model({
  how: oneOf(["estimate", "measured"]),
  lengthCm: SIDE,
  widthCm: SIDE,
  lid: flag,
  temp: TEMP,
  drop: DEPTH,
  days: number(1, 60),
  change: number(0, 100_000),
  gh: DEGREES,
  water: oneOf(["pure", "tap"]),
})((ctx) => {
  const { tank, water } = ctx.design;
  const change = usualChange(ctx);
  return {
    how: "estimate",
    lengthCm: tank.lengthCm,
    widthCm: tank.widthCm,
    lid: tank.lid,
    temp: water.tempC,
    drop: 1.5,
    days: 7,
    change: (((ctx.waterL * change.percent) / 100) * 7) / ROUTINES[change.every],
    gh: water.gh,
    water: "tap",
  };
});

export const hardness = model({
  litres: LITRES,
  tapGh: DEGREES,
  tapKh: DEGREES,
  gh: DEGREES,
  kh: DEGREES,
  source: oneOf(["mix", "gypsum"]),
})(({ design, waterL }) => ({
  // One weekly change: new water is mixed in a bucket, not in the tank.
  litres: Math.max(1, Math.round(waterL / 4)),
  tapGh: 0,
  tapKh: 0,
  gh: design.water.gh,
  kh: design.water.kh,
  source: "mix",
}));

export const ammonia = model({ total: number(0, 20), ph: PH, temp: TEMP })((ctx) => ({
  total: latest(ctx, "ammonia") ?? 0.5,
  ph: latest(ctx, "ph") ?? ctx.design.water.ph,
  temp: latest(ctx, "tempC") ?? ctx.design.water.tempC,
}));

export const salt = model({ litres: LITRES, use: oneOf(SALT_USES), nitrite: number(0, 50) })(
  (ctx) => ({ litres: ctx.waterL, use: "nitrite", nitrite: latest(ctx, "nitrite") ?? 1 }),
);

export const cycling = model({
  litres: LITRES,
  target: number(0.1, 8),
  now: number(0, 20),
  source: oneOf(["chloride", "solution"]),
  percent: number(1, 35),
})((ctx) => ({ litres: ctx.waterL, target: 2, now: 0, source: "chloride", percent: 10 }));

export const PRODUCTS = ["conditioner", "plant-food", "medicine", "other"] as const;
export type Product = (typeof PRODUCTS)[number];

export const dosing = model({
  product: oneOf(PRODUCTS),
  amount: number(0, 10_000),
  unit: oneOf(["ml", "drops", "g"]),
  per: number(0.01, 100_000),
  perUnit: oneOf(["l", "usgal", "ukgal"]),
  litres: LITRES,
  scope: oneOf(["all", "new"]),
  percent: number(1, 100),
})((ctx) => ({
  product: "conditioner",
  amount: 5,
  unit: "ml",
  per: ctx.prefs.volume === "gal" ? 10 : 40,
  perUnit: ctx.prefs.volume === "gal" ? "usgal" : "l",
  litres: ctx.waterL,
  scope: "all",
  percent: 25,
}));

export const co2 = model({ ph: PH, kh: DEGREES, temp: TEMP, injected: flag })((ctx) => ({
  ph: latest(ctx, "ph") ?? ctx.design.water.ph,
  kh: latest(ctx, "kh") ?? ctx.design.water.kh,
  temp: latest(ctx, "tempC") ?? ctx.design.water.tempC,
  injected: ctx.design.equipment.co2 === "injected",
}));

function planFor({ co2: gas, lightLevel }: EquipmentSpec): FertiliserPlan {
  if (gas !== "injected") return "lean";
  return lightLevel === "high" ? "ei" : "medium";
}

/** From here tap water usually brings all the magnesium that plants need. */
const HARD_DGH = 8;

export const fertiliser = model({
  litres: LITRES,
  plan: oneOf(["ei", "medium", "lean"]),
  hard: flag,
  iron: number(0, 20),
})(({ design, waterL }) => ({
  litres: waterL,
  plan: planFor(design.equipment),
  hard: design.water.gh >= HARD_DGH,
  iron: 7,
}));

/** The most demanding plant sets the light, unless the tank has none. */
function lightNeed({ design, kb }: ToolContext): LightNeed {
  if (design.plantLevel === "none" && design.plants.length === 0) return "none";
  const wanted = new Set(design.plants.map((p) => kb?.plantsById.get(p.plantId)?.light));
  return LIGHT_NEEDS.findLast((need) => need !== "none" && wanted.has(need)) ?? "low";
}

export const light = model({
  need: oneOf(LIGHT_NEEDS),
  co2: flag,
  fresh: flag,
  litres: LITRES,
  lumens: number(0, 100_000),
})((ctx) => ({
  need: lightNeed(ctx),
  co2: ctx.design.equipment.co2 === "injected",
  fresh: ctx.design.status !== "running",
  litres: ctx.grossL,
  lumens: 0,
}));

export const heater = model({
  lengthCm: SIDE,
  widthCm: SIDE,
  heightCm: SIDE,
  lid: flag,
  water: TEMP,
  room: TEMP,
})(({ design: { tank, water, costs } }) => ({
  lengthCm: tank.lengthCm,
  widthCm: tank.widthCm,
  heightCm: tank.heightCm,
  lid: tank.lid,
  water: water.tempC,
  room: costs?.roomTempC ?? COLD_ROOM_C,
}));

export const filter = model({ litres: LITRES, need: oneOf(FLOW_NEEDS), rated: number(0, 100_000) })(
  (ctx) => ({
    litres: ctx.grossL,
    need: flowNeedOf(ctx.animals, ctx.design.equipment.co2 === "injected"),
    rated: 0,
  }),
);

export const electricity = model({
  // Not an input on screen: the size of the tank, as heat lost per degree.
  loss: number(0, 1000),
  water: TEMP,
  room: TEMP,
  filterW: number(0, 5000),
  lightW: number(0, 5000),
  hours: number(0, 24),
  otherW: number(0, 5000),
  price: number(0, 5),
})((ctx) => {
  const { tank, water, equipment, costs } = ctx.design;
  return {
    ...gearWatts(ctx.design, ctx.kb),
    loss: equipment.heater ? heatLossPerDegree(tank) : 0,
    water: water.tempC,
    room: averageRoomC(costs?.roomTempC),
    hours: equipment.lightHours,
    price: costs?.pricePerKwh ?? DEFAULT_PRICE_PER_KWH,
  };
});

export const BUILDS = ["slender", "standard", "deep", "stocky"] as const;

export const feeding = model({
  who: oneOf(["tank", "one"]),
  count: number(1, 10_000),
  lengthCm: number(0.5, 200),
  build: oneOf(BUILDS),
  stage: oneOf(LIFE_STAGES),
})(({ animals }) => {
  const fish = animals.filter(({ species }) => species.kind === "fish");
  const main = fish.reduce<(typeof fish)[number] | null>(
    (a, b) => (a && a.count >= b.count ? a : b),
    null,
  );
  return {
    who: animals.length ? "tank" : "one",
    count: main?.count ?? 8,
    lengthCm: main?.species.sizeCm ?? 4,
    build: BUILDS.find((b) => b === main?.species.bodyShape) ?? "standard",
    stage: "adult",
  };
});

const ANY_UNIT = oneOf(UNIT_KINDS.flatMap(unitsOf));

export const units = model({
  kind: oneOf(UNIT_KINDS),
  value: number(0, 1e9),
  from: ANY_UNIT,
  to: ANY_UNIT,
})(({ prefs, grossL }) =>
  prefs.volume === "gal"
    ? { kind: "volume", value: Math.round(grossL / 3.785), from: "usgal", to: "l" }
    : { kind: "volume", value: Math.round(grossL), from: "l", to: "usgal" },
);

export const temperature = model({ c: number(-20, 100) })((ctx) => ({
  c: ctx.design.water.tempC,
}));
