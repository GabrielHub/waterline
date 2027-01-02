import { describe, expect, test } from "vite-plus/test";
import { BUDGET_COPY } from "../copy/budget";
import { createKb, emptyKbData } from "../data/kb";
import { budget, equipmentFor, heaterAverageWatts } from "./budget";
import type { BudgetLine, BudgetOptions, BudgetResult } from "./budget";
import { heaterSize } from "./calculators";
import { equipment, fixtureKb, material, runningTank } from "./planning.fixtures";
import { pieceOf } from "./pieces";
import { CAP_ID, DIRT_ID, WALSTAD_BED } from "./substrate";
import type { PlacedItem, TankDesign } from "./types";

const kb = fixtureKb();
const cost = (over: Partial<TankDesign> = {}, options: BudgetOptions = {}): BudgetResult =>
  budget(runningTank(over), kb, options);
const line = (lines: BudgetLine[], id: string): BudgetLine => {
  const found = lines.find((l) => l.id === id);
  if (!found) throw new Error(`No line ${id}`);
  return found;
};
const goals = (budgetUsd: number, monthlyUsd = 30): Partial<TankDesign> => ({
  goals: { ...runningTank().goals, budgetUsd, monthlyUsd },
});

describe("one-off cost", () => {
  test("covers tank, equipment, scape, plants, animals and care, low to high", () => {
    const { oneOff, setup } = cost();
    const ids = oneOff.map((l) => l.id);
    for (const id of ["tank", "stand", "filter", "heater", "light", "substrate", "plants"])
      expect(ids).toContain(id);
    expect(ids).toContain("animal-cardinal-tetra");
    for (const l of [...oneOff, ...cost().monthly]) {
      expect(l.low).toBeGreaterThanOrEqual(0);
      expect(l.high).toBeGreaterThanOrEqual(l.low);
      expect(l.label).not.toMatch(/undefined|NaN/);
    }
    expect(setup.low).toBeCloseTo(
      oneOff.reduce((a, l) => a + l.low, 0),
      5,
    );
    expect(setup.mid).toBeGreaterThan(setup.low);
    expect(setup.mid).toBeLessThan(setup.high);
  });

  test("prices animals from the library, times their number", () => {
    const species = kb.speciesById.get("cardinal-tetra");
    const row = line(cost().oneOff, "animal-cardinal-tetra");
    expect(row.low).toBeCloseTo((species?.priceUsd[0] ?? 0) * 20, 5);
    expect(row.basis).toBe("listed");
  });

  test("counts the heaters that the heater tool asks for", () => {
    const { tank, water } = runningTank();
    for (const roomTempC of [12, 18, 22]) {
      const size = heaterSize({ ...tank, targetC: water.tempC, roomC: roomTempC });
      const row = line(cost({}, { roomTempC }).oneOff, "heater");
      expect(row.label).toBe(BUDGET_COPY.lines.heater(size?.count ?? 0, size?.eachW ?? 0));
    }
  });

  test("leaves out what the user owns", () => {
    const all = cost();
    const kept = cost({}, { owned: ["tank", "stand"] });
    const saved = line(all.oneOff, "tank").low + line(all.oneOff, "stand").low;
    expect(all.setup.low - kept.setup.low).toBeCloseTo(saved, 5);
    expect(line(kept.oneOff, "tank").owned).toBe(true);
  });

  test("prices both layers as one purchase and preserves a dirted tank’s plants on a tight budget", () => {
    const soil = material(DIRT_ID, {
      nutrientRich: true,
      densityKgPerL: 0.5,
      priceUsdPerKg: [3, 5],
    });
    const cap = material(CAP_ID, { densityKgPerL: 1.5, priceUsdPerKg: [1, 2] });
    const sand = material("pool-filter-sand", { priceUsdPerKg: [0.1, 0.2] });
    const materialsById = new Map(kb.materialsById);
    for (const m of [soil, cap, sand]) materialsById.set(m.id, m);
    const design = runningTank({ ...goals(100), substrateId: DIRT_ID, livestock: [] });
    design.scene.substrate = { asset: "natural-sand", frontCm: 4, backCm: 4, sculpt: [] };
    const all = budget(design, { ...kb, materialsById });
    const bed = line(all.oneOff, "substrate");
    // The 90 × 45 cm floor takes 8.1 L of soil and the same volume of denser sand: one bag of 9 L and two of 10 kg.
    expect(bed.low).toBeCloseTo(9 * 0.5 * 3 + 20 * 1);
    expect(bed.high).toBeCloseTo(9 * 0.5 * 5 + 20 * 2);
    const kept = budget(design, { ...kb, materialsById }, { owned: ["substrate"] });
    expect(all.setup.mid - kept.setup.mid).toBeCloseTo((bed.low + bed.high) / 2);
    expect(all.monthly.some((l) => l.id === "fertiliser")).toBe(false);
    expect(all.swaps.some((s) => s.id === "sand" || s.id === "fewer-plants")).toBe(false);
  });

  test("pays for whole bags, and sand from a hardware shop comes in large ones", () => {
    const us = { volume: "gal", length: "in", temp: "F", currency: "USD" } as const;
    const sand = material("pool-filter-sand", { densityKgPerL: 1.5, priceUsdPerKg: [0.6, 1.4] });
    const library = { ...kb, materialsById: new Map([...kb.materialsById, [sand.id, sand]]) };
    const design = runningTank({ substrateId: sand.id });
    const tank = { ...design.tank, lengthCm: 50.8, widthCm: 25.4, heightCm: 30.5 };
    const bed = (prefs?: BudgetOptions["prefs"]) =>
      line(budget({ ...design, tank }, library, { prefs }).oneOff, "substrate");
    expect(bed().low).toBeCloseTo(25 * 0.6);
    expect(bed(us).high).toBeCloseTo(50 * 0.4536 * 1.4, 1);
  });

  test("still gives an estimate when the library is empty", () => {
    const { setup, running, oneOff } = budget(runningTank(), createKb(emptyKbData()));
    expect(setup.mid).toBeGreaterThan(200);
    expect(running.mid).toBeGreaterThan(3);
    expect(line(oneOff, "tank").basis).toBe("estimate");
  });

  test("spreads the animals over the weeks they are added", () => {
    const { stages, oneOff } = cost();
    const animals = oneOff.filter((l) => l.group === "animals");
    expect(stages.reduce((a, s) => a + s.low, 0)).toBeCloseTo(
      animals.reduce((a, l) => a + l.low, 0),
      5,
    );
    expect(stages.length).toBeGreaterThan(1);
  });
});

