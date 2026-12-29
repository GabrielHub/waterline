import { describe, expect, it } from "vite-plus/test";
import { createKb, emptyKbData, loadKb } from ".";
import { fixtureData, fixtureKb, makeSpecies } from "./fixtures";
import { editDistance, words } from "./names";

const kb = fixtureKb();
const named = (text: string) => {
  const m = kb.findSpecies(text);
  return m && [m.item.id, m.variety ?? null];
};

describe("findSpecies", () => {
  it.each([
    ["neons", "neon-tetra", null],
    ["Neon tetras", "neon-tetra", null],
    ["Paracheirodon innesi", "neon-tetra", null],
    ["10 tiger barbs", "tiger-barb", null],
    ["cobra guppy", "guppy", "Cobra"],
    ["guppy cobra", "guppy", "Cobra"],
    ["black moscow guppies", "guppy", "Black Moscow"],
    ["cobra endler", "endlers-livebearer", "Cobra"],
    ["halfmoon betta", "betta", "Halfmoon"],
    ["siamese fighting fish", "betta", null],
    ["albino cory", "bronze-corydoras", "Albino"],
    ["bronze cory", "bronze-corydoras", null],
    ["L046", "zebra-pleco", null],
    ["l-46", "zebra-pleco", null],
    ["zebra plec", "zebra-pleco", null],
    ["bn pleco", "bristlenose-pleco", null],
    ["RCS", "cherry-shrimp", null],
    ["blue velvet shrimp", "cherry-shrimp", "Blue velvet"],
    ["white clouds", "white-cloud-mountain-minnow", null],
    ["endlers", "endlers-livebearer", null],
  ])("resolves %s", (text, id, variety) => {
    expect(named(text)).toEqual([id, variety]);
    expect(kb.findSpecies(text)).toMatchObject({ generic: false, approximate: false });
  });

  it("offers a typical animal for a bare kind and says so", () => {
    expect(kb.findSpecies("cory cats")).toMatchObject({
      item: { id: "bronze-corydoras" },
      generic: true,
    });
    expect(kb.findSpecies("tetras")).toMatchObject({ item: { group: "tetra" }, generic: true });
  });

  it("forgives typing mistakes and says so", () => {
    expect(kb.findSpecies("harlaquin rasbora")).toMatchObject({
      item: { id: "harlequin-rasbora" },
      approximate: true,
    });
    expect(kb.findSpecies("brislenose pleco")).toMatchObject({
      item: { id: "bristlenose-pleco" },
      approximate: true,
    });
  });

  it("accepts extra words around a full name but does not guess from half of one", () => {
    expect(kb.findSpecies("jumbo bristlenose pleco pair")?.item.id).toBe("bristlenose-pleco");
    expect(kb.findSpecies("yellow delta guppy")?.item.id).toBe("guppy");
    const data = fixtureData();
    data.species = data.species.filter((s) => s.id !== "neon-rainbowfish");
    expect(createKb(data).findSpecies("neon rainbowfish")).toBeNull();
    expect(kb.findSpecies("electric catfish cichlid")).toBeNull();
  });

  it("returns null for text that names nothing", () => {
    for (const text of ["", "   ", "???", "water change", "red", "my new fish", "elephant"])
      expect(kb.findSpecies(text)).toBeNull();
  });

  it("prefers the common, easy animal when a short name is shared", () => {
    const data = fixtureData();
    data.species.push(
      makeSpecies({
        id: "neon-goby",
        name: "Neon goby",
        group: "goby",
        difficulty: "advanced",
        priceUsd: [30, 60],
      }),
    );
    data.species = data.species.map((s) => (s.id === "neon-tetra" ? { ...s, aliases: [] } : s));
    expect(createKb(data).findSpecies("neons")?.item.id).toBe("neon-tetra");
  });
});

