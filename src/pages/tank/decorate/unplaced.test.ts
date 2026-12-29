import { beforeAll, expect, test } from "vite-plus/test";
import { loadKb } from "../../../data";
import type { Kb } from "../../../data";
import { defaultDesign } from "../../../domain/defaults";
import { layoutScene, plantAsset } from "../../../domain/layout";
import type { EquipmentSpec, PlacedItem } from "../../../domain/types";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { unplaced } from "./unplaced";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

/** An index that knows every model that is asked for. */
const index = new (class extends Map<string, AssetEntry> {
  override get = (id: string): AssetEntry => ({ id, height: 0.1 });
})();
const design = defaultDesign();
const bare = { ...design, scene: { ...design.scene, items: [] as PlacedItem[] } };
const gear = (equipment: Partial<EquipmentSpec>, items: PlacedItem[] = []) =>
  unplaced(
    "equipment",
    {
      ...bare,
      equipment: {
        ...design.equipment,
        filterType: "none",
        heater: false,
        airStone: false,
        ...equipment,
      },
      scene: { ...bare.scene, items },
    },
    kb,
    index,
  ).map(({ asset }) => asset);

test("a plant from the plan is listed under its own name until its model is in the tank", () => {
  const plant = kb.plants.find((p) => /anubias/i.test(p.scientific))!;
  const planned = { ...bare, plants: [{ plantId: plant.id, count: 3 }] };
  const [item, ...more] = unplaced("plants", planned, kb, index);
  expect(more).toEqual([]);
  expect(item.asset).toBe(plantAsset(plant).asset);
  expect(item.name.toLowerCase()).toBe(plant.name.toLowerCase());
  const placed = { ...design.scene.items[0], kind: "plant" as const, asset: item.asset };
  const done = { ...planned, scene: { ...planned.scene, items: [placed] } };
  expect(unplaced("plants", done, kb, index)).toEqual([]);
});

test("two plants of the plan that share a model are told apart", () => {
  const carpets = kb.plants.filter((p) => plantAsset(p).asset === "monte-carlo").slice(0, 2);
  const planned = { ...bare, plants: carpets.map(({ id }) => ({ plantId: id, count: 2 })) };
  expect(unplaced("plants", planned, kb, index).map(({ plantId }) => plantId)).toEqual(
    carpets.map(({ id }) => id),
  );
  const [first, second] = carpets;
  const placed = { ...design.scene.items[0], kind: "plant" as const, asset: "monte-carlo" };
  const items = [{ ...placed, plantId: first.id }];
  const left = unplaced("plants", { ...planned, scene: { ...planned.scene, items } }, kb, index);
  expect(left.map(({ plantId }) => plantId)).toEqual([second.id]);
});

test("nothing is listed on the shelves that the plan says nothing about", () => {
  for (const shelf of ["rocks", "wood", "ornaments"] as const)
    expect(unplaced(shelf, bare, kb, index)).toEqual([]);
});

test("a new kind of filter, a heater and an air stone are listed until they are placed", () => {
  expect(gear({ filterType: "hob", heater: true, airStone: true })).toEqual([
    "hob-filter",
    "heater-rod",
    "air-stone",
  ]);
  expect(gear({ filterType: "sponge", airStone: true })).toEqual(["sponge-filter"]);
  expect(gear({})).toEqual([]);
});

test("a tank fresh from the questionnaire has all of its equipment in place", () => {
  const { tank } = design;
  for (const filterType of [
    "canister",
    "sponge",
    "hob",
    "internal",
    "matten",
    "sump",
    "none",
  ] as const) {
    const equipment = { filterType, heater: true, airStone: true };
    const items = layoutScene({
      tank,
      substrateCm: 5,
      style: "nature",
      stone: "river",
      wood: "none",
      plants: [],
      equipment,
      seed: 1,
    });
    expect(gear(equipment, items), filterType).toEqual([]);
  }
});
