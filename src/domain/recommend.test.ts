import { describe, expect, test } from "vite-plus/test";
import { RECOMMEND_COPY } from "../copy/recommend";
import { createKb, emptyKbData } from "../data/kb";
import type { Species } from "../data/schema";
import { checkTank } from "./compatibility";
import { lowerName, pluralName } from "./names";
import { fixtureKb } from "./planning.fixtures";
import { DEFAULT_ANSWERS, recommend } from "./recommend";
import type { Line, Recommendation, SetupAnswers } from "./recommend";
import { METRIC } from "./units";

const textsOf = (lines: readonly Line[]): string[] => lines.map((line) => line.text);
const kb = fixtureKb();
const ask = (over: Partial<SetupAnswers> = {}): Recommendation[] =>
  recommend({ ...DEFAULT_ANSWERS, budgetUsd: 1500, ...over }, kb);
const animals = (r: Recommendation): string[] => r.design.livestock.map((l) => l.speciesId);
const room = (lengthCm: number, widthCm: number, heightCm: number): SetupAnswers["size"] => ({
  kind: "space",
  lengthCm,
  widthCm,
  heightCm,
});

const CASES: Record<string, Partial<SetupAnswers>> = {
  "the default answers": {},
  "a nano tank with shrimp": {
    size: { kind: "tank", lengthCm: 45, widthCm: 30, heightCm: 30 },
    invertebrates: ["shrimp", "snails"],
    looks: ["tiny"],
  },
  "hard water and lively fish": {
    tap: { kind: "estimate", hardness: "hard" },
    activity: 5,
    experience: "some",
    plants: "none",
    size: room(130, 60, 60),
  },
  "soft water, heavy planting and CO2": {
    tap: { kind: "measured", ph: 6.6, gh: 4, kh: 2, nitrate: 10 },
    plants: "heavy",
    light: "high",
    experience: "seasoned",
    minutesPerWeek: 90,
    budgetUsd: 3000,
    size: room(130, 60, 60),
    style: "dutch",
  },
  "no heater": { temperature: "unheated" },
  "a small budget": { budgetUsd: 250, minutesPerWeek: 20 },
};

describe("every suggestion", () => {
  for (const [name, answers] of Object.entries(CASES))
    test(`is complete and safe: ${name}`, () => {
      const list = ask(answers);
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(3);
      for (const r of list) {
        const { design } = r;
        expect(checkTank(design, kb).filter((i) => i.severity === "stop")).toEqual([]);
        expect(design.livestock.length).toBeGreaterThan(0);
        for (const { speciesId, count } of design.livestock)
          expect(count).toBeGreaterThanOrEqual(kb.speciesById.get(speciesId)?.minGroup ?? Infinity);
        expect(r.stockedPercent).toBeLessThanOrEqual(100);
        // A Dutch planting has no rock or wood.
        expect(design.scene.items.some((i) => i.kind === "hardscape")).toBe(
          answers.style !== "dutch",
        );
        expect(design.scene.items.some((i) => i.kind === "plant")).toBe(design.plants.length > 0);
        expect(design.goals.budgetUsd).toBe(answers.budgetUsd ?? 1500);
        expect(r.reasons.length).toBeGreaterThanOrEqual(1);
        const words = [r.title, r.summary, ...textsOf(r.reasons), ...textsOf(r.cautions)].join(" ");
        expect(words).not.toMatch(/undefined|NaN|[—!→]/);
        const stocked = r.order.flatMap((s) => s.animals).reduce((sum, a) => sum + a.count, 0);
        expect(stocked).toBe(design.livestock.reduce((sum, l) => sum + l.count, 0));
      }
    });

  test("differs from the others in theme and in animals", () => {
    const list = ask({ experience: "some", size: room(130, 60, 60) });
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(new Set(list.map((r) => r.id)).size).toBe(list.length);
    const sets = list.map((r) => animals(r).toSorted().join());
    expect(new Set(sets).size).toBe(sets.length);
  });

  test("has its own id and a name", () => {
    const list = ask();
    expect(new Set(list.map((r) => r.design.id)).size).toBe(list.length);
    for (const r of list) expect(r.design.name).toBe(r.title);
  });
});

