import { expect, test } from "vite-plus/test";
import { loadKb } from "../data";
import { defaultDesign } from "./defaults";
import { fillFloor, levelOfPlants } from "./planting";
import { DEFAULT_ANSWERS, recommend } from "./recommend";
import type { PlantLevel } from "./types";

const { tank: TANK } = defaultDesign();
const LEVELS: readonly PlantLevel[] = ["light", "moderate", "heavy"];
const SIZES = [
  [45, 27, 30],
  [76, 30, 30],
  [122, 46, 53],
] as const;

test("a plan buys as many plants as its own plant level promises", async () => {
  const kb = await loadKb();
  for (const [lengthCm, widthCm, heightCm] of SIZES)
    for (const plants of LEVELS)
      for (const { design, title, cautions } of recommend(
        {
          ...DEFAULT_ANSWERS,
          plants,
          size: { kind: "tank", lengthCm, widthCm, heightCm },
        },
        kb,
      )) {
        const level = levelOfPlants(design, kb);
        const saved = cautions.some((line) => line.id === "fewerPlants");
        expect(level === plants, `${title}, ${lengthCm} cm`).toBe(!saved);
        expect(design.plantLevel).toBe(level);
      }
});

test("takes plants away from a small tank and adds them to a large one", async () => {
  const kb = await loadKb();
  const fern = kb.plantsById.get("java-fern")!;
  const stem = kb.plantsById.get("hygrophila-polysperma")!;
  const wanted = [
    { plant: fern, count: 3 },
    { plant: stem, count: 3 },
  ];
  const total = (lengthCm: number, widthCm: number): number =>
    fillFloor(wanted, "moderate", { ...TANK, lengthCm, widthCm }).reduce((n, r) => n + r.count, 0);
  expect(total(45, 27)).toBeLessThan(6);
  expect(total(122, 46)).toBeGreaterThan(6);
});

test("a plan that finds too few plants for its room says so in its level", async () => {
  const kb = await loadKb();
  const plans = recommend(
    {
      ...DEFAULT_ANSWERS,
      temperature: "unheated",
      experience: "new",
      plants: "moderate",
      looks: ["shoal", "colourful"],
      size: { kind: "tank", lengthCm: 122, widthCm: 46, heightCm: 53 },
    },
    kb,
  );
  expect(plans.length).toBeGreaterThan(0);
  for (const { design } of plans) expect(design.plantLevel).toBe(levelOfPlants(design, kb));
});
