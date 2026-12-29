import { beforeAll, describe, expect, test } from "vite-plus/test";
import { loadKb } from "../../../data";
import type { Kb } from "../../../data";
import { guidesForProblem, guidesForSpecies, NAMED_GUIDES } from "./guides";
import { SPECIAL_GUIDES } from "./problemGuides";

/* The tables name guides and problems by id, so they are compared with the library that ships. */
let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const animal = (id: string): string[] => {
  const species = kb.speciesById.get(id);
  return species ? guidesForSpecies(kb, species).map((g) => g.id) : [];
};
const problem = (id: string): string[] => {
  const found = kb.problemsById.get(id);
  return found ? guidesForProblem(kb, found).map((g) => g.id) : [];
};

describe("related guides", () => {
  test("every guide and problem named in the tables exists", () => {
    expect(NAMED_GUIDES.filter((id) => !kb.articlesById.has(id))).toEqual([]);
    expect(Object.keys(SPECIAL_GUIDES).filter((id) => !kb.problemsById.has(id))).toEqual([]);
  });

  test("every animal and every problem has something to read", () => {
    expect(kb.species.filter((s) => !guidesForSpecies(kb, s).length)).toEqual([]);
    expect(kb.problems.filter((p) => !guidesForProblem(kb, p).length)).toEqual([]);
  });

  test("the guide about the animal itself leads", () => {
    expect(animal("cherry-shrimp")[0]).toBe("shrimp-keeping");
    expect(animal("oscar")).not.toContain("african-cichlid-tanks");
  });

  test("the guide about the problem itself leads, and general advice follows", () => {
    expect(problem("nitrite-poisoning")[0]).toBe("nitrite-and-chloride");
    expect(problem("ich")).toEqual(["quarantine-tank", "fish-first-aid", "stress-signs"]);
  });
});
