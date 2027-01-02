import { beforeAll, describe, expect, test } from "vite-plus/test";
import decor from "../../public/assets/decor/index.json";
import { SHOPPING_COPY } from "../copy/shopping";
import { createKb, loadKb } from "../data";
import type { Kb } from "../data";
import type { Product } from "../data/schema";
import { budget, kitFor, oneOffLines } from "./budget";
import { defaultDesign } from "./defaults";
import { DEFAULT_ANSWERS, recommend } from "./recommend";
import type { SetupAnswers } from "./recommend";
import { arrivalDay } from "./order";
import { filterReadyDay, schedule, stockingOrder } from "./schedule";
import { ownedAfter, shoppingList, shoppingText } from "./shopping";
import type { ShoppingItem, ShoppingList } from "./shopping";
import { WALSTAD_BED } from "./substrate";
import type { PlacedItem, Preferences, TankDesign } from "./types";
import { METRIC } from "./units";

const US: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };
const HOME = { roomTempC: 18, pricePerKwh: 0.186 };

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const itemsOf = ({ trips }: ShoppingList): ShoppingItem[] => trips.flatMap((t) => t.items);
const idsOf = (list: ShoppingList): string[] => itemsOf(list).map((i) => i.id);
const labelOf = (list: ShoppingList, id: string): string | undefined =>
  itemsOf(list).find((i) => i.id === id)?.label;

const piece = (kind: PlacedItem["kind"], asset: string, n = 1): PlacedItem[] =>
  Array.from({ length: n }, (_, i) => ({
    ...defaultDesign().scene.items[0],
    id: `${asset}-${i}`,
    kind,
    asset,
    scale: 1,
  }));

const planned = (over: Partial<TankDesign> = {}): TankDesign => ({
  ...defaultDesign(),
  status: "planning",
  ...over,
});
const best = (answers: Partial<SetupAnswers>): TankDesign =>
  recommend({ ...DEFAULT_ANSWERS, ...answers }, kb)[0].design;
/** A 20-gallon long tank with animals in several groups. */
const long = (): TankDesign =>
  best({
    size: { kind: "tank", lengthCm: 76.2, widthCm: 30.5, heightCm: 30.5 },
    invertebrates: ["shrimp"],
    budgetUsd: 800,
  });

/** Plans that differ in everything that changes what there is to buy. */
function plans(): Record<string, TankDesign> {
  const sample = planned();
  const { scene, equipment } = sample;
  const nano = best({
    size: { kind: "tank", lengthCm: 40.6, widthCm: 20.3, heightCm: 25.4 },
    budgetUsd: 2000,
  });
  return {
    sample,
    long: long(),
    nano,
    "decorated and bare": planned({
      plants: [],
      plantLevel: "none",
      scene: {
        ...scene,
        items: [
          ...piece("decor", "sunken-chest", 2),
          ...piece("decor", "ships-wheel"),
          ...piece("hardscape", "almond-leaves", 3),
          ...piece("hardscape", "slate-stack"),
          ...piece("hardscape", "dragon-a", 2),
          ...piece("hardscape", "a-stone-nobody-knows"),
        ],
      },
    }),
    "with gas": planned({ equipment: { ...equipment, co2: "injected", lightLevel: "high" } }),
    "on potting soil": planned({
      substrateId: WALSTAD_BED.id,
      scene: { ...scene, substrate: { ...scene.substrate, ...WALSTAD_BED, sculpt: [] } },
    }),
    "without a filter or a heater": planned({
      equipment: { ...equipment, filterType: "none", heater: false },
      livestock: [],
    }),
    "partly bought": planned({
      costs: {
        ...HOME,
        owned: ["tank", "plants/java-fern", "tools/net", "animal-cardinal-tetra/1", "first-food"],
      },
    }),
    "from before there were parts": planned({
      costs: { ...HOME, owned: ["plants", "tools", "hardscape", "substrate", "stand"] },
    }),
  };
}

