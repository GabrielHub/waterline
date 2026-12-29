import { beforeAll, describe, expect, test } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import { staysClear } from "./chemistry";
import { checkTank } from "./compatibility";
import { DEFAULT_ANSWERS, recommend } from "./recommend";
import type { SetupAnswers } from "./recommend";
import { overBudget } from "./savings";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

/** A 20-gallon long tank. */
const long: SetupAnswers["size"] = { kind: "tank", lengthCm: 76.2, widthCm: 30.5, heightCm: 30.5 };
const answers = (budgetUsd: number): SetupAnswers => ({
  ...DEFAULT_ANSWERS,
  size: long,
  budgetUsd,
});

describe("a setup budget that no plan fits", () => {
  test("gets the cheapest plans, and none of them at the animals' expense", () => {
    const plans = recommend(answers(300), kb);
    expect(plans).toHaveLength(3);
    for (const { design, budget, issues } of plans) {
      expect(budget.setup.mid).toBeLessThan(560);
      expect(design.scene.stand.style).toBe("frame");
      expect(design.tank.lid).toBe(true);
      expect(design.equipment.heater).toBe(true);
      expect(checkTank(design, kb).filter((i) => i.severity !== "note")).toEqual([]);
      expect(issues.some((i) => i.severity === "stop")).toBe(false);
      expect(staysClear(design, kb)).toBe(true);
      for (const { speciesId, count } of design.livestock)
        expect(count).toBeGreaterThanOrEqual(kb.speciesById.get(speciesId)?.minGroup ?? 1);
    }
  });

  test("names the cheapest plan and what other choices save", () => {
    const plans = recommend(answers(300), kb);
    const found = overBudget(plans, answers(300), kb);
    const least = (made: typeof plans): number =>
      Math.round(Math.min(...made.map((p) => p.budget.setup.mid)) / 5) * 5;
    const cheapest = least(plans);
    expect(found).toMatchObject({ limit: 300, cheapest });
    expect(found?.ways.map((w) => w.id)).toEqual(["stand", "tank", "unheated"]);
    for (const { answers: change, total, saves } of found?.ways ?? []) {
      expect(least(recommend({ ...answers(300), ...change }, kb))).toBe(total);
      expect(saves).toBe(cheapest - total);
    }
  });

  test("says nothing once one plan fits", () => {
    const plans = recommend(answers(600), kb);
    expect(plans.some((p) => p.budget.setup.over < 1)).toBe(true);
    expect(overBudget(plans, answers(600), kb)).toBeNull();
    expect(overBudget([], answers(300), kb)).toBeNull();
  });
});
