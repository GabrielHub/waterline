import { beforeAll, describe, expect, test } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import { adviceFrom, forecast, staysClear } from "./chemistry";
import { defaultDesign } from "./defaults";
import { animalsPresent, MATURE_WEEKS, needsOldTank, stockingOrder } from "./order";
import type { StockingStage } from "./order";
import { DEFAULT_ANSWERS, recommend } from "./recommend";
import { schedule } from "./schedule";
import { wasteEach } from "./stocking";
import { CLEAR_PPM } from "./toxins";
import type { TankDesign } from "./types";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const DAY_MS = 86_400_000;
const tankWith = (animals: Record<string, number>): TankDesign => ({
  ...defaultDesign(),
  status: "cycling",
  startedAt: "2026-06-01",
  livestock: Object.entries(animals).map(([speciesId, count]) => ({ speciesId, count })),
});
const order = (animals: Record<string, number>): StockingStage[] =>
  stockingOrder(tankWith(animals), kb);
const weekOf = (stages: StockingStage[], id: string): number =>
  stages.find((s) => s.animals.some((a) => a.speciesId === id))?.week ?? -1;
const isOld = (id: string): boolean => {
  const species = kb.speciesById.get(id);
  if (!species) throw new Error(`No species ${id}`);
  return needsOldTank(species);
};

describe("animals that need an old tank", () => {
  test("are shrimp, algae grazers and those whose record asks for one", () => {
    for (const s of kb.species) if (s.kind === "shrimp") expect(needsOldTank(s), s.id).toBe(true);
    for (const id of [
      // Algae grazers.
      "otocinclus",
      "zebra-oto",
      "siamese-algae-eater",
      "bristlenose-pleco",
      "golden-red-stiphodon",
      "chinese-hillstream-loach",
      // "a mature tank", "a new tank", "several months old", "has run for months", "has matured for a few months".
      "panda-corydoras",
      "cardinal-tetra",
      "german-blue-ram",
      "green-neon-tetra",
      "black-kuhli-loach",
      "thai-micro-crab",
    ])
      expect(isOld(id), id).toBe(true);
  });

  test("are not those with a mature filter, a late colour, or months in another sentence", () => {
    for (const id of [
      "neon-tetra",
      "harlequin-rasbora",
      "bronze-corydoras",
      "betta",
      "guppy",
      "nerite-snail",
      "coffee-bean-tetra",
      "brichards-tropheus",
      "blueberry-tetra",
      "red-phantom-tetra",
      "assassin-snail",
      "congo-tetra",
      "mexican-tetra",
      "horsefaced-loach",
    ])
      expect(isOld(id), id).toBe(false);
  });
});

