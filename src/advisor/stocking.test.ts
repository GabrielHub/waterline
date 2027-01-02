import { beforeAll, describe, expect, it } from "vite-plus/test";
import { assess } from "../pages/stock/logic/assess";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import { METRIC } from "../domain/units";

/*
 * Ask and the Stock page say the same about a tank that is small for an animal: with care for small fish in ten gallons,
 * and no for what outgrows its tank.
 */

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});

const INCH = 2.54;
const SIZES = { 10: [20, 10, 12], 20: [24, 12, 16], 55: [48, 13, 21] } as const;
const glass = (gallons: keyof typeof SIZES) => {
  const [lengthCm, widthCm, heightCm] = SIZES[gallons].map((inches) => inches * INCH);
  return { ...communityTank().tank, lengthCm, widthCm, heightCm, waterGapCm: 2, lid: true };
};
const tankOf = (gallons: keyof typeof SIZES, speciesId: string, count: number) =>
  communityTank({ tank: glass(gallons), plants: [], livestock: [{ speciesId, count }] });

describe("a tank that is small for its animals", () => {
  it.each([
    [10, "neon-tetra", 8, "care", "maybe", "neon tetras"],
    [55, "oscar", 1, "no", "no", "oscar"],
    [20, "fantail-goldfish", 1, "no", "no", "goldfish"],
  ] as const)(
    "says the same as Stock for %s gallons and %s",
    (gallons, id, count, fit, verdict, name) => {
      const design = tankOf(gallons, id, count);
      const species = desk.kb.speciesById.get(id);
      if (!species) throw new Error(`The library has no ${id}`);
      const empty = { ...design, livestock: [] };
      expect(assess(species, empty, desk.kb, METRIC).fit).toBe(fit);
      expect(desk.ask(`is my tank big enough for my ${name}`, design).verdict).toBe(verdict);
      expect(desk.ask("is my tank big enough for my fish", design).verdict).toBe(verdict);
      expect(desk.ask(`can i add ${count} ${name}`, empty).verdict).toBe(verdict);
      expect(desk.ask(`will ${count} ${name} fit in a ${gallons} gallon tank`).verdict).toBe(
        verdict,
      );
    },
  );

  it("sends nobody away from a tank where care is enough", () => {
    const small = tankOf(10, "neon-tetra", 8);
    expect(desk.ask("which fish should i rehome first", small).headline).not.toMatch(/neon/);
    expect(desk.ask("are my fish happy", small).headline).toMatch(/small for neon tetras/);
    const large = tankOf(55, "oscar", 1);
    expect(desk.ask("which fish should i rehome first", large).headline).toMatch(/oscar/);
  });
});
