import { beforeAll, describe, expect, it } from "vite-plus/test";
import { checkTank, withAdditions } from "../domain/compatibility";
import { defaultDesign } from "../domain/defaults";
import { needsOldTank } from "../domain/order";
import { FACTS, KB_PARTS, loadKb } from ".";
import type { Kb } from ".";
import type { Species } from "./schema";
import { readingMinutes, readTexts } from "./parts";

describe("the parts of the library", () => {
  let facts: Kb;
  let whole: Kb;
  beforeAll(async () => {
    [facts, whole] = await Promise.all([loadKb(FACTS), loadKb(KB_PARTS)]);
  });

  it("hold every record, and the long texts only when they are asked for", async () => {
    expect(facts.species.map((s) => s.id)).toEqual(whole.species.map((s) => s.id));
    const [short, long] = [facts, whole].map((kb) => kb.speciesById.get("neon-tetra"));
    expect(short).toMatchObject({ care: "", sources: [] });
    expect(long?.care).not.toBe("");
    const asked = await loadKb(["species-texts"]);
    expect(asked.speciesById.get("neon-tetra")).toEqual(long);
    expect(asked.plants).toEqual([]);
  });

  it("give the rules the same answers with and without the long texts", () => {
    const design = defaultDesign();
    const issues = (kb: Kb, addition: Parameters<typeof withAdditions>[1][number]) =>
      checkTank(withAdditions(design, [addition]), kb);
    for (const { id } of whole.species.filter((_, i) => i % 9 === 0)) {
      const animal = { speciesId: id, count: 6 };
      expect(issues(facts, animal), id).toEqual(issues(whole, animal));
    }
    const old = (kb: Kb) => kb.species.filter(needsOldTank).map((s) => s.id);
    expect(old(facts)).toEqual(old(whole));
  });
});

describe("what is read from the texts when the library is built", () => {
  const read = (care: string, groupNote = "", more: Partial<Species> = {}) =>
    readTexts({
      name: "Fish",
      care,
      groupNote,
      group: "tetra",
      compatibility: "",
      ...more,
    });

  it("knows an animal that waits for an old tank", () => {
    expect(read("Add it to a mature tank only.").oldTank).toBe(true);
    expect(read("Not for new tanks.").oldTank).toBe(true);
    expect(read("A mature tank brings out its colours.").oldTank).toBeUndefined();
    expect(read("Needs a mature filter.").oldTank).toBeUndefined();
  });

  it("knows what hunts adult shrimp", () => {
    const hunts = (compatibility: string) => read("", "", { compatibility }).huntsShrimp;
    expect(hunts("It hunts dwarf shrimp.")).toBe(true);
    expect(hunts("It eats baby shrimp.")).toBeUndefined();
    expect(hunts("It eats shrimp fry.")).toBeUndefined();
    expect(read("", "", { group: "betta" }).huntsShrimp).toBe(true);
  });

  it("knows how a group swims", () => {
    expect(read("", "Schools tightly in open water.").shoal).toBe("tight");
    expect(read("", "Keeps a loose group.").shoal).toBe("loose");
    expect(read("Swims head-down.").poise).toBe("head-down");
  });

  it("counts at least a minute of reading", () => {
    const guide = (words: number) => ({
      sections: [{ heading: "", body: Array(words).fill("word").join(" ") }],
    });
    expect(readingMinutes(guide(1))).toBe(1);
    expect(readingMinutes(guide(660))).toBe(3);
  });
});
