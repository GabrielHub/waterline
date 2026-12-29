import { describe, expect, it } from "vite-plus/test";
import { common } from "../copy/common";
import { loadKb } from "../data";
import {
  countName,
  freeTankName,
  listNames,
  lowerName,
  pluralName,
  sentence,
  titleName,
} from "./names";

it("keeps the small letter of pH at the start of a sentence", () => {
  expect(sentence("pH below 6")).toBe("pH below 6");
  expect(sentence("white spots")).toBe("White spots");
});

describe("names in the middle of a sentence", () => {
  it.each([
    ["South American Bumblebee Catfish", "South American bumblebee catfish"],
    ["West African lungfish", "West African lungfish"],
    ["Cajun Dwarf Crayfish", "Cajun dwarf crayfish"],
    ["White-Cheeked Goby", "white-cheeked goby"],
    ["Blue-Eyed Pleco", "blue-eyed pleco"],
    ["L200a Hi-Fin Green Phantom Pleco", "hi-fin green phantom pleco"],
    ["L001 / L022 marbled sailfin pleco", "marbled sailfin pleco"],
    ["Zebra Pleco (L046)", "zebra pleco"],
    ["X-ray tetra", "X-ray tetra"],
    ["Lake Kutubu Rainbowfish", "Lake Kutubu rainbowfish"],
    ["Red-Spotted River Goby", "red-spotted river goby"],
    ["Murray River Rainbowfish", "Murray River rainbowfish"],
    ["Common, Comet and Shubunkin Goldfish", "common, comet and shubunkin goldfish"],
    ["Myers' Hillstream Loach", "Myers' hillstream loach"],
    ["White Cloud Mountain Minnow", "White Cloud Mountain minnow"],
    ["Vietnamese White Cloud", "Vietnamese white cloud"],
    ["Jack Dempsey", "Jack Dempsey"],
  ])("animals: %s", (name, expected) => expect(lowerName(name)).toBe(expected));

  it.each([
    ["Monte Carlo", "Monte Carlo"],
    ["Canadian Waterweed", "Canadian waterweed"],
    ["Narrow-Leaf Java Fern", "narrow-leaf Java fern"],
    ["Java Fern 'Tropica'", "Java fern 'Tropica'"],
    ["Cryptocoryne Wendtii Mi Oya", "Cryptocoryne wendtii Mi Oya"],
    ["Kleiner B\u00e4r Sword", "Kleiner B\u00e4r sword"],
    ["Parrot's Feather", "parrot's feather"],
    ["Gay's Pondweed", "Gay's pondweed"],
    ["Rotala H'Ra", "Rotala H'Ra"],
    ["HC Cuba", "HC Cuba"],
  ])("plants: %s", (name, expected) => expect(lowerName(name)).toBe(expected));

  it.each([
    ["ADA Aqua Soil Amazonia", "ADA Aqua Soil Amazonia"],
    ["CaribSea Eco-Complete", "CaribSea Eco-Complete"],
    ["Tropica Aquarium Soil", "Tropica Aquarium Soil"],
    ["Black aquarium sand", "black aquarium sand"],
    ["Black Diamond blasting sand", "Black Diamond blasting sand"],
    ["Black Diamond Stingray", "black diamond stingray"],
    ["Texas holey rock", "Texas holey rock"],
    ["Digital pH pen", "digital pH pen"],
    ["RO/DI water filter, 75 gallons per day", "RO/DI water filter, 75 gallons per day"],
    ["Clip-on LED light, budget (10 to 60 L)", "clip-on LED light, budget"],
    ["Heater, 150 W (125 to 190 L)", "heater, 150 W"],
    ["Walstad method", "Walstad method"],
  ])("things: %s", (name, expected) => expect(lowerName(name)).toBe(expected));

  it.each([
    ["Dwarf Hairgrass", "Dwarf hairgrass"],
    ["Amazon Sword (Broadleaf)", "Amazon sword (broadleaf)"],
    ["Zebra Pleco (L046)", "Zebra pleco (L046)"],
    ["Cryptocoryne Parva", "Cryptocoryne parva"],
    ["Betta (Siamese Fighting Fish)", "Betta (Siamese fighting fish)"],
  ])("as a title: %s", (name, expected) => expect(titleName(name)).toBe(expected));

  it("gives every animal and plant in the library one style of name", async () => {
    const kb = await loadKb();
    const names = [...kb.species, ...kb.plants].map((row) => row.name);
    expect(names.filter((name) => titleName(name) !== name)).toEqual([]);
  });

  it("only changes capitals, and never twice, for every name in the knowledge base", async () => {
    const kb = await loadKb();
    const lists = [kb.speciesById, kb.plantsById, kb.materialsById, kb.equipmentById];
    for (const { name } of lists.flatMap((l): { name: string }[] => [...l.values()])) {
      const lower = lowerName(name);
      if (![...kb.speciesById.values()].some((s) => s.name === name && s.shortName))
        expect(name.toLowerCase()).toContain(lower.toLowerCase());
      expect(lowerName(lower)).toBe(lower);
      // A capital after a hyphen or a slash means that half a word was missed.
      expect(lower.replace("Eco-Complete", "")).not.toMatch(/\p{Ll}[-/]\p{Lu}\p{Ll}/u);
      expect(lower).not.toMatch(/\b(african|american|asian|amazon|java|malawi|tropica)\b/);
    }
  });
});

