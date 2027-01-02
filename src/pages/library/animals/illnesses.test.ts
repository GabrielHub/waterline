import { beforeAll, expect, test } from "vite-plus/test";
import type { Kb, Species } from "../../../data";
import { loadKb } from "../../../data";
import { markIllnesses, NAMED_ILLNESSES } from "./illnesses";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const named = (care: string, group: Species["group"] = "tetra") =>
  markIllnesses(care, group).flatMap(({ problem }) => problem ?? []);

test("every illness has a page", () => {
  for (const id of NAMED_ILLNESSES) expect(kb.problemsById.has(id), id).toBe(true);
});

test("the words stay as they were", () => {
  for (const { care, group } of kb.species)
    expect(
      markIllnesses(care, group)
        .map(({ text }) => text)
        .join(""),
    ).toBe(care);
});

test("an illness is marked once, where it comes up first", () => {
  const care = "Prone to velvet or white spot. Velvet looks like gold dust.";
  expect(markIllnesses(care, "barb")).toEqual([
    { text: "Prone to " },
    { text: "velvet", problem: "velvet" },
    { text: " or " },
    { text: "white spot", problem: "ich" },
    { text: ". Velvet looks like gold dust." },
  ]);
});

test("a colour, an organ and a fish that swells are no illness", () => {
  expect(named("A ruling male turns velvet black.")).toEqual([]);
  expect(named("Its small swim bladder makes it hop along the bottom.")).toEqual([]);
  expect(named("It can bloat, so avoid overfeeding.")).toEqual([]);
  expect(named("Rich food leads to fatal bloat.", "malawi-cichlid")).toEqual(["malawi-bloat"]);
});
