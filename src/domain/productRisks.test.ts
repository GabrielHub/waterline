import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb, Product, Species } from "../data";
import { PRODUCT_RISKS } from "../data/schema";
import { isForTank, productFit } from "./productFit";
import {
  animalsIn,
  gentlestFirst,
  harmsOf,
  isUnread,
  toldBeside,
  unlistedIn,
  unprovenFor,
  worstOf,
} from "./productRisks";
import type { Risk } from "./productRisks";
import { medicine, stocked } from "./products.fixtures";
import type { TankDesign } from "./types";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const get = (id: string): Product => kb.productsById.get(id) ?? medicine([]);
const named = (product: Product, design: TankDesign): string[] =>
  animalsIn(harmsOf(product, design, kb)).map((s: Species) => s.id);

describe("whom a medicine may harm", () => {
  it.each([
    ["shrimp", ["cherry-shrimp"], ["neon-tetra", "nerite-snail"]],
    ["snails", ["nerite-snail"], ["neon-tetra", "cherry-shrimp"]],
    [
      "scaleless-fish",
      ["bronze-corydoras", "kuhli-loach", "otocinclus"],
      ["neon-tetra", "cherry-shrimp"],
    ],
    ["labyrinth-fish", ["betta", "honey-gourami"], ["neon-tetra", "bronze-corydoras"]],
  ] as const)("finds the animals that “%s” is about, and no others", (risk, at, safe) => {
    for (const id of [...at, ...safe]) expect(kb.speciesById.has(id), id).toBe(true);
    expect(named(medicine([risk]), stocked(...at, ...safe))).toEqual(at);
    expect(named(medicine([risk]), stocked(...safe))).toEqual([]);
  });

  it("names crabs and crayfish with the shrimp, and clams with the snails", () => {
    const of = (kind: Species["kind"]): string => kb.species.find((s) => s.kind === kind)?.id ?? "";
    expect(named(medicine(["shrimp"]), stocked(of("crab"), of("crayfish")))).toHaveLength(2);
    expect(named(medicine(["snails"]), stocked(of("clam")))).toHaveLength(1);
  });

  it("names the plants", () => {
    const planted = {
      ...stocked("neon-tetra"),
      plants: [{ plantId: kb.plants[0].id, count: 1 }],
    };
    const [harm] = harmsOf(medicine(["plants"]), planted, kb);
    expect(harm).toMatchObject({ risk: "plants", level: "maybe", plants: [kb.plants[0]] });
    expect(worstOf(harmsOf(medicine(["plants"]), stocked(), kb))).toBe("info");
  });

  it("says something about every kind of warning", () => {
    const design = stocked("neon-tetra");
    const told = harmsOf(medicine([...PRODUCT_RISKS]), design, kb).map((h) => h.risk);
    expect(told.toSorted()).toEqual([...PRODUCT_RISKS].toSorted());
    const levels = new Map(
      harmsOf(medicine([...PRODUCT_RISKS]), design, kb).map((h) => [h.risk, h.level]),
    );
    expect(levels.get("filter-bacteria")).toBe("maybe");
    expect(levels.get("lowers-oxygen")).toBe("maybe");
    expect(levels.get("stains-silicone")).toBe("info");
  });

  it("knows salt by what is in it", () => {
    const salt = medicine([], { active: ["sodium chloride"] });
    const risks = harmsOf(salt, stocked("bronze-corydoras"), kb).map((h): Risk => h.risk);
    expect(risks).toEqual(["salt"]);
    // Ask advises against salt here, so the library and its products do too.
    expect(harmsOf(salt, stocked("bronze-corydoras"), kb)[0].level).toBe("no");
    expect(named(salt, stocked("bronze-corydoras", "cherry-shrimp"))).toHaveLength(2);
  });

  it("puts what kills before what takes care", () => {
    const harms = harmsOf(
      medicine(["filter-bacteria", "snails", "shrimp"]),
      stocked("cherry-shrimp"),
      kb,
    );
    expect(harms.map((h) => h.risk)).toEqual(["shrimp", "filter-bacteria", "snails"]);
  });

  it("never calls silence safe", () => {
    const silent = medicine(undefined);
    const design = stocked("cherry-shrimp", "neon-tetra");
    expect(unlistedIn(silent)).toContain("shrimp");
    expect(unprovenFor(harmsOf(silent, design, kb), design, kb).map((s) => s.id)).toEqual([
      "cherry-shrimp",
    ]);
    expect(productFit(silent, design, kb)).toBeNull();
    expect(isForTank(silent, design, kb)).toBe(false);
  });

  it("reads the text where a tag is missing", () => {
    const told = medicine([], { watchOut: "Move shrimp out first." });
    const harms = harmsOf(told, stocked("cherry-shrimp"), kb);
    expect(harms[0]).toMatchObject({ risk: "shrimp", level: "maybe", mentioned: true });
    expect(unlistedIn(told)).not.toContain("shrimp");
  });

  it("does not say twice who has a clear warning", () => {
    const salt = medicine([], {
      active: ["sodium chloride"],
      watchOut: "Hard on shrimp and on plants.",
    });
    const risks = harmsOf(salt, stocked("cherry-shrimp"), kb).map((h): Risk => h.risk);
    expect(risks).toEqual(["salt"]);
  });

  it("names every animal that the notes of a real medicine speak of", () => {
    // The last word of a name says what it is: "goldfish", "stingray", "eel".
    const called = ({ name }: Species): string => name.toLowerCase().match(/[a-z]+$/)?.[0] ?? "";
    for (const p of kb.products.filter((q) => q.kind === "medicine"))
      for (const s of kb.species) {
        const word = called(s);
        // Studies on guppies are no warning, and everybody has eyes.
        if (word.length < 3 || /^(eye|fish|general|name|guppy|nerite)$/.test(word)) continue;
        if (!new RegExp(`\\b${word}s?\\b`, "i").test(p.watchOut)) continue;
        expect(named(p, stocked(s.id)), `${p.id} and ${s.id}`).toEqual([s.id]);
      }
  });

  it("names animals that the notes speak of and no tag covers", () => {
    const goldfish = kb.species.find((s) => s.group === "goldfish-koi")?.id ?? "";
    const ray = kb.species.find((s) => s.group === "ray")?.id ?? "";
    const told = medicine(["filter-bacteria"], {
      watchOut: "Not for goldfish. Stingrays are at risk.",
    });
    const harms = harmsOf(told, stocked(goldfish, ray, "neon-tetra"), kb);
    expect(toldBeside(harms)).toEqual([]);
    const both: Product = { ...told, risks: ["scaleless-fish"] };
    const beside = toldBeside(harmsOf(both, stocked(goldfish, "kuhli-loach"), kb));
    expect(beside.map((s) => s.id)).toEqual([goldfish]);
    expect(harms.find((h) => h.risk === "named")).toMatchObject({ level: "maybe" });
  });

  it("keeps bottled ammonia away from every animal", () => {
    const ammonia = medicine([], { kind: "water-additive", active: ["ammonium chloride"] });
    expect(worstOf(harmsOf(ammonia, stocked("neon-tetra"), kb))).toBe("no");
    expect(isForTank(ammonia, stocked("neon-tetra"), kb)).toBe(false);
    expect(isForTank(ammonia, stocked(), kb)).toBe(true);
  });

  it("lets a plan start its filter with ammonia before the first animals", () => {
    const ammonia = medicine([], { kind: "water-additive", active: ["Ammonium chloride"] });
    const listed = stocked("neon-tetra");
    const level = (over: Partial<TankDesign>) =>
      worstOf(harmsOf(ammonia, { ...listed, ...over }, kb));
    expect(level({ status: "planning" })).toBe("info");
    // Nobody has said whether the first group is in, so it counts as there.
    expect(level({ status: "cycling", tasksDone: {} })).toBe("no");
    const binder = medicine([], { kind: "conditioner", active: ["Binds ammonia"] });
    expect(harmsOf(binder, listed, kb)).toEqual([]);
  });

  it("counts on bacteria in the filter of a tank that holds water, with or without animals", () => {
    const slows = medicine(["filter-bacteria"]);
    expect(worstOf(harmsOf(slows, stocked(), kb))).toBe("maybe");
    expect(worstOf(harmsOf(slows, { ...stocked(), status: "planning" }, kb))).toBe("info");
  });

  it.each([
    ["scaleless-fish", "bristlenose-pleco"],
    ["scaleless-fish", "otocinclus"],
    ["scaleless-fish", "common-whiptail-catfish"],
    ["scaleless-fish", "royal-whiptail-catfish"],
    ["scaleless-fish", "teacup-stingray"],
    ["scaleless-fish", "axolotl"],
    ["shrimp", "mexican-dwarf-orange-crayfish"],
    ["snails", "asian-clam"],
  ] as const)("counts “%s” for %s", (risk, id) => {
    expect(named(medicine([risk]), stocked(id))).toEqual([id]);
  });

  it("keeps copper from goldfish and frogs, and formalin from elephantnose fish", () => {
    expect(named(get("fritz-mardel-coppersafe"), stocked("fantail-goldfish"))).toHaveLength(1);
    expect(named(get("fritz-mardel-coppersafe"), stocked("axolotl"))).toHaveLength(1);
    expect(named(get("kordon-rid-ich-plus"), stocked("elephant-nose-fish"))).toHaveLength(1);
  });

  it("does not take a maker for a fish", () => {
    const kit = medicine([], {
      kind: "kit",
      brand: "Tetra",
      watchOut: "Larger Tetra kits differ.",
    });
    expect(harmsOf(kit, stocked("neon-tetra"), kb)).toEqual([]);
    const note = { ...kit, watchOut: "Tetra says that tetras get stuck." };
    expect(named(note, stocked("neon-tetra"))).toEqual(["neon-tetra"]);
  });

  it("says when the notes are still to come", () => {
    expect(isUnread(medicine([], { kind: "ornament" }))).toBe(true);
    expect(isUnread(medicine([], { kind: "heater" }))).toBe(false);
    for (const p of kb.products) expect(isUnread(p), p.id).toBe(false);
  });

  it("puts the medicine first that harms the least here", () => {
    const list = [
      medicine(["shrimp"], { id: "deadly" }),
      medicine(undefined, { id: "silent" }),
      medicine(["scaleless-fish"], { id: "careful" }),
      medicine(["stains-silicone"], { id: "calm" }),
    ];
    const order = (...animals: string[]) =>
      gentlestFirst(list, stocked(...animals), kb).map(({ product }) => product.id);
    expect(order("kuhli-loach").at(-1)).toBe("careful");
  });

  it("calls nothing proven for frogs and turtles", () => {
    const silent = medicine(["stains-silicone"]);
    for (const kind of ["amphibian", "turtle"]) {
      const id = kb.species.find((s) => s.kind === kind)?.id ?? "";
      expect(isForTank(silent, stocked(id), kb), id).toBe(false);
    }
  });

  it("warns on every real medicine that has a tag for an animal in the tank", () => {
    const design = stocked("cherry-shrimp", "nerite-snail", "kuhli-loach", "betta");
    for (const p of kb.products.filter((q) => q.kind === "medicine")) {
      const { risks = [] } = p;
      const ids = named(p, design);
      if (risks.includes("shrimp")) expect(ids, p.id).toContain("cherry-shrimp");
      if (risks.includes("snails")) expect(ids, p.id).toContain("nerite-snail");
      if (risks.includes("scaleless-fish")) expect(ids, p.id).toContain("kuhli-loach");
      if (risks.includes("labyrinth-fish")) expect(ids, p.id).toContain("betta");
      expect(productFit(p, design, kb), p.id).toBeNull();
    }
  });
});
