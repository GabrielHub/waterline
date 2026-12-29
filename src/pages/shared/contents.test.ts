import { describe, expect, test } from "vite-plus/test";
import { fixtureKb, runningTank } from "../../domain/planning.fixtures";
import { decodeDesign, encodeDesign } from "../../domain/share";
import { toFix } from "../../domain/toFix";
import { METRIC } from "../../domain/units";
import { contentsOf } from "./contents";

const kb = fixtureKb();

describe("a shared tank", () => {
  test("arrives through the link with its animals", () => {
    const sent = runningTank({ name: "Office tank" });
    const design = decodeDesign(encodeDesign(sent));
    expect(design?.name).toBe("Office tank");
    if (!design) return;
    const { level, missing } = contentsOf(design, kb, METRIC);
    expect(level.perSpecies.map((s) => s.speciesId).sort()).toEqual(
      sent.livestock.map((l) => l.speciesId).sort(),
    );
    expect(missing).toBe(0);
  });

  test("counts what the library does not know instead of failing", () => {
    const [{ id }] = kb.plants;
    const design = runningTank({
      livestock: [
        { speciesId: "cardinal-tetra", count: 8 },
        { speciesId: "made-up-fish", count: 2 },
        { speciesId: "gone", count: 0 },
      ],
      plants: [
        { plantId: id, count: 3 },
        { plantId: "made-up-plant", count: 1 },
      ],
    });
    const { level, plants, missing } = contentsOf(design, kb, METRIC);
    expect(level.perSpecies).toHaveLength(1);
    expect(plants.map((p) => [p.plant.id, p.count])).toEqual([[id, 3]]);
    expect(missing).toBe(2);
  });

  test("is not called the reader’s own, and has as many things to fix as on Stock", () => {
    const design = runningTank({ livestock: [{ speciesId: "cardinal-tetra", count: 90 }] });
    const { fix } = contentsOf(design, kb, METRIC);
    expect(fix.count).toBe(toFix(design, kb, METRIC).count);
    expect(fix.count).toBeGreaterThan(0);
    for (const issue of [...fix.items, ...fix.notes])
      expect(`${issue.title} ${issue.detail} ${issue.fix ?? ""}`).not.toMatch(/\byours?\b/i);
  });
});