describe("a planned tank", () => {
  test("has a list that adds up to the setup costs, whatever is in it", () => {
    for (const [name, design] of Object.entries(plans()))
      for (const prefs of [METRIC, US]) {
        const list = shoppingList(design, kb, prefs);
        const { setup } = budget(design, kb, { prefs });
        expect(list.low, name).toBeCloseTo(setup.low, 6);
        expect(list.high, name).toBeCloseTo(setup.high, 6);
        for (const trip of list.trips) {
          const left = trip.items.filter((i) => !i.owned);
          expect(trip.low, name).toBeCloseTo(
            left.reduce((sum, i) => sum + i.low, 0),
            6,
          );
        }
      }
  });

  test("names everything once, in plain words", () => {
    for (const [name, design] of Object.entries(plans())) {
      const list = shoppingList(design, kb, US);
      const ids = idsOf(list);
      expect(new Set(ids).size, name).toBe(ids.length);
      const lines = new Set(oneOffLines(design, kb).map((l) => l.id));
      for (const item of itemsOf(list)) {
        expect(lines, name).toContain(item.lineId);
        expect(`${item.label} ${item.detail ?? ""}`).not.toMatch(
          /undefined|NaN|[—–!]|\bcm\b|\bkg\b/,
        );
        expect(item.high).toBeGreaterThanOrEqual(item.low);
      }
    }
  });

  test("keeps animals and their food out of the first trip", () => {
    for (const [name, design] of Object.entries(plans())) {
      const [now, ...others] = shoppingList(design, kb, METRIC).trips;
      expect(now.id, name).toBe("now");
      expect(
        now.items.some((i) => /^(animal|first-food)/.test(i.lineId)),
        name,
      ).toBe(false);
      if (design.livestock.length) expect(others[0].id, name).toBe("ready");
    }
  });

  test("has everything that its jobs use, or says that it is owned", () => {
    /** What each job takes. A new job fails the test until somebody says what it needs. */
    const TAKES: Record<string, readonly string[]> = {
      "setup-fill": ["substrate", "conditioner", "tools/bucket"],
      "setup-run": [],
      "setup-ammonia": ["ammonia", "test-kit"],
      "setup-light": ["light"],
      "setup-flush": ["conditioner", "tools/vacuum", "tools/bucket"],
      "cycle-test": ["test-kit", "test-hardness"],
      "cycle-dose": ["ammonia", "test-kit"],
      "water-change": ["conditioner", "tools/vacuum"],
      check: ["tools/thermometer"],
      glass: ["tools/pad"],
      fertilise: ["first-fertiliser"],
      growth: [],
      trim: [],
      filter: ["filter", "tools/bucket"],
      equipment: [],
      "top-up": [],
      "root-tabs": ["root-tabs"],
      soil: ["substrate"],
      "co2-check": ["co2/drop-checker"],
      "co2-bottle": ["co2/system", "co2/drop-checker"],
      feed: [],
      "test-water": ["test-kit", "test-hardness"],
      vacuum: ["tools/vacuum"],
      minerals: ["test-hardness"],
    };
    for (const [name, design] of Object.entries(plans())) {
      const ids = new Set(
        itemsOf(shoppingList(design, kb, METRIC)).flatMap((i) => [i.id, i.lineId]),
      );
      for (const status of ["planning", "cycling", "running"] as const) {
        const tasks = schedule({ ...design, status, startedAt: "2026-06-01" }, kb);
        for (const { id } of tasks.filter((t) => !t.id.startsWith("setup-animals-"))) {
          expect(TAKES, `${name}: ${id}`).toHaveProperty([id]);
          for (const thing of TAKES[id]) expect(ids, `${name}: ${id}`).toContain(thing);
        }
      }
      if (design.equipment.heater) expect(ids, name).toContain("heater");
      if (design.equipment.filterType !== "none") expect(ids, name).toContain("filter");
      // Every animal comes with something to eat.
      if (design.livestock.length) expect(ids, name).toContain("first-food");
    }
  });

  test("follows the order and the days of the schedule", () => {
    const design = long();
    const order = stockingOrder(design, kb);
    const ready = filterReadyDay(design, kb) ?? NaN;
    const { trips } = shoppingList(design, kb, METRIC);
    expect(trips.map((t) => t.id)).toEqual([
      "now",
      ...order.map((_, i) => (i ? `later:${i + 1}` : "ready")),
    ]);
    trips.slice(1).forEach((trip, i) => {
      expect(trip.day).toBe(ready + arrivalDay(order[i]));
      const animals = trip.items.filter((item) => item.ref?.kind === "species");
      expect(animals.map((a) => a.ref?.id)).toEqual(
        expect.arrayContaining(order[i].animals.map((a) => a.speciesId)),
      );
      expect(animals).toHaveLength(order[i].animals.length);
    });
  });

  test("says when nobody can tell how long the filter takes", () => {
    const sample = planned();
    const cold = planned({
      equipment: { ...sample.equipment, filterType: "none" },
      water: { ...sample.water, tempC: 6 },
    });
    expect(filterReadyDay(cold, kb)).toBeNull();
    const [, ready, ...later] = shoppingList(cold, kb, METRIC).trips;
    expect(ready).toMatchObject({ id: "ready", dayUnsure: true });
    for (const { title } of later) expect(title).toMatch(/^\d+ weeks? after the first animals$/);
  });

  test("starts without ammonia where the soil gives it off", () => {
    const { sample, "on potting soil": soil } = plans();
    expect(idsOf(shoppingList(sample, kb, METRIC))).toContain("ammonia");
    expect(idsOf(shoppingList(soil, kb, METRIC))).not.toContain("ammonia");
    expect(labelOf(shoppingList(soil, kb, METRIC), "substrate/cap")).toMatch(
      /^Aquarium quartz sand, \d+ bags? of 10 kg$/,
    );
  });

  test("asks for things as a shop sells them, in the reader's units", () => {
    const { "decorated and bare": decorated, sample } = plans();
    const metric = shoppingList(decorated, kb, METRIC);
    expect(labelOf(metric, "hardscape/dragon-stone")).toMatch(
      /^Dragon stone, about [\d.]+ kg in 2 pieces$/,
    );
    expect(labelOf(shoppingList(decorated, kb, US), "hardscape/dragon-stone")).toMatch(/ lb in /);
    expect(labelOf(metric, "hardscape/indian-almond-leaves")).toBe("Indian almond leaves, 3 packs");
    expect(labelOf(metric, "ornaments/sunken-chest")).toBe("Treasure chest, 2");
    expect(labelOf(metric, "ornaments/ships-wheel")).toBe("Ship’s wheel");
    const list = shoppingList(sample, kb, METRIC);
    expect(labelOf(list, "plants/java-fern")).toBe("Java fern, 4 pots");
    expect(labelOf(list, "plants/rotala-rotundifolia")).toMatch(/, 3 bunches$/);
    expect(labelOf(list, "heater")).toMatch(/^(Heater, \d+ W|\d heaters, \d+ W each)$/);
    expect(labelOf(list, "substrate")).toMatch(/^ADA Aqua Soil Amazonia, \d bags of 9 L$/);
    expect(itemsOf(list).find((i) => i.id === "filter")?.detail).toMatch(/L per hour/);
  });
});