describe("the answers", () => {
  test("a known tank keeps its size, a space limits it", () => {
    for (const r of ask({ size: { kind: "tank", lengthCm: 100, widthCm: 40, heightCm: 50 } }))
      expect(r.design.tank).toMatchObject({ lengthCm: 100, widthCm: 40, heightCm: 50 });
    for (const r of ask({ size: room(85, 40, 50) })) {
      expect(r.design.tank.lengthCm).toBeLessThanOrEqual(86);
      expect(r.design.tank.widthCm).toBeLessThanOrEqual(41);
    }
  });

  test("animals asked for are in, animals to avoid are out", () => {
    for (const r of ask({ mustHave: ["harlequin-rasbora"] })) {
      expect(animals(r)).toContain("harlequin-rasbora");
      expect(textsOf(r.reasons).join(" ")).toMatch(/harlequin rasboras/i);
    }
    const favourite = animals(ask()[0])[0];
    for (const r of ask({ avoid: [favourite] })) expect(animals(r)).not.toContain(favourite);
  });

  test("says why an animal asked for is missing", () => {
    const list = ask({ mustHave: ["oscar", "made-up-fish"] });
    expect(list.length).toBeGreaterThan(0);
    for (const r of list) {
      expect(animals(r)).not.toContain("oscar");
      expect(textsOf(r.cautions).join(" ")).toMatch(/oscars need a tank of at least 280 L/i);
      expect(textsOf(r.cautions).join(" ")).toMatch(/made up fish is not in the library/i);
    }
  });

  test("shrimp are only kept with animals that leave them alone", () => {
    const list = ask({ invertebrates: ["shrimp"], size: room(70, 40, 45) });
    expect(list.some((r) => animals(r).includes("cherry-shrimp"))).toBe(true);
    for (const r of list.filter((x) => animals(x).includes("cherry-shrimp")))
      for (const id of animals(r)) expect(kb.speciesById.get(id)?.shrimpSafe).not.toBe("no");
  });

  test("unheated tanks have no heater and only cool-water animals", () => {
    for (const r of ask({ temperature: "unheated" })) {
      expect(r.design.equipment.heater).toBe(false);
      for (const id of animals(r)) expect(kb.speciesById.get(id)?.tempC[0]).toBeLessThanOrEqual(18);
      const line = textsOf(r.reasons).find((t) => t.includes("heater"));
      expect(line).toContain("18 °C");
    }
    const [us] = recommend({ ...DEFAULT_ANSWERS, temperature: "unheated" }, kb, {
      prefs: { ...METRIC, temp: "F" },
    });
    expect(textsOf(us.reasons).join(" ")).not.toContain("°C");
  });

  test("names the length when only the length is missing", () => {
    // A cube with the volume an angelfish or oscar needs, but not the swimming length.
    const list = ask({
      mustHave: ["oscar"],
      size: { kind: "tank", lengthCm: 80, widthCm: 80, heightCm: 80 },
    });
    expect(list.length).toBeGreaterThan(0);
    const text = textsOf(list[0].cautions).join(" ");
    expect(text).toMatch(/Oscars need a tank at least 120 cm long. Your tank is 80 cm long./);
    expect(text).not.toMatch(/280 L/);
  });

  test("keeps a measurement and an estimate of the tap water apart", () => {
    const water = (tap: SetupAnswers["tap"]) =>
      ask({ tap }).flatMap((r) => textsOf(r.reasons).filter((t) => t.includes("tap water")));
    const guessed = water({ kind: "estimate", hardness: "medium" });
    const measured = water({ kind: "measured", ph: 7.4, gh: 9, kh: 5 });
    expect(guessed.length).toBeGreaterThan(0);
    for (const line of guessed) expect(line).toMatch(/estimated.*Test it before you buy/);
    expect(measured.length).toBeGreaterThan(0);
    for (const line of measured) expect(line).toMatch(/you measured/);
  });

  test("calls water measured only when pH and hardness both were", () => {
    const tap = { kind: "measured", ph: 7.4, gh: 9, kh: 5 } as const;
    const water = (measured?: ("ph" | "gh" | "kh")[]) => {
      const [first] = ask({ tap: { ...tap, ...(measured ? { measured } : {}) } });
      return {
        ...first.design.water,
        said: first.reasons.find((line) => line.id === "water")?.text,
      };
    };
    const one = water(["ph"]);
    expect(one).toMatchObject({ source: "estimated", measured: ["ph"] });
    expect(one.said).toMatch(/^Your estimated tap water/);
    const both = water(["gh", "ph"]);
    expect(both).toMatchObject({ source: "measured", measured: ["ph", "gh"] });
    expect(both.said).toMatch(/^The tap water you measured/);
    const older = water();
    expect(older.source).toBe("measured");
    expect(older).not.toHaveProperty("measured");
  });

  test("gives every sentence an id, and names the animal in its title", () => {
    for (const answers of Object.values(CASES))
      for (const r of ask({ ...answers, mustHave: ["no-such-animal"] })) {
        for (const lines of [r.reasons, r.cautions])
          expect(new Set(lines.map((line) => line.id)).size).toBe(lines.length);
        expect(r.cautions[0].id).toBe("unknown:no-such-animal");
        const title = r.title.toLowerCase();
        const named = animals(r).flatMap((id) => {
          const name = kb.speciesById.get(id)?.name ?? "";
          const found = [lowerName(name), pluralName(name)]
            .map((word) => title.indexOf(word.toLowerCase()))
            .filter((i) => i >= 0);
          return found.length ? [{ id, at: Math.min(...found) }] : [];
        });
        expect(named.toSorted((a, b) => a.at - b.at)[0].id).toBe(r.leadId);
      }
  });

  test("promises little trimming only when no plant grows fast", () => {
    const list = Object.values(CASES).flatMap((c) => ask({ ...c, minutesPerWeek: 20 }));
    for (const r of list) {
      const fast = r.design.plants.some((p) => kb.plantsById.get(p.plantId)?.growth === "fast");
      expect(textsOf(r.reasons).includes(RECOMMEND_COPY.reasons.lowEffort) && fast).toBe(false);
    }
    expect(list.some((r) => textsOf(r.reasons).includes(RECOMMEND_COPY.reasons.noGas))).toBe(true);
  });

  test("a summary counts the animals it talks about", () => {
    const say = RECOMMEND_COPY.summaries;
    const list = [
      ...Object.values(CASES).flatMap((c) => ask(c)),
      ...ask({ looks: ["centrepiece", "unusual"], experience: "seasoned" }),
    ];
    for (const { summary, design } of list) {
      if (summary === say.solo) expect(design.livestock).toHaveLength(1);
      if (summary === say.soloCompany) expect(design.livestock.length).toBeGreaterThan(1);
      if (summary === say.character) expect(design.livestock.some((l) => l.count === 1)).toBe(true);
    }
  });

  test("beginners get easy animals", () => {
    for (const r of ask({ experience: "new" }))
      for (const id of animals(r)) expect(kb.speciesById.get(id)?.difficulty).toBe("easy");
  });

  test("no plants means no plants", () => {
    for (const r of ask({ plants: "none" })) {
      expect(r.design.plants).toEqual([]);
      expect(r.design.plantLevel).toBe("none");
    }
  });

  test("an existing tank counts only what is new", () => {
    const size = { kind: "tank", lengthCm: 90, widthCm: 45, heightCm: 45 } as const;
    const [fresh] = ask({ size });
    const [existing] = ask({ size, start: "existing" });
    expect(existing.design.status).toBe("running");
    expect(existing.budget.setup.mid).toBeLessThan(fresh.budget.setup.mid / 2);
  });

  test("a tighter budget gives a cheaper tank", () => {
    const [dear] = ask({ budgetUsd: 2500 });
    const [cheap] = ask({ budgetUsd: 500 });
    expect(cheap.budget.setup.mid).toBeLessThan(dear.budget.setup.mid);
  });
});