describe("what is easily forgotten", () => {
  const stock = [
    material("dragon-stone", { type: "rock", priceUsdPerKg: [5, 9] }),
    material("indian-almond-leaves", { type: "botanical" }),
    material("resin-ornament", { type: "decor-material" }),
  ];
  const library = createKb({
    ...fixtureKb(),
    materials: [...kb.materials, ...stock],
    equipment: [...kb.equipment, equipment("food-flakes", "food")],
  });
  const placed = (kind: PlacedItem["kind"], asset: string, n: number): PlacedItem[] =>
    Array.from({ length: n }, (_, i) => ({
      ...runningTank().scene.items[0],
      id: `${asset}-${i}`,
      kind,
      asset,
      scale: 1,
    }));
  const withItems = (...items: PlacedItem[]): BudgetLine[] =>
    budget(runningTank({ scene: { ...runningTank().scene, items } }), library).oneOff;
  const fishless: Partial<TankDesign> = { status: "planning", tests: [], tasksDone: {} };

  test("ornaments have a line of their own, with a price for each", () => {
    const row = line(withItems(...placed("decor", "sunken-chest", 2)), "ornaments");
    expect(row.parts?.map((p) => p.id)).toEqual(["ornaments/sunken-chest"]);
    expect([row.low, row.high]).toEqual(pieceOf("sunken-chest")?.priceUsd?.map((usd) => usd * 2));
    expect(withItems().map((l) => l.id)).not.toContain("ornaments");
  });

  test("stone is weighed by the piece, and leaves are bought by the pack", () => {
    const row = line(
      withItems(...placed("hardscape", "dragon-a", 2), ...placed("hardscape", "almond-leaves", 3)),
      "hardscape",
    );
    const [leaves, stone] = ["indian-almond-leaves", "dragon-stone"].map((id) =>
      row.parts?.find((p) => p.id === `hardscape/${id}`),
    );
    expect([leaves?.low, leaves?.high]).toEqual(
      pieceOf("almond-leaves")?.priceUsd?.map((usd) => usd * 3),
    );
    expect(stone?.low).toBeGreaterThan(0);
    expect((stone?.high ?? 0) / (stone?.low ?? 1)).toBeCloseTo(9 / 5, 5);
    expect(row.low).toBeCloseTo((leaves?.low ?? 0) + (stone?.low ?? 0), 6);
  });

  test("ammonia is only for a filter that starts without animals and without rich soil", () => {
    const ids = (over: Partial<TankDesign>): string[] =>
      cost({ ...fishless, ...over }).oneOff.map((l) => l.id);
    expect(ids({ substrateId: "natural-sand" })).toContain("ammonia");
    const { scene } = runningTank();
    const soil = { ...scene, substrate: { ...scene.substrate, ...WALSTAD_BED, sculpt: [] } };
    expect(ids({ substrateId: DIRT_ID, scene: soil })).not.toContain("ammonia");
  });

  test("the first food suits every animal, and there is none without animals", () => {
    const { oneOff } = budget(runningTank(), library);
    expect(line(oneOff, "first-food").parts?.length).toBeGreaterThan(0);
    expect(budget(runningTank({ livestock: [] }), library).oneOff.map((l) => l.id)).not.toContain(
      "first-food",
    );
  });

  test("fertiliser and root tabs are for plants, tabs only for those that feed through their roots", () => {
    const ids = (plants: TankDesign["plants"]): string[] =>
      cost({ substrateId: "natural-sand", plants }).oneOff.map((l) => l.id);
    expect(cost({ plants: [], plantLevel: "none" }).oneOff.map((l) => l.id)).not.toContain(
      "first-fertiliser",
    );
    expect(ids([{ plantId: "java-fern", count: 3 }])).toContain("first-fertiliser");
    expect(ids([{ plantId: "java-fern", count: 3 }])).not.toContain("root-tabs");
    expect(ids([{ plantId: "amazon-sword", count: 3 }])).toContain("root-tabs");
  });

  test("the first pack is in the setup costs, and the months only count the refills", () => {
    const { oneOff, monthly } = cost();
    const ids = new Set(oneOff.map((l) => l.id));
    for (const { id } of monthly) expect(ids.has(id), id).toBe(false);
    for (const id of ["food", "fertiliser"])
      expect(line(monthly, id).detail).toMatch(/^From the second .* on\.$|first/i);
  });

  test("an owned part comes off its line, and an id of the whole line still means all of it", () => {
    const all = line(cost().oneOff, "tools");
    const [net] = all.parts?.filter((p) => p.id === "tools/net") ?? [];
    const without = line(cost({}, { owned: ["tools/net"] }).oneOff, "tools");
    expect(all.low - without.low).toBeCloseTo(net.low, 6);
    expect(without.owned).toBe(false);
    const whole = cost({}, { owned: ["tools"] });
    expect(line(whole.oneOff, "tools").owned).toBe(true);
    expect(cost().setup.low - whole.setup.low).toBeCloseTo(all.low, 6);
  });
});