describe("what is ticked off", () => {
  const owning = (design: TankDesign, owned: string[]): TankDesign => ({
    ...design,
    costs: { ...HOME, owned },
  });

  test("comes off the list and off the budget by the same amount", () => {
    const { sample, "decorated and bare": decorated, "on potting soil": soil } = plans();
    const toPay = (design: TankDesign): number =>
      oneOffLines(design, kb).reduce((sum, l) => sum + (l.owned ? 0 : l.low), 0);
    for (const design of [sample, decorated, soil]) {
      const start = owning(design, []);
      for (const item of itemsOf(shoppingList(start, kb, METRIC))) {
        const after = owning(design, ownedAfter(start, kb, item.id, true));
        expect(toPay(start) - toPay(after), item.id).toBeCloseTo(item.low, 6);
        const ticked = itemsOf(shoppingList(after, kb, METRIC)).filter((i) => i.owned);
        expect(ticked.map((i) => i.id)).toEqual([item.id]);
        expect(ownedAfter(after, kb, item.id, false)).toEqual([]);
      }
    }
  }, 20_000);

  test("leaves nothing to pay once it is everything, also after one thing was taken back", () => {
    const design = planned();
    const all = idsOf(shoppingList(design, kb, METRIC)).reduce(
      (now, id) => owning(design, ownedAfter(now, kb, id, true)),
      design,
    );
    expect(shoppingList(all, kb, METRIC)).toMatchObject({ low: 0, high: 0 });
    expect(budget(all, kb).oneOff.every((l) => l.owned)).toBe(true);
    expect(shoppingText(shoppingList(all, kb, METRIC))).toBe("");
  });

  test("an old id of a whole line falls apart when one of its parts goes", () => {
    const old = owning(planned(), ["plants", "tank"]);
    const owned = ownedAfter(old, kb, "plants/java-fern", false);
    expect(owned).not.toContain("plants");
    expect(owned).toContain("tank");
    expect(owned).toContain("plants/anubias-barteri");
    const list = shoppingList(owning(old, owned), kb, METRIC);
    for (const item of itemsOf(list).filter((i) => i.lineId === "plants"))
      expect(item.owned).toBe(item.id !== "plants/java-fern");
  });

  test("a line names and prices only what is left of it", () => {
    const line = (owned: string[]) =>
      oneOffLines(owning(planned(), owned), kb).find((l) => l.id === "plants");
    const all = line([]);
    const left = line(["plants/java-fern"]);
    expect(all?.label).toBe("23 plants");
    expect(left?.label).toBe("19 plants");
    expect(left?.owned).toBe(false);
    expect(line(["plants"])).toMatchObject({ owned: true, label: "23 plants", low: all?.low });
  });

  test("stays within what a saved tank may hold", () => {
    const plants = kb.plants.slice(0, 80).map((p) => ({ plantId: p.id, count: 1 }));
    let design = owning(planned({ plants }), ["gone/long-ago"]);
    for (const { id } of itemsOf(shoppingList(design, kb, METRIC)))
      design = owning(design, ownedAfter(design, kb, id, true));
    expect(design.costs?.owned.length).toBeLessThanOrEqual(100);
    expect(shoppingList(design, kb, METRIC).low).toBe(0);
  });
});