describe("the order of the library", () => {
  test("the sample tank starts with a hardy shoal, waits for shrimp, and ends with the gouramis", () => {
    const stages = stockingOrder(defaultDesign(), kb);
    expect(weekOf(stages, "harlequin-rasbora")).toBe(0);
    expect(weekOf(stages, "sterbas-corydoras")).toBe(2);
    expect(weekOf(stages, "cherry-shrimp")).toBe(MATURE_WEEKS);
    expect(weekOf(stages, "cardinal-tetra")).toBeGreaterThanOrEqual(MATURE_WEEKS);
    expect(weekOf(stages, "pearl-gourami")).toBe(stages[stages.length - 1].week);
    expect(stages.find((s) => s.week === MATURE_WEEKS)?.why).toMatch(/^Shrimp .*two months/);
  });

  test("holds for tanks the setup recommends", () => {
    const asked = [
      {},
      { invertebrates: ["shrimp" as const, "snails" as const] },
      { mustHave: ["otocinclus", "betta"], experience: "seasoned" as const },
    ];
    for (const answers of asked)
      for (const { design, order: stages } of recommend({ ...DEFAULT_ANSWERS, ...answers }, kb)) {
        const told = stages.map((s) => `${s.week}: ${s.animals.map((a) => a.speciesId).join()}`);
        const added = new Map<string, number>();
        for (const [i, { week, animals, why }] of stages.entries()) {
          if (i > 0) expect(week - stages[i - 1].week, told.join()).toBeGreaterThanOrEqual(2);
          expect(why).toMatch(/\.$/);
          for (const { speciesId, count } of animals) {
            added.set(speciesId, (added.get(speciesId) ?? 0) + count);
            if (isOld(speciesId)) expect(week, told.join()).toBeGreaterThanOrEqual(MATURE_WEEKS);
          }
        }
        expect(added).toEqual(new Map(design.livestock.map((l) => [l.speciesId, l.count])));
        expect([0, MATURE_WEEKS]).toContain(stages[0].week);
      }
  }, 60_000);

  test("says why, for each kind of group", () => {
    const why = (id: string): string =>
      order({ "neon-tetra": 20, [id]: 6 }).find((s) => s.week === MATURE_WEEKS)?.why ?? "";
    expect(why("otocinclus")).toMatch(/^These fish graze/);
    expect(why("cherry-shrimp")).toMatch(/^Shrimp mainly eat/);
    expect(why("panda-corydoras")).toMatch(/do badly in a new tank/);
    // Filter feeders catch their food from the water, not from surfaces.
    expect(why("bamboo-shrimp")).toMatch(/do badly in a new tank/);
    // The neon tetras feed the filter by then.
    expect(why("otocinclus")).not.toContain("ammonia");
  });

  test("a shrimp tank stays empty and fed until the shrimp can come", () => {
    const [only, ...more] = order({ "cherry-shrimp": 15 });
    expect(more).toEqual([]);
    expect(only.week).toBe(MATURE_WEEKS);
    expect(only.why).toMatch(/^Shrimp .* keep adding ammonia to the empty tank/);
  });

  test("a snail does not have to feed the filter for two months on its own", () => {
    const [first] = order({ "bladder-snail": 1, "glowlight-rasbora": 15, "amano-shrimp": 9 });
    expect(first.week).toBe(MATURE_WEEKS);
    expect(first.animals.map((a) => a.speciesId)).toEqual(["bladder-snail", "glowlight-rasbora"]);
    expect(first.why).toMatch(/snails alone can’t feed your filter/);
    // Next to a shoal it can go in early, and a shoal never waits.
    expect(order({ "ember-tetra": 15, "amano-shrimp": 15 })[0].week).toBe(0);
    expect(
      weekOf(order({ "nerite-snail": 2, "neon-tetra": 20, "amano-shrimp": 5 }), "nerite-snail"),
    ).toBeLessThan(MATURE_WEEKS);
  });
});

describe("how much goes in at a time", () => {
  /** Counts per week, as "week: count species". */
  const told = (animals: Record<string, number>): string[] =>
    order(animals).flatMap((s) => s.animals.map((a) => `${s.week}: ${a.count} ${a.speciesId}`));

  test("a large school comes in full groups, two weeks apart", () => {
    expect(told({ "neon-tetra": 40 })).toEqual([
      "0: 14 neon-tetra",
      "2: 13 neon-tetra",
      "4: 13 neon-tetra",
    ]);
  });

  test("a later group is no more than the tank already holds, when full groups allow it", () => {
    const waste = (s: StockingStage): number =>
      s.animals.reduce((sum, { speciesId, count }) => {
        const species = kb.speciesById.get(speciesId);
        return sum + (species ? wasteEach(species) * count : NaN);
      }, 0);
    const [first, ...later] = order({ "neon-tetra": 20, "cherry-shrimp": 20 });
    expect(later.length).toBeGreaterThanOrEqual(3);
    let present = waste(first);
    for (const stage of later) {
      expect(waste(stage)).toBeLessThanOrEqual(present * 1.3);
      present += waste(stage);
    }
  });

  test("the hardiest starts, even when a delicate group is smaller, and a pair stays together", () => {
    const [first] = order({ platy: 13, "freshwater-bumblebee-goby": 10 });
    expect(first.animals).toEqual([{ speciesId: "platy", count: 7 }]);
    expect(told({ "lambchop-rasbora": 16, "chopstick-snail": 2, "red-nose-shrimp": 15 })).toContain(
      "2: 2 chopstick-snail",
    );
  });

  test("a group too small for two schools stays whole, and so do territorial animals", () => {
    // Bronze corydoras need six of their kind.
    expect(told({ platy: 6, "bronze-corydoras": 11 })).toContain("2: 11 bronze-corydoras");
    expect(told({ "neon-tetra": 10, "electric-yellow-cichlid": 12 })).toEqual([
      "0: 10 neon-tetra",
      "2: 12 electric-yellow-cichlid",
    ]);
  });
});

