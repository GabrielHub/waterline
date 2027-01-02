import { describe, expect, it } from "vite-plus/test";
import type { Kb } from "../../data";
import { nitrateTarget } from "../../domain/limits";
import { flowNeed } from "../../domain/flow";
import { filledWeightKg, grossLitres, waterLitres } from "../../domain/geometry";
import { fixtureKb, material, runningTank } from "../../domain/planning.fixtures";
import { stockRows } from "../../domain/stocking";
import { CAP_ID, DIRT_ID } from "../../domain/substrate";
import type { Preferences, TankDesign } from "../../domain/types";
import { bedAmount, floorLoad } from "../plan/logic/ground";
import { bedMaterial, withKnownBed } from "../stock/logic/bed";
import type { ToolContext } from "./context";
import { phText, tenths } from "./format";
import { GLANCE } from "./glance";
import * as models from "./model";
import type { ToolModel } from "./model";
import { readParams, writeParams } from "./params";
import { TOOL_IDS, TOOLS } from "./registry";
import type { ToolId } from "./registry";
import { substrateFor, weightFor } from "./work";

const METRIC: Preferences = { volume: "L", temp: "C", length: "cm", currency: "USD" };
const US: Preferences = { volume: "gal", temp: "F", length: "in", currency: "USD" };

function contextOf(design: TankDesign, kb: Kb | null, prefs = METRIC): ToolContext {
  return {
    design,
    kb,
    prefs,
    ownTank: true,
    grossL: grossLitres(design.tank),
    waterL: waterLitres(design),
    animals: kb ? stockRows(design, kb) : [],
  };
}

const kb = fixtureKb();
const tank = runningTank();
const small = runningTank({ tank: { ...tank.tank, lengthCm: 31, widthCm: 22, heightCm: 24 } });
const empty = runningTank({ livestock: [], plants: [], plantLevel: "none" });
const contexts: [string, ToolContext][] = [
  ["a stocked tank", contextOf(tank, kb)],
  ["US units", contextOf(tank, kb, US)],
  ["an empty tank", contextOf(empty, kb)],
  ["no knowledge base", contextOf(tank, null)],
];

/** The address a tool writes for its defaults, and what it writes after reading that back. */
const trip =
  <V extends object>({ spec, defaults }: ToolModel<V>) =>
  (ctx: ToolContext, other: ToolContext): [string, string] => {
    const link = writeParams(spec, defaults(ctx));
    // Read against another tank, so a value the link cannot carry shows up.
    const read = readParams(spec, new URLSearchParams(link), defaults(other));
    return [link, writeParams(spec, read)];
  };

describe("the weight tool", () => {
  it("starts from the weights on the plan page", () => {
    for (const design of [tank, small]) {
      const ctx = contextOf(withKnownBed(design, kb), kb);
      const tool = weightFor(ctx, models.weight.defaults(ctx));
      const { weight } = floorLoad(design, kb);
      for (const key of ["waterKg", "filledKg", "totalKg"] as const)
        expect(tool[key], key).toBeCloseTo(weight[key]);
      expect(tool.filledKg).toBeCloseTo(filledWeightKg(design, bedMaterial(design, kb)));
    }
  });
});

describe("the substrate tool", () => {
  it("buys different bag sizes for soil and sand, adding spare to both without changing the tank weight", () => {
    const soil = material(DIRT_ID, { nutrientRich: true, densityKgPerL: 0.5 });
    const sand = material(CAP_ID, { densityKgPerL: 1.5 });
    const design = runningTank({ substrateId: DIRT_ID });
    design.scene.substrate = { asset: "natural-sand", frontCm: 4, backCm: 4, sculpt: [] };
    const materialsById = new Map([
      [soil.id, soil],
      [sand.id, sand],
    ]);
    const library = { ...kb, materialsById };
    const ctx = contextOf(design, library);
    const v = models.substrate.defaults(ctx);
    const { need, layers, price } = substrateFor(ctx, v);
    expect(layers).toMatchObject({ soilBags: 1, sandBags: 2, sandBagKg: 10 });
    expect(need.bags).toBe(3);
    const plan = bedAmount(design, library, METRIC);
    expect(plan.layers.map((layer) => layer.bags.count)).toEqual([
      layers?.soilBags,
      layers?.sandBags,
    ]);
    expect(price).toEqual(plan.price?.map((usd) => expect.closeTo(usd, 6)));
    expect(need.kg).toBeCloseTo(weightFor(ctx, models.weight.defaults(ctx)).bedKg);
    const spare = substrateFor(ctx, { ...v, spare: true, bag: 8.5 });
    expect(spare.layers?.soilBags).toBe(2);
    expect(spare.layers?.baseL).toBeCloseTo(8.1 * 1.1);
    expect(spare.layers?.capL).toBeCloseTo(8.1 * 1.1);
    expect(spare.need.kg).toBeCloseTo(need.kg * 1.1);

    design.scene.substrate.sculpt = [1, 3];
    const hilly = contextOf(design, library, US);
    const estimate = substrateFor(hilly, models.substrate.defaults(hilly));
    const hillPlan = bedAmount(design, library, US);
    expect(estimate.need.kg).toBeCloseTo(hillPlan.kg);
    expect(estimate.layers?.sandBags).toBe(hillPlan.layers[1].bags.count);
    expect(estimate.layers?.soilBags).toBe(layers?.soilBags);
  });
  it("starts from the amount and the bags on the plan page", () => {
    const [soil, sand] = [true, false].map((rich) => {
      const found = kb.materials.find((m) => m.type === "substrate" && m.nutrientRich === rich);
      if (!found) throw new Error("No such substrate");
      return found.id;
    });
    for (const prefs of [METRIC, US])
      for (const substrateId of [soil, sand]) {
        const design = { ...tank, substrateId };
        const values = models.substrate.defaults(contextOf(design, kb, prefs));
        const { need } = substrateFor(contextOf(design, kb, prefs), values);
        const { litres, kg, layers } = bedAmount(design, kb, prefs);
        const { bags } = layers[0];
        expect(need.litres).toBeCloseTo(litres);
        expect(need.kg).toBeCloseTo(kg);
        expect([need.bags, values.bag, values.bagUnit]).toEqual([
          bags.count,
          bags.bagSize,
          bags.bagUnit,
        ]);
      }
  });
});