describe("a starter kit", () => {
  /** 91 by 46 by 51 cm, sold with a hood, a filter and a light. */
  const kit = equipment("tank-kit-208", "tank", {
    forTankL: [165, 195],
    priceUsd: [150, 200],
    watts: [20, 30],
  });
  const withKit = (over: Partial<typeof kit> = {}) =>
    createKb({ ...fixtureKb(), equipment: [...kb.equipment, { ...kit, ...over }] });
  const low: Partial<TankDesign> = {
    ...goals(400),
    equipment: { ...runningTank().equipment, lightLevel: "low", co2: "none" },
    plants: [{ plantId: "java-fern", count: 4 }],
  };
  const swapIn = (library: typeof kb, over: Partial<TankDesign> = {}) =>
    budget(runningTank({ status: "planning", ...low, ...over }), library, { kits: true });

  test("takes the place of the tank, lid, filter and light, and saves what it says", () => {
    const library = withKit();
    const before = swapIn(library);
    const swap = before.swaps.find((s) => s.id === "kit");
    if (!swap) throw new Error("No kit offered");
    expect(swap.patch.costs?.kit).toBe("tank-kit-208");
    const after = budget(
      { ...runningTank({ status: "planning", ...low }), ...swap.patch },
      library,
      {
        kits: true,
      },
    );
    const ids = after.oneOff.map((l) => l.id);
    expect(ids).toContain("kit");
    for (const id of ["tank", "lid", "filter", "light"]) expect(ids).not.toContain(id);
    // Its few watts cannot be a heater too.
    expect(ids).toContain("heater");
    expect(after.setup.mid).toBeLessThan(before.setup.mid);
    expect(after.swaps.map((s) => s.id)).not.toContain("kit");
  });

  test("holds the heater when its watts are enough for one", () => {
    const library = withKit({ watts: [330, 380] });
    const swap = swapIn(library).swaps.find((s) => s.id === "kit");
    const after = budget(
      { ...runningTank({ status: "planning", ...low }), ...swap?.patch },
      library,
    );
    expect(after.oneOff.map((l) => l.id)).not.toContain("heater");
  });

  test("is not offered for plants that need more light, for a tank that is there, or unasked", () => {
    const library = withKit();
    const offered = (result: BudgetResult): boolean => result.swaps.some((s) => s.id === "kit");
    expect(offered(swapIn(library))).toBe(true);
    const bright = kb.plants.find((p) => p.light === "high")?.id ?? "";
    expect(offered(swapIn(library, { plants: [{ plantId: bright, count: 3 }] }))).toBe(false);
    expect(offered(swapIn(library, { status: "running" }))).toBe(false);
    expect(offered(budget(runningTank({ status: "planning", ...low }), library))).toBe(false);
    // A record for many sizes says nothing about the size of the box.
    expect(offered(swapIn(withKit({ forTankL: [40, 195] })))).toBe(false);
  });
});

