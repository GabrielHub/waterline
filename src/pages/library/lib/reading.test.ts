import { describe, expect, test } from "vite-plus/test";
import { fixtureKb, makeSpecies } from "../../../data/fixtures";
import type { GlossaryTerm } from "../../../data";
import { byLetter, letterId } from "./letters";
import { parseProse } from "./prose";
import { displayName, moneyRange, pictureShare, someOf, varietyName } from "./text";
import { guidesUsing, termsIn } from "./terms";

const term = (name: string): GlossaryTerm => ({
  id: name.toLowerCase(),
  term: name,
  definition: "",
  related: [],
});

describe("guides", () => {
  test("plain text becomes paragraphs, lists and steps", () => {
    expect(parseProse("One.\n\n- a\n- b\n\n1. first\n2. second\nAfter.")).toEqual([
      { type: "paragraph", text: "One." },
      { type: "bullets", items: ["a", "b"] },
      { type: "steps", items: ["first", "second"] },
      { type: "paragraph", text: "After." },
    ]);
    expect(parseProse("")).toEqual([]);
  });

  test("terms are found whole, in reading order, and codes only in capitals", () => {
    const terms = [term("GH"), term("Cycling"), term("Ammonia"), term("Nitrate (NO3)")];
    const text = "Ammonia falls while cycling, and nitrates rise. Night is long.";
    expect(termsIn(text, terms, 5).map((t) => t.id)).toEqual([
      "ammonia",
      "cycling",
      "nitrate (no3)",
    ]);
    expect(termsIn("Low GH water", terms, 5).map((t) => t.id)).toEqual(["gh"]);
  });

  test("no guides is a fine answer", () => {
    expect(guidesUsing(fixtureKb(), term("Cycling"), 4)).toEqual([]);
  });
});

describe("glossary", () => {
  test("letters are in order, with digits first and accents folded", () => {
    const groups = byLetter([term("Zeolite"), term("Éclair"), term("2-stroke"), term("acid")]);
    expect([...groups.keys()]).toEqual(["0-9", "A", "E", "Z"]);
    expect(letterId("A")).toBe("letter-a");
  });
});

describe("words", () => {
  test("a variety does not repeat the animal", () => {
    expect(varietyName("Koi Angelfish", "Freshwater angelfish")).toBe("Koi");
    expect(varietyName("Platinum alligator gar", "Alligator gar")).toBe("Platinum");
    expect(varietyName("Halfmoon", "Betta")).toBe("Halfmoon");
    expect(varietyName("Betta", "Betta")).toBe("Betta");
  });

  test("names keep their trade code and read as a sentence", () => {
    expect(displayName("Zebra Pleco (L046)")).toContain("(L046)");
    expect(displayName("Neon tetra")).toBe("Neon tetra");
  });
  test("one animal is written out", () => {
    const betta = makeSpecies({ id: "betta", name: "Betta" });
    expect(someOf(betta, 1)).toBe("one betta");
    expect(someOf(betta, 3)).toBe("3 bettas");
  });
  test("a price with equal ends is one figure", () => {
    expect(moneyRange([4, 4])).toBe("$4");
    expect(moneyRange([3, 5])).toBe("$3 to $5");
  });
  test("pictures grow with the animal but stay inside their cell", () => {
    expect(pictureShare(2)).toBeLessThan(pictureShare(12));
    expect(pictureShare(300)).toBe(1);
  });
});
