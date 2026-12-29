import { expect, test } from "vite-plus/test";
import decor from "../../../../public/assets/decor/index.json";
import { defaultDesign } from "../../../domain/defaults";
import { fixtureKb } from "../../../domain/planning.fixtures";
import { applyScape, SCAPES } from "./scapes";

test("ornaments of the ready-made layouts stay below the rim and between the panes", () => {
  const models = new Map(decor.map(({ id, size }) => [id, size]));
  const design = defaultDesign();
  for (const [lengthCm, widthCm, heightCm] of [
    [25, 20, 20],
    [20, 20, 25],
    [45, 45, 75],
    [120, 60, 30],
    [200, 60, 50],
  ])
    for (const scape of SCAPES) {
      const tank = { ...design.tank, lengthCm, widthCm, heightCm };
      const { items, substrate } = applyScape(scape, { ...design, tank }, fixtureKb(), () => true);
      const ornaments = items.filter(({ kind }) => kind === "decor");
      expect(ornaments).toHaveLength(scape.ornaments?.length ?? 0);
      for (const { asset, scale } of ornaments) {
        const [wide, tall] = (models.get(asset) ?? []).map((m) => m * 100 * scale);
        expect(substrate.backCm + tall, `${asset} in ${heightCm} cm`).toBeLessThan(heightCm);
        expect(wide, `${asset} in ${lengthCm} cm`).toBeLessThan(lengthCm / 2);
      }
    }
});