describe("monthly cost", () => {
  test("electricity follows the price per kWh, 0.186 unless told otherwise", () => {
    const at = (pricePerKwh?: number): BudgetLine =>
      line(cost({}, pricePerKwh === undefined ? {} : { pricePerKwh }).monthly, "electricity");
    expect(at(0.372).high).toBeCloseTo(at().high * 2, 5);
    expect(at(0.186).low).toBeCloseTo(at().low, 5);
    expect(at().detail).toMatch(/ at \$0\.186 per kWh/);
    expect(at(0.2).detail).toMatch(/ at \$0\.20 per kWh/);
  });

  test("is the same figure with the costs that Plan starts from as without any", () => {
    const { running } = cost({ costs: { owned: [], roomTempC: 18, pricePerKwh: 0.186 } });
    expect(running.mid).toBeCloseTo(cost().running.mid, 5);
  });

  test("a 90 cm heated tank uses a plausible amount of power", () => {
    const { kwhPerMonth } = cost();
    expect(kwhPerMonth).toBeGreaterThan(15);
    expect(kwhPerMonth).toBeLessThan(110);
  });

  test("the water line gives the size of each change and the month's total", () => {
    expect(line(cost().monthly, "water").detail).toMatch(
      /^Changing \d+% of the water \(\d+ L\) (every|twice) .* uses about \d+ L a month\.$/,
    );
  });

  test("heating follows the room, the lid and the thermostat", () => {
    const open = runningTank({ tank: { ...runningTank().tank, lid: false } });
    const shut = runningTank({ tank: { ...runningTank().tank, lid: true } });
    expect(heaterAverageWatts(open, 18)).toBeGreaterThan(heaterAverageWatts(open, 22));
    expect(heaterAverageWatts(shut)).toBeLessThan(heaterAverageWatts(open));
    expect(heaterAverageWatts(open, 30)).toBe(0);
    const { equipment } = open;
    expect(heaterAverageWatts({ ...open, equipment: { ...equipment, heater: false } }, 15)).toBe(0);
  });
});

