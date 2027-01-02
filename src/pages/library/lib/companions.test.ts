import { expect, test } from "vite-plus/test";
import { loadKb } from "../../../data";
import { runningTank } from "../../../domain/planning.fixtures";
import { getsOn, plausible } from "./companions";

const kb = await loadKb();
const betta = kb.speciesById.get("betta")!;

test("a small tank shows company that can live there with care, as Stock does", () => {
  const design = runningTank({ livestock: [{ speciesId: "betta", count: 1 }] });
  const small = {
    ...design,
    tank: { ...design.tank, lengthCm: 50.8, widthCm: 25.4, heightCm: 30.5 },
  };
  const isShown = (id: string): boolean => {
    const other = kb.speciesById.get(id)!;
    return plausible(betta, other, small) && getsOn(betta, other, small) !== null;
  };
  expect(isShown("ember-tetra")).toBe(true);
  expect(isShown("pygmy-corydoras")).toBe(true);
  expect(isShown("oscar")).toBe(false);
  expect(isShown("tiger-barb")).toBe(false);
});
