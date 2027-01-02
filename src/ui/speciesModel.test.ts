import { describe, expect, it } from "vite-plus/test";
import { makeSpecies } from "../data/fixtures";
import library from "../data/kb/species.json";
import { pictureOf } from "./figures/pictureOf";
import { ASSETS, bodyFor, LOOKS_LIKE, modelFor } from "./speciesModel";

const named = (
  id: string,
  name: string,
  scientific: string,
  rest: Parameters<typeof makeSpecies>[0] | object = {},
) => makeSpecies({ id, name, scientific, ...rest });

describe("modelFor", () => {
  it("finds the picture by id, name or scientific name", () => {
    expect(modelFor(named("neon-tetra", "Neon tetra", "Paracheirodon innesi"))).toMatchObject({
      asset: "neon-tetra",
      exact: true,
    });
    const sterba = named("sterbas-corydoras", "Sterba's corydoras", "Hoplisoma sterbai", {
      group: "corydoras",
      bodyShape: "stocky",
    });
    expect(modelFor(sterba)).toMatchObject({ asset: "sterbai-cory", exact: true });
    const cory = named("bronze-corydoras", "Bronze corydoras", "Corydoras aeneus", {
      group: "corydoras",
    });
    expect(modelFor(cory)).toMatchObject({ asset: "bronze-cory", exact: true });
  });

  it("ignores authors and subspecies after the scientific name", () => {
    const zebra = named("zebra-danios", "Striped danio", "Danio rerio (Hamilton, 1822)", {
      group: "danio-minnow",
    });
    expect(modelFor(zebra)).toMatchObject({ asset: "zebra-danio", exact: true });
  });

  it("does not call one strain exact for another of the same species", () => {
    const veiltail = named("veiltail-goldfish", "Veiltail goldfish", "Carassius auratus", {
      group: "goldfish-koi",
      bodyShape: "deep",
    });
    expect(modelFor(veiltail)).toBeNull();
    expect(bodyFor(veiltail)).toMatchObject({ asset: "fantail-goldfish", exact: false });
  });

  it("prefers the picture of the variety that is kept", () => {
    const angel = named("angelfish", "Angelfish", "Pterophyllum scalare", {
      group: "angelfish-discus",
      bodyShape: "deep",
    });
    expect(modelFor(angel)?.asset).toBe("angelfish");
    expect(modelFor(angel, "Koi")).toMatchObject({ asset: "angelfish-koi", exact: true });
    expect(modelFor(angel, "Marble")?.asset).toBe("angelfish");
    expect(modelFor(angel, "Silver Angelfish")?.asset).toBe("angelfish");
  });

  it("does not take a word that all strains share for the name of one", () => {
    const own = {
      "fantail-goldfish": ["Fantail goldfish", "Ryukin goldfish", "Calico fantail"],
      "lionhead-goldfish": ["Lionhead goldfish", "Ranchu goldfish", "Black ranchu"],
      "black-moor": ["Black moor", "Panda telescope"],
      "goldfish-oranda": ["Pompom goldfish"],
    };
    for (const [asset, varieties] of Object.entries(own)) {
      const id = asset === "goldfish-oranda" ? "oranda-goldfish" : asset;
      const fish = named(id, id, "Carassius auratus", { group: "goldfish-koi" });
      for (const variety of ["", ...varieties])
        expect(modelFor(fish, variety), `${id} ${variety}`).toMatchObject({ asset, exact: true });
    }
  });

  it("returns null for animals that nothing shows", () => {
    expect(
      modelFor(named("x", "Bumblebee goby", "Brachygobius doriae", { group: "goby" })),
    ).toBeNull();
    expect(
      modelFor(
        named("y", "Pacu", "Piaractus brachypomus", { group: "monster-fish", bodyShape: "deep" }),
      ),
    ).toBeNull();
  });

  it("knows the snails, crabs and other small animals", () => {
    const small = (id: string, scientific: string, group: "snail" | "crab" | "amphibian") =>
      modelFor(
        named(id, id, scientific, {
          group,
          kind: group,
          bodyShape: group === "amphibian" ? "stocky" : "invert",
        }),
      );
    expect(small("nerite-snail", "Vittina natalensis", "snail")).toMatchObject({
      asset: "nerite-snail",
      folder: "critters",
      exact: true,
    });
    expect(small("malaysian-trumpet-snail", "Melanoides tuberculata", "snail")).toBeNull();
    expect(small("vampire-crab", "Geosesarma dennerle", "crab")?.exact).toBe(true);
    expect(small("african-dwarf-frog", "Hymenochirus boettgeri", "amphibian")?.exact).toBe(true);
  });

  it("lists every asset once", () => {
    expect(new Set(ASSETS.map((a) => a.id)).size).toBe(ASSETS.length);
  });
});