describe("a tank that holds water", () => {
  const filled = (over: Partial<TankDesign>): TankDesign =>
    planned({ status: "cycling", startedAt: "2026-06-01", ...over });

  test("only waits for the animals that are not in it", () => {
    const design = filled({});
    const { trips } = shoppingList(design, kb, METRIC);
    expect(trips.map((t) => t.id)).not.toContain("now");
    expect(trips[0].id).toBe("ready");
    const done = filled({ tasksDone: { "setup-animals-1": "2026-07-10" } });
    const later = shoppingList(done, kb, METRIC);
    expect(later.trips[0].id).toBe("later:2");
    expect(idsOf(later)).not.toContain(trips[0].items[0].id);
  });

  test("needs nothing once it runs and nobody kept a record", () => {
    for (const owned of [undefined, ["tank", "stand"]])
      expect(
        shoppingList(
          filled({ status: "running", ...(owned && { costs: { ...HOME, owned } }) }),
          kb,
          METRIC,
        ).trips,
      ).toEqual([]);
  });

  test("names the equipment that a kept record lacks", () => {
    const design = filled({ status: "running" });
    const owned = oneOffLines(design, kb).map((l) => l.id);
    const grown = {
      ...design,
      costs: { ...HOME, owned },
      equipment: { ...design.equipment, airStone: true },
    };
    const list = shoppingList(grown, kb, METRIC);
    expect(idsOf(list)).toEqual(["air"]);
    expect(list.trips[0]).toMatchObject({ id: "now", title: "Still to buy" });
  });
});

