import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import type { Species } from "../data/schema";
import {
  FULL_PERCENT,
  getAlong,
  goodTogether,
  judgeAdditions,
  mostThatFit,
  verdictToday,
} from "./additions";
import type { Judgement } from "./additions";
import { ruleOf } from "./compatibility";
import { fixtureTank } from "./testing";
import type { Livestock, TankDesign, WaterTest } from "./types";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});
const species = (id: string): Species => {
  const found = kb.speciesById.get(id);
  if (!found) throw new Error(`${id} is not in the library.`);
  return found;
};
const tank = (livestock: Livestock[], over: Parameters<typeof fixtureTank>[0] = {}): TankDesign =>
  fixtureTank({ livestock, ...over });
const neons: Livestock[] = [{ speciesId: "neon-tetra", count: 10 }];
const add = (design: TankDesign, speciesId: string, count: number): Judgement =>
  judgeAdditions(design, kb, [{ speciesId, count }]);
const rules = (j: Judgement): string[] => j.issues.filter((i) => i.severity !== "note").map(ruleOf);

describe("judgeAdditions", () => {
  it("says yes to good company, and gives the level before and after", () => {
    const j = add(tank(neons), "bronze-corydoras", 6);
    expect(j).toMatchObject({ verdict: "yes", full: false });
    expect(j.percent).toBeGreaterThan(j.before);
    expect(j.after.livestock).toHaveLength(2);
    expect(j.water).toBeUndefined();
  });

  it("weighs a caution between the two as a warning, and too small a tank as a no", () => {
    const barbs = tank([{ speciesId: "cherry-barb", count: 8 }]);
    expect(add(barbs, "betta", 1).verdict).toBe("maybe");
    const small = tank([], { tank: { lengthCm: 76, widthCm: 30, heightCm: 30 } });
    expect(add(small, "bristlenose-pleco", 1).verdict).toBe("no");
    // Two fish that fight on sight are no matter of care.
    expect(add(tank([{ speciesId: "betta", count: 1 }]), "alien-betta", 1).verdict).toBe("no");
  });

  it("says maybe with a warning, and no with a serious problem or too little room", () => {
    const few = add(tank([]), "neon-tetra", 3);
    expect(few.verdict).toBe("maybe");
    expect(rules(few)).toEqual(["group-size"]);
    expect(add(tank(neons), "oscar", 1).verdict).toBe("no");
    const crowd = add(tank([]), "neon-tetra", 400);
    expect(crowd.percent).toBeGreaterThan(FULL_PERCENT);
    expect(crowd).toMatchObject({ verdict: "no", full: true });
    // The level is a number of its own, so it is not repeated as a problem.
    expect(crowd.issues.some((i) => i.topic === "bioload")).toBe(false);
  });

  it("counts problems that the same animals already have", () => {
    const hot = tank(neons, { water: { tempC: 31 } });
    expect(rules(add(hot, "neon-tetra", 2))).toContain("temp-high");
  });

  it("waits for a recent reading that needs attention, and names it", () => {
    const at = new Date().toISOString();
    const after = (values: Partial<WaterTest>) =>
      add(
        tank(neons, { tests: [{ id: "a", at, ammonia: 0, nitrite: 0, ...values }] }),
        "bronze-corydoras",
        6,
      );
    const hot = after({ tempC: 34 });
    expect(hot.water?.title).toBe("Your last test showed 34 °C");
    expect(hot.verdict).toBe("yes");
    expect(verdictToday(hot)).toBe("maybe");
    expect(after({ nitrate: 160 }).water?.title).toBe("Your last test showed nitrate at 160 ppm");
    expect(after({ kh: 0 }).water?.title).toContain("(KH) at 0");
    expect(after({ tempC: 25, nitrate: 10, kh: 4 }).water).toBeUndefined();
  });

  it("weighs an animal that few people should keep as a warning before it is bought", () => {
    const big = tank([], { tank: { lengthCm: 400, widthCm: 150, heightCm: 100 } });
    const giant = kb.species.find(
      (s) => s.flags.includes("not-recommended") && s.minTankL < 4000 && s.minTankLengthCm <= 400,
    );
    if (!giant) throw new Error("No such animal in the library.");
    const found = add(big, giant.id, giant.minGroup).issues.find(
      (i) => ruleOf(i) === "not-recommended",
    );
    expect(found?.severity).toBe("warn");
  });

  it("weighs water a little outside the range as a warning before an animal is bought", () => {
    const [, high] = species("bronze-corydoras").ph;
    const hard = tank(neons, { water: { ph: high + 0.3 } });
    const j = add(hard, "bronze-corydoras", 6);
    expect(rules(j)).toEqual(["water-hard-ph"]);
    expect(j.verdict).toBe("maybe");
    expect(add(tank(neons, { water: { ph: high } }), "bronze-corydoras", 6).verdict).toBe("yes");
  });

  it("weighs relatives that can breed with each other as a warning before they meet", () => {
    const kept = tank([{ speciesId: "snowball-shrimp", count: 10 }]);
    expect(rules(add(kept, "cherry-shrimp", 10))).toEqual(["hybrids"]);
  });

  it("holds back without a filter, where every extra animal counts", () => {
    const bare = tank([{ speciesId: "neon-tetra", count: 40 }], {
      equipment: { filterType: "none" },
    });
    const j = add(bare, "neon-tetra", 4);
    expect(rules(j)).toEqual(["no-filter"]);
    expect(j.verdict).toBe("maybe");
  });

  it("keeps the state of the water apart, and waits for it", () => {
    const toxic = tank(neons, { tests: [{ id: "a", at: "2026-06-01", ammonia: 1 }] });
    const j = add(toxic, "bronze-corydoras", 6);
    expect(j.verdict).toBe("yes");
    expect(j.water?.topic).toBe("cycle");
    expect(verdictToday(j)).toBe("maybe");
    // Also for the first animals of an empty tank.
    expect(add({ ...toxic, livestock: [] }, "neon-tetra", 10).water).toBeDefined();
    expect(verdictToday(add(toxic, "oscar", 1))).toBe("no");
  });

  it("judges plants by what they bring", () => {
    const j = judgeAdditions(tank(neons), kb, [{ plantId: "java-fern", count: 2 }]);
    expect(j).toMatchObject({ verdict: "yes", full: false });
    expect(j.percent).toBe(j.before);
  });
});

