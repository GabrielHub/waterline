import { describe, expect, it } from "vite-plus/test";
import type { Plant, Species } from "../../../data/schema";
import { makePlant } from "../../../data/fixtures";
import plants from "../../../data/kb/plants.json";
import species from "../../../data/kb/species.json";
import { engravedAspect, engravedCm } from "../engraved";
import { habitOf } from "./plants";
import { plateAspect, platedPlant, plateOf } from "./plate";

const animals = species as unknown as Species[];
const library = plants as unknown as Plant[];

/** Two numbers that are the same to three digits, as the library stores them. */
const alike = (a: number, b: number) => Math.abs(a / b - 1) < 0.01;

describe("engravings", () => {
  // If this fails, the drawing has changed: node scripts/build-kb.ts
  it("have the sizes that the library stores", () => {
    const odd = [
      ...animals.filter((animal) => !alike(engravedAspect(animal), plateAspect(plateOf(animal)))),
      ...library.filter((plant) => {
        const { widthCm, heightCm } = platedPlant(plant);
        const [wide, tall] = engravedCm(plant);
        return !plant.engravedCm || !alike(wide, widthCm) || !alike(tall, heightCm);
      }),
    ];
    expect(odd.map(({ id }) => id)).toEqual([]);
    expect(animals.every(({ engravedAspect: stored }) => stored)).toBe(true);
  });

  it("has a plate of sensible proportions for every animal", () => {
    const odd = animals.filter((animal) => {
      const { box } = plateOf(animal);
      const aspect = engravedAspect(animal);
      return !box.every(Number.isFinite) || aspect < 0.4 || aspect > 16;
    });
    expect(odd.map((animal) => animal.id)).toEqual([]);
  });

  it("has a plate for every plant, and knows its size in the tank", () => {
    const odd = library.filter((plant) => {
      const { widthCm, heightCm } = platedPlant(plant);
      const tall = Math.max(plant.heightCm[1], 0.5);
      // Floating plants are measured across the patch.
      if (plant.form === "floating") return !(widthCm > 0 && heightCm > 0);
      return !(widthCm > 0) || heightCm < tall * 0.4 || heightCm > tall * 2.4;
    });
    expect(odd.map((plant) => `${plant.id} ${platedPlant(plant).heightCm}`)).toEqual([]);
  });

  it("tells ribbon leaves and lilies from ordinary rosettes", () => {
    expect(
      habitOf(makePlant({ id: "v", name: "Vallisneria", heightCm: [20, 60], widthCm: [5, 12] })),
    ).toBe("ribbon");
    expect(habitOf(makePlant({ id: "t", name: "Tiger lotus", form: "bulb" }))).toBe("lily");
    expect(
      habitOf(makePlant({ id: "c", name: "Crypt", heightCm: [8, 15], widthCm: [10, 15] })),
    ).toBe("rosette");
  });
});