describe("products that suit the tank", () => {
  const product = (id: string, over: Partial<Product>): Product => ({
    id,
    brand: "Brand",
    model: id,
    name: `Brand ${id}`,
    aliases: [],
    kind: "filter",
    summary: "A test fixture.",
    goodFor: "Tests.",
    watchOut: "Nothing.",
    priceUsd: [20, 30],
    sources: [{ title: "Test fixture", url: "https://example.com" }],
    checked: "2027-01",
    confidence: "high",
    ...over,
  });
  const shop = (...products: Product[]): Kb => createKb({ ...kb, products });
  const found = (design: TankDesign, library: Kb, id: string) =>
    itemsOf(shoppingList(design, library, METRIC)).find((i) => i.id === id)?.products;

  test("are none while the library has none", () => {
    for (const item of itemsOf(shoppingList(planned(), kb.products.length ? shop() : kb, METRIC)))
      expect(item.products).toEqual([]);
  });

  test("filters by the flow on the box against what the tank needs, closest first", () => {
    const design = planned();
    const litres = 182;
    const canister = { equipmentId: "canister-filter-medium" };
    const library = shop(
      product("weak", { ...canister, ratedLph: litres * 2 }),
      product("a-little-strong", { ...canister, ratedLph: litres * 7.5 }),
      product("right", { ...canister, ratedLph: litres * 6 }),
      product("fierce", { ...canister, ratedLph: litres * 20 }),
      product("other-type", { equipmentId: "hang-on-back-filter-medium", ratedLph: litres * 6 }),
    );
    expect(found(design, library, "filter")).toEqual(["right", "a-little-strong"]);
  });

  test("heaters by their power, lights by their length and bottles by what they can harm", () => {
    const design = planned();
    const eachW = Number(
      /(\d+) W/.exec(labelOf(shoppingList(design, kb, METRIC), "heater") ?? "")?.[1],
    );
    const mid = { kind: "light", equipmentId: "light-planted-mid" } as const;
    const bottle = { kind: "fertiliser", equipmentId: "fertiliser-all-in-one" } as const;
    const library = shop(
      product("too-weak", { kind: "heater", watts: eachW / 2 }),
      product("heater", { kind: "heater", watts: eachW }),
      product("too-strong", { kind: "heater", watts: eachW * 2 }),
      product("lamp-90", { ...mid, sizeCm: [88, 8, 3] }),
      product("lamp-120", { ...mid, sizeCm: [120, 8, 3] }),
      product("lamp-60", { ...mid, sizeCm: [60, 8, 3] }),
      product("dear", { ...bottle, priceUsd: [40, 50] }),
      product("cheap", { ...bottle, priceUsd: [10, 12] }),
      product("copper", { ...bottle, priceUsd: [1, 2], risks: ["shrimp"] }),
      product("salt", { kind: "water-additive", active: ["Ammonium chloride"] }),
      product("binder", { kind: "conditioner", active: ["Binds ammonia"] }),
    );
    expect(found(design, library, "heater")).toEqual(["heater"]);
    expect(found(design, library, "light")).toEqual(["lamp-90", "lamp-60"]);
    expect(found(design, library, "first-fertiliser")).toEqual(["cheap", "dear"]);
    expect(found(design, library, "ammonia")).toEqual(["salt"]);
  });

  test("sponge filters and kits by the tanks that the maker names, the snuggest first", () => {
    const small = best({
      size: { kind: "tank", lengthCm: 40.6, widthCm: 20.3, heightCm: 25.4 },
      budgetUsd: 2000,
    });
    expect(small.equipment.filterType).toBe("sponge");
    const sponge = { equipmentId: "sponge-filter" } as const;
    const nano = { kind: "kit", equipmentId: "tank-kit-nano" } as const;
    const library = shop(
      product("for-giants", { ...sponge, makerTankL: [1, 470] }),
      product("for-nanos", { ...sponge, makerTankL: [1, 40] }),
      product("for-bowls", { ...sponge, makerTankL: [1, 8] }),
      product("kit-5", { ...nano, makerTankL: [18.9, 18.9] }),
      product("kit-3", { ...nano, makerTankL: [11, 11] }),
    );
    expect(found(small, library, "filter")).toEqual(["for-nanos", "for-giants"]);
    const kit = kitFor(small, library, []);
    expect(found({ ...small, ...kit?.patch }, library, "kit")).toEqual(["kit-5"]);
  });

  test("ornaments by the piece they look like, and never more than four", () => {
    const design = plans()["decorated and bare"];
    const chests = Array.from({ length: 6 }, (_, i) =>
      product(`chest-${i}`, {
        kind: "ornament",
        asset: "sunken-chest",
        materialId: "resin-ornament",
      }),
    );
    const library = shop(...chests, product("wheel", { kind: "ornament", asset: "ships-wheel" }));
    expect(found(design, library, "ornaments/sunken-chest")).toHaveLength(4);
    expect(found(design, library, "ornaments/ships-wheel")).toEqual(["wheel"]);
  });
});

