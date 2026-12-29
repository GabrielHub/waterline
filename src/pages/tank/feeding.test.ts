import { beforeAll, describe, expect, test } from "vite-plus/test";
import { loadKb } from "../../data";
import type { Kb } from "../../data";
import { defaultDesign } from "../../domain/defaults";
import { pluralName } from "../../domain/names";
import { takersOf } from "./feeding";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const tankOf = (...ids: string[]) => ({
  ...defaultDesign(),
  livestock: ids.map((speciesId) => ({ speciesId, count: 1 })),
});
const named = (id: string) => pluralName(kb.speciesById.get(id)?.name ?? "");

describe("who a food is for", () => {
  test("flakes, pellets and wafers go by where an animal feeds", () => {
    const tank = tankOf("cardinal-tetra", "sterbas-corydoras");
    expect(takersOf("pellets", tank, kb)).toEqual({
      by: "level",
      names: [named("cardinal-tetra")],
    });
    expect(takersOf("wafer", tank, kb)).toEqual({
      by: "level",
      names: [named("sterbas-corydoras")],
    });
  });

  test("bloodworms go by diet, whatever the level", () => {
    const tank = tankOf("cardinal-tetra", "sterbas-corydoras", "nerite-snail");
    expect(takersOf("bloodworms", tank, kb)).toEqual({
      by: "diet",
      names: [named("cardinal-tetra"), named("sterbas-corydoras")],
    });
    expect(takersOf("bloodworms", tankOf("nerite-snail"), kb)).toEqual({ by: "diet", names: [] });
  });

  test("a tank without animals has nobody to name", () => {
    expect(takersOf("flakes", tankOf(), kb)).toBeNull();
  });
});
