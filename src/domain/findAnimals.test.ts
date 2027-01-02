import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import { rankHits } from "./findAnimals";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});
const find = (query: string) => rankHits(kb.search(query, ["species"], kb.species.length), query);
const first = (query: string, n = 1) =>
  find(query)
    .slice(0, n)
    .map((s) => s.id);

describe("the search for animals", () => {
  it("leads with the best known ones that have the word in their name", () => {
    expect(first("tetra")).toEqual(["neon-tetra"]);
    expect(
      find("tetra")
        .slice(0, 10)
        .every((s) => s.popular && /tetra/i.test(s.name)),
    ).toBe(true);
    expect(first("pleco")).toEqual(["bristlenose-pleco"]);
    // Shops write the whole word on the common one.
    expect(first("plecostomus")).toEqual(["common-pleco"]);
    // A name of its own comes before a strain, and a whole word before the beginning of another.
    expect(first("gold")).toEqual(["gold-barb"]);
    expect(first("ram", 2).toSorted()).toEqual(["bolivian-ram", "german-blue-ram"]);
  });

  it("puts relatives behind them, and leaves out who is only mentioned", () => {
    const animals = find("livebearers");
    const guppy = animals.findIndex((s) => s.id === "guppy");
    expect(guppy).toBeGreaterThan(0);
    expect(animals.slice(0, guppy).some((s) => /livebearer/i.test(s.name))).toBe(true);
    expect(
      find("tetra").every((s) => s.group === "tetra" || /tetra/i.test(JSON.stringify(s))),
    ).toBe(true);
    expect(find("tetra").length).toBeLessThan(150);
  });

  it("begins with the one that was named, and forgives a slip", () => {
    expect(first("siamese fighting fish")).toEqual(["betta"]);
    expect(first("L046")).toEqual(["zebra-pleco-l046"]);
    expect(first("harlaquin rasbora")).toEqual(["harlequin-rasbora"]);
  });

  it("goes by descriptions where no name fits", () => {
    expect(find("peaceful bottom dweller for soft water").length).toBeGreaterThan(0);
    expect(find("")).toEqual([]);
  });
});
