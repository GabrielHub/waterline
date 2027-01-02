import { describe, expect, test } from "vite-plus/test";
import { plant, species } from "../../../domain/planning.fixtures";
import { defaultDesign } from "../../../domain/defaults";
import {
  activityOf,
  matchesAnimal,
  NO_ANIMAL_FILTERS,
  readAnimalFilters,
  sortAnimals,
} from "./animalFilters";
import { patched, readList, readNumber, readOne } from "./params";
import { kindFrom, LIBRARY_KINDS, libraryPath, searchPath } from "./paths";
import { matchesPlant, readPlantFilters, sortPlants } from "./plantFilters";

const { water } = defaultDesign();
const filters = (query: string) => readAnimalFilters(new URLSearchParams(query));

describe("addresses", () => {
  test("every kind finds its way back from its own link", () => {
    for (const kind of LIBRARY_KINDS)
      expect(kindFrom(libraryPath(kind, "x").split("/")[2])).toBe(kind);
    expect(kindFrom("nonsense")).toBeNull();
    expect(kindFrom(undefined)).toBeNull();
  });

  test("a search survives special characters", () => {
    const url = new URL(searchPath("pH & hardness?"), "https://example.com");
    expect(url.searchParams.get("q")).toBe("pH & hardness?");
  });

  test("values outside the vocabulary are ignored", () => {
    const params = new URLSearchParams("one=c&list=b,x,a&n=-4&m=abc&k=12.5");
    expect(readOne(params, "one", ["a", "b"])).toBeNull();
    expect(readList(params, "list", ["a", "b"])).toEqual(["a", "b"]);
    expect([readNumber(params, "n"), readNumber(params, "m"), readNumber(params, "k")]).toEqual([
      null,
      null,
      12.5,
    ]);
  });

  test("a patch removes what is empty and leaves the rest", () => {
    const next = patched(new URLSearchParams("sort=name&q=neon&care=easy"), {
      q: "",
      care: [],
      level: ["top", "mid"],
    });
    expect(next.toString()).toBe("sort=name&level=top%2Cmid");
  });
});

describe("animal filters", () => {
  const tetra = species("tetra", {
    sizeCm: 4,
    minTankL: 60,
    soldAt: "chain",
    breeding: "easy",
    breedingMethod: "egg-scatterer",
  });
  const cichlid = species("cichlid", {
    group: "malawi-cichlid",
    sizeCm: 12,
    minTankL: 250,
    temperament: "aggressive",
    difficulty: "moderate",
    levels: ["mid", "bottom"],
    activity: 4,
    ph: [7.8, 8.6],
    gh: [10, 25],
    flags: ["hard-water"],
    soldAt: "specialist",
    breeding: "moderate",
    breedingMethod: "mouthbrooder",
  });
  /** Nothing is known about where it is sold or how it breeds. */
  const stranger = species("stranger", { sizeCm: 50, minTankL: 900, difficulty: "advanced" });
  const matching = (query: string) =>
    [tetra, cichlid].filter((s) => matchesAnimal(s, filters(query), water)).map((s) => s.id);

  test("no filters let everything through", () => {
    expect(matching("")).toEqual(["tetra", "cichlid"]);
  });

  test.each([
    ["group=malawi-cichlid", ["cichlid"]],
    ["temper=peaceful", ["tetra"]],
    ["temper=peaceful,aggressive", ["tetra", "cichlid"]],
    ["care=moderate", ["cichlid"]],
    ["level=bottom", ["cichlid"]],
    ["activity=lively", ["cichlid"]],
    ["size=5", ["tetra"]],
    ["tank=100", ["tetra"]],
    ["water=hard", ["cichlid"]],
    ["water=mine", ["tetra"]],
    ["temper=peaceful&level=bottom", []],
    ["sold=chain", ["tetra"]],
    ["breeding=easy", ["tetra"]],
    ["method=mouthbrooder", ["cichlid"]],
    ["method=mouthbrooder,egg-scatterer", ["tetra", "cichlid"]],
    ["method=varies", ["tetra", "cichlid"]],
  ])("%s", (query, ids) => {
    expect(matching(query)).toEqual(ids);
  });

  test("an animal without a record of its shops or its breeding is not claimed for either", () => {
    for (const query of ["sold=chain", "method=egg-scatterer"])
      expect(matchesAnimal(stranger, filters(query), water)).toBe(false);
  });

  test("clearing removes every filter and keeps the order", () => {
    const all =
      "q=a&fit=yes&group=tetra&temper=peaceful&care=easy&level=top&activity=calm&size=5&tank=60&water=soft&sold=chain&method=annual&breeding=easy&sort=name";
    expect(patched(new URLSearchParams(all), NO_ANIMAL_FILTERS).toString()).toBe("sort=name");
  });

  test("activity has three plain steps", () => {
    expect([1, 2, 3, 4, 5].map((activity) => activityOf({ activity }))).toEqual([
      "calm",
      "calm",
      "steady",
      "lively",
      "lively",
    ]);
  });
});