const trips: Record<ToolId, ReturnType<typeof trip>> = {
  volume: trip(models.volume),
  substrate: trip(models.substrate),
  weight: trip(models.weight),
  glass: trip(models.glass),
  "water-change": trip(models.waterChange),
  "top-up": trip(models.topUp),
  hardness: trip(models.hardness),
  ammonia: trip(models.ammonia),
  salt: trip(models.salt),
  cycling: trip(models.cycling),
  dosing: trip(models.dosing),
  light: trip(models.light),
  co2: trip(models.co2),
  fertiliser: trip(models.fertiliser),
  feeding: trip(models.feeding),
  heater: trip(models.heater),
  filter: trip(models.filter),
  electricity: trip(models.electricity),
  units: trip(models.units),
  temperature: trip(models.temperature),
};

describe.each(contexts)("tools for %s", (_, ctx) => {
  it("fill in defaults that a shared link reproduces", () => {
    for (const id of TOOL_IDS) {
      const [link, again] = trips[id](ctx, contextOf(small, null));
      expect(again, id).toBe(link);
    }
  });

  it("answer in one clean line on the index", () => {
    for (const id of TOOL_IDS) {
      const line = GLANCE[id](ctx).join(" ");
      expect(line, id).not.toMatch(/NaN|Infinity|undefined|null/);
      expect(line.length, id).toBeLessThan(60);
    }
  });
});

describe("the registry", () => {
  it("relates tools to others, never to themselves", () => {
    for (const id of TOOL_IDS) expect(TOOLS[id].related, id).not.toContain(id);
  });
});

describe("defaults from the person's tank", () => {
  it("aim for the nitrate that the plan aims for", () => {
    const target = (design: TankDesign) => models.waterChange.defaults(contextOf(design, kb)).to;
    const shrimp = [{ speciesId: "cherry-shrimp", count: 10 }];
    expect(target(tank)).toBe(nitrateTarget(tank, kb));
    expect(target(runningTank({ livestock: shrimp }))).toBeLessThan(target(tank));
  });

  it("take the room and the price they saved", () => {
    const costs = { owned: [], roomTempC: 14, pricePerKwh: 0.31 };
    const home = contextOf(runningTank({ costs }), kb);
    expect(models.heater.defaults(home).room).toBe(14);
    expect(models.electricity.defaults(home).price).toBe(0.31);
  });

  it("choose a gentle filter for shrimp, and a stronger one for a community", () => {
    const shrimp = runningTank({ livestock: [{ speciesId: "cherry-shrimp", count: 10 }] });
    expect(models.filter.defaults(contextOf(shrimp, kb)).need).toBe("gentle");
    expect(models.filter.defaults(contextOf(tank, kb)).need).toBe("community");
    expect(models.filter.defaults(contextOf(empty, kb)).need).toBe("community");
    for (const design of [shrimp, tank, empty])
      expect(models.filter.defaults(contextOf(design, kb)).need).toBe(flowNeed(design, kb));
  });
});

describe("numbers a person typed", () => {
  it("come back with the decimals that matter", () => {
    expect([7, 6.8, 7.25].map(phText)).toEqual(["7.0", "6.8", "7.25"]);
    expect([25, 25.5, 77.9].map(tenths)).toEqual(["25", "25.5", "77.9"]);
  });
});