test("as text, every line has a box, and what is owned is left out", () => {
  const design = planned({ costs: { ...HOME, owned: ["tank"] } });
  const list = shoppingList(design, kb, US);
  const text = shoppingText(list);
  const boxes = text.split("\n").filter((line) => line.startsWith("[ ] "));
  expect(boxes).toHaveLength(itemsOf(list).length - 1);
  expect(text).not.toContain(labelOf(list, "tank"));
  expect(text).toMatch(/Left to pay: \$[\d,]+ to \$[\d,]+$/);
});

test("a plan that is bought as a kit has one box in place of its parts", () => {
  const small = best({
    size: { kind: "tank", lengthCm: 40.6, widthCm: 20.3, heightCm: 25.4 },
    budgetUsd: 2000,
  });
  const kit = kitFor(small, kb, []);
  if (!kit) throw new Error("No kit for a 5.5-gallon tank");
  const design = { ...small, ...kit.patch };
  const list = shoppingList(design, kb, US);
  const ids = idsOf(list);
  expect(ids).toContain("kit");
  for (const id of ["tank", "lid", "filter", "light"]) expect(ids).not.toContain(id);
  expect(labelOf(list, "kit")).toBe("Starter kit, 5.5 gallons");
  expect(list.low).toBeCloseTo(budget(design, kb, { prefs: US }).setup.low, 6);
});

test("an ornament has the same name on the list and in the tray", () => {
  for (const { id, name } of decor)
    expect(SHOPPING_COPY.ornament(id, 1)).toBe(name.replaceAll("'", "’"));
});

test("what was just ticked keeps its row in a tank that holds water", () => {
  const id = "tools/thermometer";
  const owned = idsOf(shoppingList(planned(), kb, METRIC)).filter((other) => other !== id);
  const owning = (design: TankDesign, ids: string[]) => ({
    ...design,
    costs: { ...HOME, owned: ids },
  });
  const cycling = owning({ ...planned(), status: "cycling" }, owned);
  const before = shoppingList(cycling, kb, METRIC);
  const ticked = owning(cycling, ownedAfter(cycling, kb, id, true));
  expect(idsOf(before)).toContain(id);
  expect(idsOf(shoppingList(ticked, kb, METRIC))).not.toContain(id);
  const after = shoppingList(ticked, kb, METRIC, new Set([id]));
  expect(idsOf(after)).toEqual(idsOf(before));
  expect(after.high).toBeLessThan(before.high);
});