describe("short names", () => {
  it("replace a full name inside a sentence and leave the title alone", async () => {
    const kb = await loadKb();
    const named = (id: string) => kb.speciesById.get(id) ?? { name: id };
    expect(countName(named("common-goldfish"), 2)).toBe("2 goldfish");
    expect(pluralName(named("black-moor").name)).toBe("telescope goldfish");
    expect(countName(named("five-star-general"), 3)).toBe("3 five star general cichlids");
    expect(countName(named("opae-ula"), 10)).toBe("10 opae ula");
    expect(pluralName(named("zebra-pleco-l046").name)).toBe("zebra plecos");
    expect(titleName(named("common-goldfish").name)).toBe("Common, comet and shubunkin goldfish");
    expect(titleName(named("zebra-pleco-l046").name)).toBe("L046 zebra pleco");
  });

  it("belong to one animal each, and the search knows them", async () => {
    const kb = await loadKb();
    const names = kb.species.map((s) => lowerName(s.name).toLowerCase());
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
    for (const s of kb.species)
      if (s.shortName)
        expect([s.shortName, kb.findSpecies(s.shortName)?.item.id]).toEqual([s.shortName, s.id]);
  });

  it("work in a sentence for every animal: no lists, codes, asides or signs", async () => {
    const kb = await loadKb();
    const awkward = kb.species
      .map((s) => lowerName(s.name))
      .filter((name) =>
        /[,/&()]|\bL(?:DA)?\d|\band (?!\w+ (?:corydoras|light|snakehead))/.test(name),
      );
    expect(awkward).toEqual([]);
  });
});

describe("plurals", () => {
  it("agrees the verb in the note under the drawing", () => {
    const say = common.cutaway.tooSmall;
    const goldfish = "Common, comet and shubunkin goldfish";
    expect(say(goldfish, "at least 300 L")).toBe(`${goldfish} need at least 300 L.`);
    expect(say("Oscar", "at least 280 L")).toBe("Oscar needs at least 280 L.");
    expect(say("Oscars", "at least 280 L", 3)).toBe("Oscars need at least 280 L.");
    expect(say("Head and tail light tetra", "at least 60 L")).toContain("tetra needs");
  });

  it("leaves scientific names, cultivars and invariable words alone", () => {
    expect(pluralName("Cryptocoryne Wendtii Green")).toBe("Cryptocoryne wendtii green");
    expect(pluralName("Java Fern Windelov")).toBe("Java fern Windelov");
    expect(pluralName("Java Fern")).toBe("Java ferns");
    expect(pluralName("Mexican Oak Leaf")).toBe("Mexican oak leaves");
    expect(pluralName("Koi")).toBe("koi");
    expect(countName({ name: "Malawi Trout" }, 3)).toBe("3 Malawi trout");
    expect(countName({ name: "Jack Dempsey" }, 2)).toBe("2 Jack Dempseys");
  });

  it("shortens long lists", () => {
    expect(listNames(["a", "b", "c"])).toBe("a, b and c");
    expect(listNames(["a", "b", "c", "d", "e"])).toBe("a, b, c and 2 others");
  });
});

describe("the name of one more tank", () => {
  it("stays as it is while no other tank has it", () => {
    expect(freeTankName("Shrimp cube", [])).toBe("Shrimp cube");
    expect(freeTankName("Shrimp cube", ["Shrimp cube 2"])).toBe("Shrimp cube");
    expect(freeTankName("", [""])).toBe("");
  });

  it("gets the next free number otherwise", () => {
    expect(freeTankName("Shrimp cube", ["Shrimp cube"])).toBe("Shrimp cube (2)");
    expect(freeTankName("shrimp cube ", ["Shrimp cube", "Shrimp cube (2)"])).toBe(
      "shrimp cube (3)",
    );
    expect(freeTankName("Shrimp cube (2)", ["Shrimp cube", "Shrimp cube (2)"])).toBe(
      "Shrimp cube (3)",
    );
  });

  it("keeps the number when the name is as long as it may be", () => {
    const long = "A".repeat(40);
    expect(freeTankName(long, [long])).toBe(`${"A".repeat(36)} (2)`);
  });
});