describe("mentions", () => {
  const ids = (text: string) => {
    const m = kb.mentions(text);
    return [m.species.map((s) => s.item.id), m.plants.map((p) => p.item.id)];
  };

  it("finds every animal and plant in a question", () => {
    expect(
      ids("Can I add 6 neon tetras and some cory cats to my 20 gallon with java fern?"),
    ).toEqual([["neon-tetra", "bronze-corydoras"], ["java-fern"]]);
  });

  it("keeps strains and does not count them twice", () => {
    const { species } = kb.mentions("will a cobra guppy fight my betta");
    expect(species.map((s) => [s.item.id, s.variety])).toEqual([
      ["guppy", "Cobra"],
      ["betta", undefined],
    ]);
  });

  it("understands plant shorthand and genus names", () => {
    expect(kb.findPlant("crypts")).toMatchObject({
      item: { id: "cryptocoryne-wendtii-green" },
      generic: true,
    });
    expect(kb.findPlant("anubias")).toMatchObject({
      item: { id: "anubias-barteri" },
      generic: true,
    });
    expect(kb.findPlant("java moss")).toMatchObject({ item: { id: "java-moss" }, generic: false });
    expect(kb.findMaterial("seiryu stone")?.item.id).toBe("seiryu-stone");
  });

  it("does not read colours and everyday words as animals", () => {
    expect(ids("is red light bad for a black background with a glass lid")).toEqual([[], []]);
  });
});

describe("search", () => {
  it("covers every kind and types each hit", () => {
    const [hit] = kb.search("ick");
    expect(hit).toMatchObject({ kind: "problems", id: "ich", title: "Ich (white spot)" });
    if (hit.kind === "problems") expect(hit.item.urgency).toBe("act-today");
    expect(kb.search("cycling")[0].kind).toBe("glossary");
    expect(kb.search("java")[0].kind).toBe("plants");
  });

  it("matches prefixes and small mistakes", () => {
    expect(kb.search("harl")[0].id).toBe("harlequin-rasbora");
    expect(kb.search("hatchetfsh").map((h) => h.id)).toContain("marbled-hatchetfish");
  });

  it("puts a named strain first", () => {
    expect(kb.search("cobra guppy")[0]).toMatchObject({
      kind: "species",
      id: "guppy",
      variety: "Cobra",
    });
  });

  it("leaves model constants out unless they are asked for", () => {
    const data = fixtureData();
    data.parameters.push({
      id: "yield",
      name: "Shrimp yield",
      value: 1,
      low: 0,
      high: 2,
      unit: "g",
      usedFor: "",
      derivation: "",
      sources: [{ title: "Test", url: "https://example.com" }],
      confidence: "low",
    });
    const withConstant = createKb(data);
    expect(withConstant.search("yield")).toEqual([]);
    expect(withConstant.search("yield", ["parameters"])).toHaveLength(1);
  });

  it("filters by kind and respects the limit", () => {
    expect(kb.search("tetra", ["plants", "materials"])).toEqual([]);
    expect(kb.search("fish", undefined, 3).length).toBeLessThanOrEqual(3);
    expect(kb.search("  ")).toEqual([]);
  });

  it("gives the same results when prepared in slices", () => {
    const sliced = fixtureKb();
    let rounds = 0;
    while (!sliced.prepare(0.01) && rounds < 10_000) rounds++;
    expect(sliced.search("shrimp").map((h) => h.id)).toEqual(kb.search("shrimp").map((h) => h.id));
  });
});

describe("the knowledge base", () => {
  it("works when every file is empty", () => {
    const empty = createKb(emptyKbData());
    expect(empty.findSpecies("neon")).toBeNull();
    expect(empty.search("neon")).toEqual([]);
    expect(empty.mentions("neon tetra")).toEqual({ species: [], plants: [] });
    expect(empty.prepare(5)).toBe(true);
  });

  it("has a map for every kind", () => {
    expect(kb.speciesById.get("betta")?.name).toBe("Betta");
    expect(kb.get("plants", "java-fern")?.name).toBe("Java fern");
    expect(kb.get("articles", "nope")).toBeUndefined();
  });

  it("loads once", async () => {
    const [a, b] = await Promise.all([loadKb(), loadKb()]);
    expect(a).toBe(b);
    expect(a.speciesById.size).toBe(a.species.length);
  });
});

describe("text helpers", () => {
  it("normalises words", () => {
    expect(words("Boeseman's rainbowfish")).toEqual(["boeseman", "rainbowfish"]);
    expect(words("Guppies, mollies & platys (L-046)")).toEqual(["guppy", "molly", "platy", "l46"]);
    expect(words("Göldi discus")).toEqual(["goldi", "discus"]);
  });

  it("measures typing slips", () => {
    expect(editDistance("tetra", "tetra", 2)).toBe(0);
    expect(editDistance("tetra", "tertа".replace("а", "a"), 2)).toBe(1);
    expect(editDistance("tetra", "barb", 2)).toBe(3);
  });
});
