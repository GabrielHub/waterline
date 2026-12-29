import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import { isHarmedBySalt } from "./salt";

describe("isHarmedBySalt", () => {
  let kb: Kb;
  beforeAll(async () => {
    kb = await loadKb();
  });
  const harmed = (id: string): boolean => {
    const species = kb.speciesById.get(id);
    if (!species) throw new Error(`${id} is not in the library.`);
    return isHarmedBySalt(species);
  };

  it("covers the groups that the library names", () => {
    for (const id of ["cherry-shrimp", "nerite-snail", "bronze-corydoras", "kuhli-loach"])
      expect(harmed(id), id).toBe(true);
  });

  it("covers every animal whose own record rules salt out", () => {
    const warned = kb.species.filter((s) => /\b(avoid|not add|keep) salt\b/i.test(s.care));
    expect(warned.length).toBeGreaterThan(0);
    for (const s of warned)
      if (!s.flags.includes("brackish")) expect(harmed(s.id), s.id).toBe(true);
    expect(harmed("elephant-nose-fish")).toBe(true);
    expect(harmed("african-knifefish")).toBe(true);
  });

  it("leaves out hardy fish and those that live in brackish water", () => {
    expect(harmed("guppy")).toBe(false);
    expect(harmed("zebra-danio")).toBe(false);
    for (const s of kb.species)
      if (s.flags.includes("brackish")) expect(isHarmedBySalt(s), s.id).toBe(false);
  });
});