describe("the forecast and the schedule", () => {
  const arrivals = (design: TankDesign, days: number): string[] => {
    const points = forecast(design, kb, { days });
    return points
      .filter((p, i) => i > 0 && p.stocked > points[i - 1].stocked)
      .map((p) => new Date(Date.parse("2026-06-01") + p.day * DAY_MS).toISOString().slice(0, 10));
  };
  const jobs = (design: TankDesign) =>
    schedule(design, kb, { now: new Date("2026-06-02T08:00:00Z") }).filter((t) =>
      /^setup-(animals|flush)/.test(t.id),
    );

  test("add the same groups on the same days", () => {
    for (const design of [
      tankWith({ "neon-tetra": 20, "bronze-corydoras": 6, otocinclus: 6, "honey-gourami": 2 }),
      { ...defaultDesign(), status: "cycling" as const, startedAt: "2026-06-01", tests: [] },
      tankWith({ "cherry-shrimp": 15 }),
    ]) {
      const planned = jobs(design).filter((t) => t.id !== "setup-flush");
      expect(planned.length).toBe(stockingOrder(design, kb).length);
      expect(arrivals(design, 220)).toEqual(planned.map((t) => t.due));
      const last = forecast(design, kb, { days: 220 })[220];
      expect(last).toMatchObject({ phase: "running", stocked: 1 });
    }
  });

  test("a filter that waits for shrimp stays fed, and the water is changed the day before", () => {
    const design = tankWith({ "cherry-shrimp": 15 });
    const points = forecast(design, kb, { days: 200 });
    const first = points.findIndex((p) => p.stocked > 0);
    expect(points[first - 1].waterChanged).toBe(80);
    expect(points.slice(first - 10, first - 1).some((p) => p.dosed)).toBe(true);
    expect(points.slice(first - 1).some((p) => p.dosed)).toBe(false);
    for (const p of points.slice(first)) {
      expect(p.ammonia).toBeLessThan(CLEAR_PPM);
      expect(p.nitrite).toBeLessThan(CLEAR_PPM);
    }
    const [flush, animals] = jobs(design);
    expect(flush.title).toBe("Change 80% of the water the day before your first animals");
    expect(Date.parse(animals.due ?? "") - Date.parse(flush.due ?? "")).toBe(DAY_MS);
    const cycled = adviceFrom(points).find((a) => a.id === "cycled");
    expect(cycled?.text).toContain(`wait until around day ${first} to add animals`);
    expect(cycled?.action).toContain("keep adding ammonia");
  });

  test("say so when the forecast ends before the last animals arrive", () => {
    const design: TankDesign = { ...defaultDesign(), status: "planning" };
    const { arrivals: due } = forecast(design, kb, { days: 180 })[180];
    const ids = (days: number) => adviceFrom(forecast(design, kb, { days }));
    const short = ids(84);
    expect(short.find((a) => a.id === "not-stocked")).toMatchObject({
      day: 84,
      tone: "note",
      text: `This forecast ends on day 84, before your last animals arrive around day ${due?.last}`,
    });
    expect(short.map((a) => a.id)).not.toContain("stocked");
    const long = ids(180);
    expect(long.find((a) => a.id === "stocked")?.day).toBe(due?.last);
    expect(long.map((a) => a.id)).not.toContain("not-stocked");
    // Nothing is known about arrivals before the filter is ready, or without any animals.
    expect(ids(20).map((a) => a.id)).not.toContain("not-stocked");
    const empty = adviceFrom(forecast(tankWith({}), kb, { days: 84 })).map((a) => a.id);
    expect(empty).not.toContain("stocked");
    expect(empty).not.toContain("not-stocked");
  });

  test("a rise after a large late group is told next to the wanted one", () => {
    // Little waste for two months, then many times as much at once from fish that can't be split up.
    const cool = tankWith({ "ember-tetra": 8, otocinclus: 6, "electric-yellow-cichlid": 6 });
    const design: TankDesign = {
      ...cool,
      plantLevel: "none",
      water: { ...cool.water, tempC: 20 },
    };
    const points = forecast(design, kb, { days: 180 });
    const advice = adviceFrom(points);
    const rise = advice.find((a) => a.id === "nitrite-rise");
    expect(rise?.day).toBeGreaterThan(points[180].arrivals?.last ?? Infinity);
    expect(["warn", "stop"]).toContain(rise?.tone);
    expect(rise?.action).toMatch(/^Test every day/);
    expect(advice.find((a) => a.id === "nitrite-peak")?.tone).toBe("note");
    expect(advice.filter((a) => a.id === "nitrite-clear")).toHaveLength(1);
    expect(staysClear(design, kb)).toBe(false);
  });

  test("staysClear says what the forecast of a new tank shows", () => {
    const peak = (design: TankDesign): number =>
      Math.max(
        ...forecast({ ...design, status: "planning" }, kb, { days: 260 })
          .filter((p) => p.stocked > 0)
          .map((p) => Math.max(p.ammonia, p.nitrite)),
      );
    const many = tankWith({ "ember-tetra": 8, otocinclus: 6, "electric-yellow-cichlid": 6 });
    expect(peak(many)).toBeGreaterThan(CLEAR_PPM);
    expect(staysClear(many, kb)).toBe(false);
    const few = tankWith({ "neon-tetra": 20, "cherry-shrimp": 20 });
    expect(peak(few)).toBeLessThan(CLEAR_PPM);
    expect(staysClear(few, kb)).toBe(true);
    // The plan counts, whatever the tank is doing now.
    expect(staysClear({ ...many, status: "running" }, kb)).toBe(false);
    expect(staysClear(tankWith({}), kb)).toBe(true);
  });
});