describe("a picture of another species", () => {
  const animals = library as unknown as Parameters<typeof modelFor>[0][];
  const of = (id: string) => modelFor(animals.find((animal) => animal.id === id)!);

  it("is used where the two look the same", () => {
    expect(of("altum-angelfish")).toMatchObject({ asset: "angelfish", exact: false });
    expect(of("red-crystal-shrimp")).toMatchObject({ asset: "crystal-red-shrimp", exact: false });
  });

  it("never stands in for an animal that looks different", () => {
    for (const id of ["ticto-barb", "rabbit-snail", "yellowfin-shiner", "synodontis-petricola"])
      expect(of(id), id).toBeNull();
  });

  it("is not needed for the fish most shops sell", () => {
    for (const id of [
      "fantail-goldfish",
      "black-moor",
      "lionhead-goldfish",
      "rainbow-shark",
      "chinese-algae-eater",
      "blood-parrot-cichlid",
      "giant-danio",
      "gold-barb",
      "pepper-corydoras",
      "dojo-loach",
    ])
      expect(of(id), id).toMatchObject({ asset: id, exact: true });
  });

  it("is the exception", () => {
    const kinds = animals.map((animal) => pictureOf(animal).kind);
    expect(kinds.filter((kind) => kind === "own").length).toBeGreaterThan(95);
    expect(kinds.filter((kind) => kind === "relative").length).toBe(Object.keys(LOOKS_LIKE).length);
  });
});

describe("bodyFor", () => {
  it("prefers the most similar animal of the same group and shape", () => {
    const green = named("green-neon-tetra", "Green neon tetra", "Paracheirodon simulans", {
      bodyShape: "slender",
      look: { primary: "#2f7fae", secondary: "#b04a3c", pattern: "neon-stripe", fins: "short" },
    });
    expect(bodyFor(green)).toMatchObject({ asset: "neon-tetra", exact: false });
  });

  it("prefers a relative of the same genus to a stranger in similar colours", () => {
    const lambchop = named("lambchop", "Lambchop rasbora", "Trigonostigma espei", {
      group: "rasbora",
      bodyShape: "slender",
      look: { primary: "#d9753f", secondary: "#2b2a33", pattern: "spots", fins: "short" },
    });
    expect(bodyFor(lambchop)?.asset).toBe("harlequin-rasbora");
  });

  it("lends nobody a body that only one fish has", () => {
    const midas = named("midas-cichlid", "Midas cichlid", "Amphilophus citrinellus", {
      group: "american-cichlid",
      bodyShape: "deep",
      look: { primary: "#e0591c", secondary: "#d84a16", pattern: "plain", fins: "short" },
    });
    expect(bodyFor(midas)?.asset).not.toBe("blood-parrot-cichlid");
  });

  it("borrows the body of a related fish when the group has none", () => {
    const goby = named("bumblebee-goby", "Bumblebee goby", "Brachygobius doriae", {
      group: "goby",
      bodyShape: "stocky",
    });
    expect(bodyFor(goby)).toMatchObject({ folder: "fish", exact: false });
  });

  it("goes by the genus where a group says little about the build", () => {
    const eel = named("peacock-eel", "Peacock eel", "Macrognathus siamensis", {
      group: "oddball",
      bodyShape: "eel",
    });
    expect(bodyFor(eel)).toMatchObject({ asset: "fire-eel", exact: false });
    const turtle = named(
      "razorback-musk-turtle",
      "Razorback musk turtle",
      "Sternotherus carinatus",
      {
        group: "turtle",
        bodyShape: "stocky",
      },
    );
    expect(bodyFor(turtle)).toMatchObject({ asset: "musk-turtle", exact: false });
  });

  it("has a body for every animal in the library", () => {
    const animals = library as unknown as Parameters<typeof bodyFor>[0][];
    expect(animals.filter((animal) => !bodyFor(animal)).map((animal) => animal.name)).toEqual([]);
  });
});
