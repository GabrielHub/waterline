import { beforeAll, describe, expect, test } from "vite-plus/test";
import { createKb, loadKb } from "../data";
import type { Kb } from "../data";
import { budget as costsFor, kitFor } from "./budget";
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
      expect(budget.setup.mid).toBeLessThan(660);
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
    // Which saves more depends on the animals in the library, so only the rule is fixed: the most comes first.
    expect(found?.ways.map((w) => w.id).sort()).toEqual(["stand", "tank", "unheated"]);
    const amounts = found?.ways.map((w) => w.saves) ?? [];
    expect(amounts).toEqual(amounts.toSorted((a, b) => b - a));
    for (const { answers: change, total, saves } of found?.ways ?? []) {
      expect(least(recommend({ ...answers(300), ...change }, kb))).toBe(total);
      expect(saves).toBe(cheapest - total);
    }
  });

  // The planner takes over what it has found for the same answers. A library of its own makes it start anew.
  test("plans the same whether or not the tank was planned before", () => {
    const plain = (plans: ReturnType<typeof recommend>) =>
      plans.map(({ design: { id: _id, updatedAt: _at, scene, ...design }, ...plan }) => ({
        ...plan,
        design,
        items: scene.items.map(({ id: _item, ...item }) => item),
      }));
    for (const change of [{ owned: ["stand"] }, { mustHave: ["betta", "guppy"] }, {}]) {
      const wanted = { ...answers(200), ...change };
      recommend({ ...wanted, owned: ["tank"] }, kb);
      expect(plain(recommend(wanted, kb))).toEqual(plain(recommend(wanted, { ...kb })));
    }
  });

  test("says nothing once one plan fits", () => {
    const plans = recommend(answers(700), kb);
    expect(plans.some((p) => p.budget.setup.over < 1)).toBe(true);
    expect(overBudget(plans, answers(700), kb)).toBeNull();
    expect(overBudget([], answers(300), kb)).toBeNull();
  });

  describe("with a starter kit of that size in the library", () => {
    /** The real records, and one for a 20-gallon long kit without a heater. */
    const withKit = (priceUsd: [number, number]): Kb => {
      const nano = kb.equipmentById.get("tank-kit-nano");
      if (!nano) throw new Error("No kit to copy");
      const kit = {
        ...nano,
        id: "tank-kit-20-long",
        forTankL: [66, 76] as [number, number],
        priceUsd,
      };
      return createKb({ ...kb, equipment: [...kb.equipment, kit] });
    };
    const ask = (library: Kb, kits: boolean) =>
      overBudget(
        recommend(answers(300), library),
        answers(300),
        library,
        undefined,
        undefined,
        kits,
      );

    test("offers it at the price of a whole plan that is bought as the kit", () => {
      const library = withKit([90, 110]);
      const way = ask(library, true)?.ways.find((w) => w.id === "kit");
      expect(way).toMatchObject({
        kit: "tank-kit-20-long",
        answers: { size: { kind: "tank", lengthCm: 76.2 }, light: "low" },
      });
      expect(way?.saves).toBeGreaterThan(0);
      const totals = recommend({ ...answers(300), ...way?.answers }, library).flatMap((p) => {
        const kit = kitFor(p.design, library, [], way?.kit);
        return kit ? [costsFor({ ...p.design, ...kit.patch }, library).setup.mid] : [];
      });
      expect(way?.total).toBe(Math.round(Math.min(...totals) / 5) * 5);
    });

    test("says nothing of it where it would not save, or to a page that cannot finish a plan as one", () => {
      expect(ask(withKit([400, 500]), true)?.ways.map((w) => w.id)).not.toContain("kit");
      expect(ask(withKit([90, 110]), false)?.ways.map((w) => w.id)).not.toContain("kit");
    });
  });
});
