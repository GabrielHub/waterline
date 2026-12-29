import { expect, test } from "vite-plus/test";
import { loadKb } from "../../../data";
import { getAlong } from "../../../domain/additions";
import { runningTank } from "../../../domain/planning.fixtures";
import type { TankDesign } from "../../../domain/types";
import { pictureOf } from "../../../ui";
import { animalFit } from "./fit";
import { animalPool, easyAnimals, lineUp } from "./picks";

const kb = await loadKb();

const offered = (design: TankDesign) =>
  lineUp(animalPool(kb, design), (id) => animalFit(design, kb, kb.speciesById.get(id)!), design);

test("a tank with a betta is offered nobody that quarrels with it, or with each other", () => {
  const design = runningTank({ livestock: [{ speciesId: "betta", count: 1 }] });
  const betta = kb.speciesById.get("betta")!;
  const picks = offered(design);
  expect(picks.length).toBeGreaterThanOrEqual(5);
  for (const s of picks) {
    expect(getAlong(betta, s, design), s.name).toBe(true);
    expect(["betta", "gourami"], s.name).not.toContain(s.group);
    for (const other of picks)
      expect(getAlong(s, other, design), `${s.name}, ${other.name}`).toBe(true);
  }
});

test("a tank that is too full is offered nobody", () => {
  expect(
    offered(runningTank({ livestock: [{ speciesId: "cardinal-tetra", count: 300 }] })),
  ).toEqual([]);
});

test("what is easy anywhere has a picture of its own", () => {
  const picks = easyAnimals(kb);
  expect(picks.length).toBeGreaterThan(8);
  expect(picks.every((s) => pictureOf(s).kind === "own")).toBe(true);
});