describe("order", () => {
  const items = [
    species("big-hard", { difficulty: "advanced", sizeCm: 30, minTankL: 400, priceUsd: [50, 90] }),
    species("small-easy", { sizeCm: 2, minTankL: 40, priceUsd: [2, 3] }),
    species("banned", { sizeCm: 9, minTankL: 90, flags: ["not-recommended"], priceUsd: [1, 1] }),
  ];
  const order = (by: Parameters<typeof sortAnimals>[1]) => sortAnimals(items, by).map((s) => s.id);

  test("easy animals lead and ones nobody should buy come last", () => {
    expect(order("easy")).toEqual(["small-easy", "big-hard", "banned"]);
  });
  test("size, tank, price and name", () => {
    expect(order("small")).toEqual(["small-easy", "banned", "big-hard"]);
    expect(order("large")).toEqual(["big-hard", "banned", "small-easy"]);
    expect(order("tank")).toEqual(["small-easy", "banned", "big-hard"]);
    expect(order("price")).toEqual(["banned", "small-easy", "big-hard"]);
    expect(order("name")).toEqual(["banned", "big-hard", "small-easy"]);
    expect(items[0].id).toBe("big-hard");
  });
});

describe("plant filters", () => {
  const moss = plant("moss", {
    form: "moss",
    light: "low",
    placement: ["hardscape"],
    heightCm: [2, 8],
    toughAgainstFish: true,
  });
  const carpet = plant("carpet", {
    form: "carpet",
    light: "high",
    co2: "required",
    placement: ["foreground"],
    heightCm: [1, 4],
    difficulty: "advanced",
    toughAgainstFish: false,
  });
  const matching = (query: string) =>
    [moss, carpet]
      .filter((p) => matchesPlant(p, readPlantFilters(new URLSearchParams(query))))
      .map((p) => p.id);

  test("form, light, carbon dioxide, place and toughness", () => {
    expect(matching("")).toEqual(["moss", "carpet"]);
    expect(matching("form=moss")).toEqual(["moss"]);
    expect(matching("light=high")).toEqual(["carpet"]);
    expect(matching("co2=required")).toEqual(["carpet"]);
    expect(matching("place=foreground")).toEqual(["carpet"]);
    expect(matching("tough=yes")).toEqual(["moss"]);
  });

  describe("house plants", () => {
    const pothos = plant("pothos", { light: "low", underwater: "roots-only" });
    const passes = (query: string) =>
      matchesPlant(pothos, readPlantFilters(new URLSearchParams(query)));

    test("they are found by name and in the whole list", () => {
      expect([passes(""), passes("q=pothos"), passes("sort=name")]).toEqual([true, true, true]);
    });
    test("whoever asks for a plant to grow under water gets none", () => {
      for (const query of [
        "fit=yes",
        "fit=maybe",
        "light=low",
        "care=easy",
        "tough=yes",
        "form=stem",
      ])
        expect(passes(query)).toBe(false);
    });
    test("they have a list of their own, which suits no tank", () => {
      expect(passes("house=yes")).toBe(true);
      expect(passes("house=yes&fit=yes")).toBe(false);
      expect(matching("house=yes")).toEqual([]);
    });
    test("they stand behind the plants that are as easy", () => {
      const hardest = plant("hard", { difficulty: "advanced", light: "high" });
      expect(sortPlants([pothos, hardest], "easy").map((p) => p.id)).toEqual(["hard", "pothos"]);
    });
  });

  test("order", () => {
    expect(sortPlants([carpet, moss], "easy")[0].id).toBe("moss");
    expect(sortPlants([moss, carpet], "short")[0].id).toBe("carpet");
  });
});
