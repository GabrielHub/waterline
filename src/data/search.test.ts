import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from ".";
import type { Kb, SearchHit } from ".";

/* Searches in the real library: what has to come first, whatever else is added. */

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const top = (query: string, n = 3): readonly SearchHit[] => kb.search(query, undefined, n);
const ids = (query: string, n = 3): string[] => top(query, n).map((h) => `${h.kind}:${h.id}`);

describe("a product by name", () => {
  it.each([
    ["aquaclear 50", "fluval-aquaclear-50"],
    ["AquaClear 50", "fluval-aquaclear-50"],
    ["tidal 55", "seachem-tidal-55"],
    ["fluval 307", "fluval-307"],
    ["fluval 307 filter", "fluval-307"],
    ["ich-x", "hikari-ich-x"],
    ["ich x", "hikari-ich-x"],
    ["ichx", "hikari-ich-x"],
    ["melafix", "api-melafix"],
    ["seachem prime", "seachem-prime"],
    ["how to use seachem prime", "seachem-prime"],
    ["api master test kit", "api-freshwater-master-test-kit"],
  ])("“%s” leads with it", (query, id) => {
    expect(top(query, 1)[0]).toMatchObject({ kind: "products", id });
  });

  it("finds nothing else by its number", () => {
    const named = top("aquaclear 50", 1)[0];
    expect(named.named).toBe("in-full");
    expect(top("aquaclear 50", 40).filter((h) => h.named === "in-full")).toHaveLength(1);
  });

  // Hundreds of searches: more than the usual time on a busy computer.
  it("finds every product by its own name", { timeout: 30_000 }, () => {
    const lost = kb.products.filter(
      (p) => !kb.search(p.name, ["products"], 3).some((h) => h.item === p),
    );
    expect(lost.map((p) => p.name)).toEqual([]);
  });

  it("finds a castle among the ornaments", () => {
    for (const hit of top("castle")) {
      expect(hit.kind).toBe("products");
      expect(hit.title).toMatch(/castle/i);
    }
  });

  it("stays out of searches for other kinds", () => {
    expect(
      kb.search("fluval 307", ["species", "equipment"]).some((h) => String(h.kind) === "products"),
    ).toBe(false);
  });
});

describe("an illness and what is sold for it", () => {
  it.each([
    ["ick", "ich"],
    ["ich medicine", "ich"],
    ["ick treatment", "ich"],
    ["my betta has fin rot", "fin-rot"],
    ["betta fin rot medicine", "fin-rot"],
    ["fungus medicine", "cotton-wool-fungus"],
  ])("“%s” leads to the illness, with a medicine behind it", (query, id) => {
    expect(ids(query, 1)).toEqual([`problems:${id}`]);
    expect(top(query, 6).some((h) => h.kind === "products" && h.item.kind === "medicine")).toBe(
      true,
    );
  });

  it.each([
    ["betta ich", "ich"],
    ["betta dropsy", "dropsy"],
    ["betta popeye", "popeye"],
    ["angelfish columnaris", "columnaris"],
  ])("“%s” names an animal too, and still has the illness near the top", (query, id) => {
    expect(ids(query, 4)).toContain(`problems:${id}`);
  });

  it("does not take the blue velvet shrimp for a case of velvet", () => {
    expect(ids("blue velvet shrimp", 5)).not.toContain("problems:velvet");
  });

  it("leads to dropsy, which no medicine here is sold for", () => {
    expect(ids("dropsy medicine", 1)).toEqual(["problems:dropsy"]);
  });

  it.each(["ich-x", "ick x", "ick guard", "super ick cure", "fritz ick treatment"])(
    "“%s” leads to the medicine of that name",
    (query) => {
      const [first] = top(query, 1);
      expect(first.kind === "products" && first.item.kind).toBe("medicine");
    },
  );

  it("finds the medicines with something in them", () => {
    for (const hit of top("malachite green"))
      expect(hit.kind === "products" && hit.item.active?.join()).toMatch(/malachite green/);
  });
});

describe("a class of thing", () => {
  it.each([
    ["heater", /^heater-/],
    ["aquarium heater", /^heater-/],
    ["filter", /filter/],
    ["best filter", /filter/],
    ["canister filter", /^canister-filter/],
    ["hob filter", /^hang-on-back-filter/],
    ["sponge filter", /^sponge-filter/],
    ["light", /^light-/],
    ["lights", /^light-/],
    ["food", /^food-/],
    ["fish food", /^food-/],
    ["shrimp food", /^food-shrimp$/],
    ["test kit", /^test-kit/],
    ["test strips", /^test-strips/],
    ["air pump", /^air-pump/],
    ["water conditioner", /^conditioner-/],
    ["fertilizer", /^fertiliser-/],
    ["starter kit", /^tank-kit/],
  ])("“%s” leads with the things and not with their faults", (query, id) => {
    const [first] = top(query, 1);
    expect(first.kind).toBe("equipment");
    expect(first.id).toMatch(id);
  });

  it("leads to real ones after the kinds of heater", () => {
    const hits = top("heater", 12);
    expect(hits.slice(0, 3).every((h) => h.kind === "equipment")).toBe(true);
    const product = hits.findIndex((h) => h.kind === "products");
    const fault = hits.findIndex((h) => h.kind === "problems");
    expect(product).toBeGreaterThan(0);
    expect(fault === -1 || fault > product).toBe(true);
  });

  it("explains salt and medicine, then shows what is sold", () => {
    expect(ids("salt", 1)).toEqual(["glossary:aquarium-salt"]);
    expect(ids("medicine", 1)).toEqual(["glossary:medication"]);
    for (const hit of top("medicine", 4).slice(1))
      expect(hit.kind === "products" && hit.item.kind).toBe("medicine");
  });

  it("finds driftwood among the materials", () => {
    expect(top("driftwood").some((h) => h.kind === "materials")).toBe(true);
  });

  it("still leads with the fault when one is described", () => {
    expect(ids("heater stuck on", 1)).toEqual(["problems:heater-stuck-on"]);
    expect(ids("noisy filter", 1)).toEqual(["problems:noisy-filter"]);
    expect(ids("canister filter leaking", 1)).toEqual(["problems:canister-filter-leak"]);
  });
});

describe("everything else", () => {
  // Products are named after animals, plants and illnesses, and there are hundreds of them.
  it.each([
    ["ich", "problems:ich"],
    ["white spot", "problems:ich"],
    ["betta", "species:betta"],
    ["beta", "species:betta"],
    ["beta fish", "species:betta"],
    ["moly", "species:molly"],
    ["gupy", "species:guppy"],
    ["neon tetra", "species:neon-tetra"],
    ["guppy", "species:guppy"],
    ["cherry shrimp", "species:cherry-shrimp"],
    ["amano shrimp", "species:amano-shrimp"],
    ["java moss", "plants:java-moss"],
    ["anubias nana", "plants:anubias-nana"],
    ["spider wood", "materials:spider-wood"],
    ["pool filter sand", "materials:pool-filter-sand"],
  ])("“%s” still leads to %s", (query, first) => {
    expect(ids(query, 1)).toEqual([first]);
  });

  it.each([
    "tetra",
    "shrimp",
    "snail",
    "algae",
    "ph",
    "goldfish",
    "moss",
    "fin rot",
    "cloudy water",
    "cycling",
  ])("“%s” has no product among the first three", (query) => {
    expect(top(query).map((h) => h.kind)).not.toContain("products");
  });
});