describe("goodTogether", () => {
  it("chooses animals that each get a yes next to the ones before", () => {
    const rows = kb.species.map((s) => ({ speciesId: s.id, count: s.minGroup }));
    const start = tank(neons);
    const chosen = goodTogether(start, kb, rows, { limit: 4 });
    expect(chosen).toHaveLength(4);
    let design = start;
    for (const row of chosen) {
      const j = judgeAdditions(design, kb, [row]);
      expect(j.verdict).toBe("yes");
      expect(j.percent).toBeLessThanOrEqual(70);
      design = j.after;
    }
    const groups = chosen.map((l) => species(l.speciesId).group);
    expect(new Set([...groups, "tetra"]).size).toBe(5);
    expect(getAlong(species("betta"), species("cherry-barb"), start)).toBe(false);
  });
});

describe("mostThatFit", () => {
  it("fills the tank and no more", () => {
    const design = tank(neons, { tank: { lengthCm: 60, widthCm: 30, heightCm: 36 } });
    const tetra = species("neon-tetra");
    const most = mostThatFit(design, kb, tetra);
    expect(most).toBeGreaterThan(7);
    expect(add(design, tetra.id, most).full).toBe(false);
    expect(add(design, tetra.id, most + 1).full).toBe(true);
    const comfortable = mostThatFit(design, kb, tetra, { percent: 90 });
    expect(comfortable).toBeLessThan(most);
    expect(mostThatFit(design, kb, tetra, { upTo: 7 })).toBe(7);
  });

  it("stops at one group in a tank that is small for the animal", () => {
    const ten = { tank: { lengthCm: 50.8, widthCm: 25.4, heightCm: 30.5 } };
    const tetra = species("neon-tetra");
    expect(add(tank([], ten), tetra.id, 8)).toMatchObject({ verdict: "maybe", full: false });
    expect(mostThatFit(tank([], ten), kb, tetra)).toBe(8);
    expect(mostThatFit(tank([{ speciesId: tetra.id, count: 8 }], ten), kb, tetra)).toBe(0);
  });

  it("skips numbers that are a problem themselves", () => {
    // One male betta is fine, two would fight.
    expect(mostThatFit(tank([]), kb, species("betta"))).toBe(1);
    // Too few for a group is no answer either.
    const small = tank([], { tank: { lengthCm: 30, widthCm: 20, heightCm: 20 } });
    expect(mostThatFit(small, kb, species("neon-tetra"))).toBe(0);
  });
});