describe("over budget", () => {
  test("a design within its limit has nothing to flag", () => {
    const { setup, drivers } = cost(goals(5000));
    expect(setup.over).toBe(0);
    expect(drivers).toEqual([]);
  });

  test("names what drives the cost and offers swaps that save what they say", () => {
    const { setup, drivers, swaps, oneOff } = cost(goals(400));
    expect(setup.over).toBeCloseTo(setup.mid - 400, 5);
    expect(drivers).toHaveLength(3);
    const dearest = [...oneOff].sort((a, b) => b.low + b.high - a.low - a.high)[0];
    expect(drivers[0].id).toBe(dearest.id);
    expect(swaps.length).toBeGreaterThan(0);
    for (const swap of swaps) {
      const after = budget({ ...runningTank(goals(400)), ...swap.patch }, kb);
      expect(setup.mid - after.setup.mid).toBeCloseTo(swap.saves, -1);
    }
  });

  test("puts the smallest swap that closes the gap first", () => {
    const { setup } = cost(goals(5000));
    const { swaps } = cost(goals(setup.mid - 20));
    expect(swaps[0].saves).toBeGreaterThanOrEqual(20);
    for (const s of swaps.filter((x) => x.saves >= 20))
      expect(s.saves).toBeGreaterThanOrEqual(swaps[0].saves);
  });

  test("a plain steel stand costs less than a cabinet, and is offered once", () => {
    const framed = { ...goals(400), tank: { ...runningTank().tank, frame: "black" as const } };
    const { swaps, oneOff } = cost(framed);
    const plain = swaps.find((s) => s.id === "stand");
    const { low, high } = oneOff.find((l) => l.id === "stand") ?? { low: 0, high: 0 };
    expect(plain?.saves).toBeCloseTo((high - low) / 4, -1);
    const after = cost({ ...framed, ...plain?.patch });
    expect(after.oneOff.find((l) => l.id === "stand")).toMatchObject({ low });
    expect(after.swaps.some((s) => s.id === "stand")).toBe(false);
    expect(cost(goals(400)).swaps.some((s) => s.id === "stand")).toBe(false);
  });

  test("half of the plants can wait, but never all of them", () => {
    const [{ id }, { id: other }] = kb.plants;
    const plants = [
      { plantId: id, count: 6 },
      { plantId: other, count: 4 },
    ];
    const start = cost({ ...goals(400), plants }).swaps.find((s) => s.id === "fewer-plants");
    expect(start?.title).toBe("Start with 5 plants");
    expect(start?.patch.plants?.reduce((n, p) => n + p.count, 0)).toBe(5);
    const few = [{ plantId: id, count: 3 }];
    expect(cost({ ...goals(400), plants: few }).swaps.map((s) => s.id)).not.toContain(
      "fewer-plants",
    );
  });

  describe("a smaller filter", () => {
    const swap = (over: Partial<TankDesign>) =>
      cost({ ...goals(400), ...over }).swaps.find((s) => s.id === "filter");
    const { equipment } = runningTank();
    const canister = { equipment: { ...equipment, filterType: "canister" as const } };

    test("is offered while the animals keep a margin, as the plain version of its type", () => {
      const found = swap({ ...canister, livestock: [{ speciesId: "cardinal-tetra", count: 10 }] });
      expect(found?.patch.equipment).toMatchObject({
        filterType: "hob",
        filterStrength: "standard",
      });
    });

    test("is not offered when the waste load needs the larger one", () => {
      expect(
        swap({ ...canister, livestock: [{ speciesId: "cardinal-tetra", count: 110 }] }),
      ).toBeUndefined();
    });
  });

  test("does not talk about plants in a tank without any", () => {
    const { equipment } = runningTank();
    const words = (over: Partial<TankDesign>) =>
      cost({
        ...goals(400),
        equipment: { ...equipment, co2: "injected", lightLevel: "high" },
        ...over,
      }).swaps;
    const bare = words({ plantLevel: "none", plants: [] });
    expect(bare.find((s) => s.id === "no-co2")?.why).toBe("Your tank has no plants to use it.");
    // Planted, but nobody has said with what.
    expect(
      words({ plantLevel: "heavy", plants: [] }).find((s) => s.id === "no-co2"),
    ).toBeUndefined();
    const light = cost({
      ...goals(400),
      plantLevel: "none",
      plants: [],
      equipment: { ...equipment, co2: "none", lightLevel: "high" },
    }).swaps.find((s) => s.id === "light");
    expect(light?.why).toMatch(/^Without plants/);
  });

  test("mentions root tabs only for plants that feed through their roots", () => {
    const natural = kb.materialsById.get("natural-sand");
    if (!natural) throw new Error("no sand");
    const sandy = {
      ...kb,
      materialsById: new Map([
        ...kb.materialsById,
        ["pool-filter-sand", { ...natural, id: "pool-filter-sand", priceUsdPerKg: [0.6, 1.4] }],
      ]) as typeof kb.materialsById,
    };
    const title = (plants: TankDesign["plants"], plantLevel: TankDesign["plantLevel"]) =>
      budget(
        runningTank({ ...goals(400), substrateId: "aqua-soil", plants, plantLevel }),
        sandy,
      ).swaps.find((s) => s.id === "sand")?.title;
    expect(title([], "none")).toBe("Use pool filter sand");
    expect(title([{ plantId: "java-fern", count: 3 }], "light")).toBe("Use pool filter sand");
    expect(title([{ plantId: "amazon-sword", count: 3 }], "light")).toMatch(/root tabs/);
  });

  test("a smaller group says what it is compared with", () => {
    const fewer = cost(goals(400)).swaps.find((s) => s.id === "fewer");
    expect(fewer?.why).toMatch(/^Of the groups that can start smaller.* is still a full group/);
  });

  test("a rimless tank can become a framed one", () => {
    const framed = cost(goals(400)).swaps.find((s) => s.id === "framed");
    expect(framed?.patch.tank).toMatchObject({ frame: "black", lengthCm: 90 });
  });
});

describe("choosing equipment", () => {
  test("takes the row whose range holds the tank, and none when all are far off", () => {
    expect(equipmentFor(kb, "tank", 180, /glass/)?.id).toBe("tank-glass-150-210");
    expect(equipmentFor(kb, "tank", 90, /glass/)?.id).toBe("tank-glass-76-110");
    expect(equipmentFor(kb, "tank", 2000, /glass/)).toBeUndefined();
  });
});