describe("where an animal is sold", () => {
  const CHAIN = new Set(["ember-tetra", "guppy", "bronze-corydoras", "cherry-shrimp", "platy"]);
  const plansWith = (
    soldAt: (id: string) => Species["soldAt"],
    over: Partial<SetupAnswers> = {},
  ): Recommendation[] => {
    const species = kb.species.map((s) => ({ ...s, soldAt: soldAt(s.id) }));
    const own = createKb({ ...emptyKbData(), ...kb, species });
    return recommend({ ...DEFAULT_ANSWERS, budgetUsd: 1500, experience: "new", ...over }, own);
  };
  const aboutShops = (r: Recommendation): Line[] =>
    r.cautions.filter((line) => line.id.startsWith("soldAt:"));

  test("the first plan of a new keeper is one trip to a shop nearby", () => {
    const plans = plansWith((id) => (CHAIN.has(id) ? "chain" : "order"));
    for (const id of animals(plans[0])) expect(CHAIN, id).toContain(id);
    expect(aboutShops(plans[0])).toEqual([]);
    for (const plan of plans) {
      const toOrder = animals(plan).filter((id) => !CHAIN.has(id));
      expect(aboutShops(plan)).toHaveLength(toOrder.length ? 1 : 0);
    }
  });

  test("a wish that has to be ordered stays, and the plan says so", () => {
    const [plan] = plansWith((id) => (CHAIN.has(id) ? "chain" : "order"), {
      mustHave: ["harlequin-rasbora"],
    });
    expect(animals(plan)).toContain("harlequin-rasbora");
    expect(textsOf(aboutShops(plan))).toEqual(["You may have to order the harlequin rasboras."]);
  });

  test("what nobody knows changes nothing and is never called an order", () => {
    const plans = plansWith(() => undefined);
    expect(plans.map((r) => r.title)).toEqual(ask({ experience: "new" }).map((r) => r.title));
    expect(plans.flatMap(aboutShops)).toEqual([]);
  });
});

describe("limits", () => {
  test("returns nothing rather than something unsafe", () => {
    expect(ask({ size: { kind: "tank", lengthCm: 15, widthCm: 10, heightCm: 15 } })).toEqual([]);
    expect(recommend(DEFAULT_ANSWERS, createKb(emptyKbData()))).toEqual([]);
  });
});
