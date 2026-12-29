import { describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import { lawOf } from "./law";

describe("lawOf", async () => {
  const kb = await loadKb();
  const of = (id: string): string =>
    lawOf(kb.plantsById.get(id) ?? kb.speciesById.get(id)!).join(" ");

  it("finds the ban in the record of a plant", () => {
    expect(of("water-hyacinth")).toMatch(/European Union/);
    expect(of("cabomba-caroliniana")).toMatch(/EU/);
    expect(of("hygrophila-polysperma")).toMatch(/noxious weed/);
    expect(of("water-lettuce")).toMatch(/Florida/);
  });

  it("finds it in the record of an animal", () => {
    expect(of("mystery-snail")).toMatch(/EU/);
  });

  it("stays silent about everything else", () => {
    for (const id of ["java-fern", "anubias-barteri", "neon-tetra", "betta"])
      expect(of(id), id).toBe("");
  });
});
