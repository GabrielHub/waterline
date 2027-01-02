import { beforeAll, describe, expect, test } from "vite-plus/test";
import { loadKb } from "../../../data";
import type { Kb } from "../../../data";
import { defaultDesign } from "../../../domain/defaults";
import { plantAsset } from "../../../domain/layout";
import { DEFAULT_ANSWERS, recommend } from "../../../domain/recommend";
import type { TankDesign } from "../../../domain/types";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { offerForGround, offerForPieces, offerForSubstrate, plantFor, plantOf } from "./planOffer";
import type { Piece } from "./planOffer";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const design = defaultDesign();
const pieces = (count: number, asset: string, affectsWater: AssetEntry["affectsWater"]): Piece[] =>
  Array(count).fill({ kind: "hardscape", asset, entry: { id: asset, affectsWater } });
const stones = (count: number) => pieces(count, "texas-holey-rock", "raises");
const gear = (asset: string) =>
  offerForPieces(design, kb, [{ kind: "equipment", asset, entry: undefined }]);

describe("what a decoration means for the plan", () => {
  test("limestone raises hardness and pH, and more of it raises them further", () => {
    const water = (count: number) =>
      offerForPieces(design, kb, stones(count))?.apply?.(design).water;
    const one = water(1);
    const five = water(5);
    expect(one?.kh).toBeGreaterThan(design.water.kh);
    expect(five?.kh).toBeGreaterThan(one?.kh ?? Infinity);
    expect(five?.gh).toBeGreaterThan(design.water.gh);
    expect(five?.ph).toBeGreaterThan(design.water.ph);
  });

  test("wood tints the water and does not raise anything", () => {
    const wood = pieces(2, "malaysian-driftwood-a", "lowers");
    const patch = offerForPieces(design, kb, wood)?.apply?.(design);
    expect(patch?.scene?.tannins).toBeGreaterThan(design.scene.tannins);
    expect(patch?.water?.ph).toBeLessThanOrEqual(design.water.ph);
    expect(patch?.water?.kh).toBe(design.water.kh);
  });

  test("measured water is never overwritten with an estimate", () => {
    const measured = { ...design, water: { ...design.water, source: "measured" as const } };
    const offer = offerForPieces(measured, kb, stones(1));
    expect(offer?.detail).toBeTruthy();
    expect(offer?.apply).toBeNull();
  });

  test("a measured pH stays, while the estimated hardness follows the stone", () => {
    const partly = { ...design, water: { ...design.water, measured: ["ph" as const] } };
    const offer = offerForPieces(partly, kb, stones(5));
    const water = offer?.apply?.(partly).water;
    expect(water?.ph).toBe(design.water.ph);
    expect(water?.gh).toBeGreaterThan(design.water.gh);
    expect(offer?.detail).not.toMatch(/pH/);
  });

  test("inert stone needs no word", () => {
    expect(offerForPieces(design, kb, pieces(3, "slate-stack", "neutral"))).toBeNull();
  });

  test("only equipment that differs from the plan is offered", () => {
    expect(gear("canister-intake-outflow-glass")).toBeNull();
    expect(gear("heater-rod")).toBeNull();
    expect(gear("sponge-filter")?.apply?.(design).equipment?.filterType).toBe("sponge");
    const items = (asset: string) =>
      gear(asset)
        ?.apply?.(design)
        .scene?.items.map((item) => item.asset);
    expect(items("sponge-filter")).toContain("heater-rod");
    expect(items("sponge-filter")?.some((asset) => asset.startsWith("canister"))).toBe(false);
    expect(gear("air-bar")?.apply?.(design).equipment?.airStone).toBe(true);
  });

  test("every plant model leads back to a plant it stands for", () => {
    for (const { asset } of kb.plants.map(plantAsset)) {
      const plant = plantFor(asset, undefined, kb);
      expect(plant && plantAsset(plant).asset, asset).toBe(asset);
    }
  });

  test("a placed plant joins the plan, and more of it are added to what is there", () => {
    // It is shown with the model of another plant, and joins under its own name.
    const plant = kb.plants.find((p) => /marsilea/i.test(p.scientific))!;
    const { asset } = plantAsset(plant);
    expect(plantFor(asset, undefined, kb)?.id).not.toBe(plant.id);
    const placed: Piece[] = Array(3).fill({ kind: "plant", asset, plantId: plant.id });
    const count = (d: TankDesign) => d.plants.find(({ plantId }) => plantId === plant.id)?.count;
    const once = { ...design, ...offerForPieces(design, kb, placed)?.apply?.(design) };
    expect(count(once)).toBe(3);
    const twice = { ...once, ...offerForPieces(once, kb, placed)?.apply?.(once) };
    expect(count(twice)).toBe(6);
  });

  test("a plant without a name of its own stands for one from the plan first", () => {
    const plant = kb.plants.find((p) => /marsilea/i.test(p.scientific))!;
    const { asset } = plantAsset(plant);
    const planned = { ...design, plants: [{ plantId: plant.id, count: 1 }] };
    expect(plantOf({ asset }, planned, undefined, kb)?.id).toBe(plant.id);
    expect(plantOf({ asset }, design, undefined, kb)?.id).not.toBe(plant.id);
  });

  test("a new substrate is offered until the plan lists it", () => {
    expect(offerForSubstrate(design, kb, "aqua-soil", "Planting soil")).toBeNull();
    const offer = offerForSubstrate(design, kb, "white-aragonite", "White aragonite");
    const next = { ...design, ...offer?.apply?.(design) };
    expect(kb.materialsById.get(next.substrateId)?.hardness).toBe("raises");
    expect(offerForSubstrate(next, kb, "white-aragonite", "White aragonite")).toBeNull();
  });
});

test("a suggested plan shows the substrate that is on its shopping list", () => {
  for (const substrate of ["any", "sand", "soil", "gravel"] as const)
    for (const plan of recommend({ ...DEFAULT_ANSWERS, substrate }, kb))
      expect(offerForGround(plan.design, kb), `${substrate}, ${plan.title}`).toBeNull();
});