describe("animals that started the filter", () => {
  const design = tankWith({
    "zebra-danio": 10,
    guppy: 6,
    "bronze-corydoras": 6,
    "cherry-shrimp": 10,
  });
  const inside: TankDesign = {
    ...design,
    livestock: design.livestock.map((l, i) => (i ? l : { ...l, addedAt: "2026-06-02" })),
  };
  const waste = (animals: TankDesign["livestock"]): number =>
    animals.reduce((sum, { speciesId, count }) => {
      const species = kb.speciesById.get(speciesId);
      return species ? sum + wasteEach(species) * count : sum;
    }, 0);

  test("are left out of the order, and the others wait two weeks", () => {
    const stages = stockingOrder(inside, kb);
    expect(stages.flatMap((s) => s.animals.map((a) => a.speciesId))).not.toContain("zebra-danio");
    expect(stages[0].week).toBe(2);
    expect(weekOf(stages, "cherry-shrimp")).toBeGreaterThanOrEqual(MATURE_WEEKS);
    for (const [i, { week }] of stages.entries())
      if (i) expect(week - stages[i - 1].week).toBeGreaterThanOrEqual(2);
    // The tank is not empty, so nothing asks for ammonia.
    for (const { why } of stages) expect(why).not.toMatch(/ammonia to the empty tank/);
  });

  test("are joined by the group that adds least when none is small enough", () => {
    const [first] = stockingOrder(inside, kb);
    const soon = design.livestock.filter((l) =>
      ["guppy", "bronze-corydoras"].includes(l.speciesId),
    );
    expect(waste(first.animals)).toBe(Math.min(...soon.map((l) => waste([l]))));
  });

  test("change nothing in a plan or a running tank", () => {
    for (const status of ["planning", "running"] as const)
      expect(stockingOrder({ ...inside, status }, kb)).toEqual(
        stockingOrder({ ...design, status }, kb),
      );
  });

  test("animalsPresent counts dated animals and finished groups", () => {
    expect(animalsPresent(design, kb)).toEqual([]);
    expect(animalsPresent(inside, kb)).toEqual([inside.livestock[0]]);
    expect(animalsPresent({ ...inside, status: "planning" }, kb)).toEqual([]);
    expect(animalsPresent({ ...design, status: "running" }, kb)).toHaveLength(4);
    const ticked = { ...design, tasksDone: { "setup-animals-1": "2026-07-10" } };
    expect(animalsPresent(ticked, kb)).toEqual(stockingOrder(design, kb)[0].animals);
  });
});

test("a handful of tiny fish does not start a filter for a heavy group that is as hardy", () => {
  // Ten small rasboras or tetras make a tenth of the waste of six corydoras.
  for (const [tiny, count] of [
    ["lambchop-rasbora", 10],
    ["ember-tetra", 10],
    ["neon-tetra", 8],
  ] as const) {
    const design: TankDesign = {
      ...tankWith({ [tiny]: count, "bronze-corydoras": 6 }),
      status: "planning",
      tank: { ...defaultDesign().tank, lengthCm: 60, widthCm: 30, heightCm: 36 },
      plants: [],
    };
    expect(stockingOrder(design, kb)[0].animals[0].speciesId, tiny).toBe("bronze-corydoras");
    expect(staysClear(design, kb), tiny).toBe(true);
  }
});

test("a few snails wait for the shrimp instead of starving the filter for months", () => {
  const few = {
    ...defaultDesign(),
    status: "planning" as const,
    livestock: [
      { speciesId: "cherry-shrimp", count: 10 },
      { speciesId: "nerite-snail", count: 1 },
    ],
  };
  const stages = stockingOrder(few, kb);
  expect(stages).toHaveLength(1);
  expect(stages[0].animals).toHaveLength(2);
});
