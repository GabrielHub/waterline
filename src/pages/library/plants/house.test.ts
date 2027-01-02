import { beforeAll, expect, test } from "vite-plus/test";
import { loadKb } from "../../../data";
import type { Kb } from "../../../data";
import { growsUnderWater } from "../../../domain/planting";
import { housePlantGuide, isHousePlant } from "./house";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

test("each names water plants to buy in its place, and its guide is in the library", () => {
  const house = kb.plants.filter(isHousePlant);
  expect(house.length).toBeGreaterThan(0);
  for (const { id, instead = [] } of house) {
    expect(instead.length, id).toBeGreaterThan(0);
    for (const other of instead) {
      const plant = kb.plantsById.get(other);
      expect(plant && growsUnderWater(plant), `${id}: ${other}`).toBe(true);
    }
  }
  expect(housePlantGuide(kb)).toHaveLength(1);
});
