import { describe, expect, it } from "vite-plus/test";
import { runningTank } from "../../domain/planning.fixtures";
import type { TankDesign } from "../../domain/types";
import { withoutTest, withTest } from "../../domain/water";
import { hasMovedOn, previewOf, undoOf, undoPatch } from "./changes";

const tank = runningTank();
const stock = (counts: Record<string, number>): TankDesign["livestock"] =>
  Object.entries(counts).map(([speciesId, count]) => ({ speciesId, count }));
const countOf = (design: Partial<TankDesign>, id: string): number | undefined =>
  design.livestock?.find((row) => row.speciesId === id)?.count;

describe("undoing a change", () => {
  it("keeps only what changed", () => {
    const after = { ...tank, water: { ...tank.water, tempC: 27 } };
    expect(undoOf(tank, after)).toEqual({
      before: { water: tank.water },
      after: { water: after.water },
    });
  });

  it("takes added animals out again and leaves later edits alone", () => {
    const before = { ...tank, livestock: stock({ "cardinal-tetra": 10, betta: 1 }) };
    const after = { ...tank, livestock: stock({ "cardinal-tetra": 16, betta: 1 }) };
    const since = { ...tank, livestock: stock({ "cardinal-tetra": 18, "cherry-shrimp": 5 }) };
    const undone = undoPatch(since, undoOf(before, after));
    expect(countOf(undone, "cardinal-tetra")).toBe(12);
    expect(countOf(undone, "cherry-shrimp")).toBe(5);
    expect(countOf(undone, "betta")).toBeUndefined();
  });

  it("puts a swapped species back and takes its replacement out", () => {
    const before = { ...tank, livestock: stock({ "tiger-barb": 6 }) };
    const after = { ...tank, livestock: stock({ "cherry-barb": 8 }) };
    expect(undoPatch(after, undoOf(before, after)).livestock).toEqual(stock({ "tiger-barb": 6 }));
  });

  it("never leaves a negative count when the animals are already gone", () => {
    const before = { ...tank, livestock: [] };
    const after = { ...tank, livestock: stock({ betta: 1 }) };
    expect(undoPatch(before, undoOf(before, after)).livestock).toEqual([]);
  });

  it("restores the look of the substrate without touching the decorations", () => {
    const { scene } = tank;
    const after = {
      ...tank,
      substrateId: "pool-filter-sand",
      scene: { ...scene, substrate: { ...scene.substrate, asset: "natural-sand" } },
    };
    const since = { ...after, scene: { ...after.scene, items: [] } };
    const undone = undoPatch(since, undoOf(tank, after));
    expect(undone.substrateId).toBe(tank.substrateId);
    expect(undone.scene?.substrate.asset).toBe(scene.substrate.asset);
    expect(undone.scene?.items).toEqual([]);
  });

  it("removes the water test it saved and keeps newer ones", () => {
    const saved = { id: "a", at: "2026-01-01T00:00:00Z", nitrate: 20 };
    const newer = { id: "b", at: "2026-01-08T00:00:00Z", nitrate: 10 };
    const undo = undoOf({ ...tank, tests: [] }, { ...tank, tests: [saved] });
    expect(undoPatch({ ...tank, tests: [saved, newer] }, undo).tests).toEqual([newer]);
  });

  describe("on a tank that was tested or edited since", () => {
    const water = { ...tank.water, tempC: 21, ph: 7, gh: 8, kh: 5, source: "estimated" as const };
    const planned: TankDesign = { ...tank, tests: [], water: { ...water, measured: [] } };
    const later = { id: "b", at: "2026-01-08T00:00:00Z", ph: 8.4, gh: 18, kh: 12 };

    it("takes back only the temperature", () => {
      const warm = { ...planned, water: { ...planned.water, tempC: 26 } };
      const since = { ...warm, ...withTest(warm, later) };
      const undone = { ...since, ...undoPatch(since, undoOf(planned, warm)) };
      expect(undone.water).toEqual({ ...since.water, tempC: 21 });
      expect(undone.water).toMatchObject({ ph: 8.4, gh: 18, kh: 12, source: "measured" });
    });

    it("goes back to the newest test that is left, or to the plan when there is none", () => {
      const saved = { id: "a", at: "2026-01-01T00:00:00Z", ph: 7.6, gh: 10 };
      const tested = { ...planned, ...withTest(planned, saved) };
      const undo = undoOf(planned, tested);
      expect({ ...tested, ...undoPatch(tested, undo) }).toEqual(planned);
      const since = { ...tested, ...withTest(tested, { ...later, gh: undefined }) };
      expect(undoPatch(since, undo).water).toMatchObject({
        ph: 8.4,
        gh: 8,
        measured: ["ph", "kh"],
      });
    });

    it("leaves other equipment and the size of the tank alone", () => {
      const { equipment, tank: glass } = tank;
      const changed = {
        ...tank,
        equipment: { ...equipment, heaterWatts: 100 },
        tank: { ...glass, lid: !glass.lid },
      };
      const since = {
        ...changed,
        equipment: { ...changed.equipment, turnover: 9 },
        tank: { ...changed.tank, lengthCm: 200 },
      };
      const undone = undoPatch(since, undoOf(tank, changed));
      expect(undone.equipment).toEqual({ ...equipment, turnover: 9 });
      expect(undone.tank).toEqual({ ...glass, lengthCm: 200 });
    });
  });
});

describe("whether an answer still holds", () => {
  it("ignores decorations and the order of the animals", () => {
    const moved = {
      ...tank,
      livestock: [...tank.livestock].reverse(),
      scene: { ...tank.scene, items: [] },
    };
    expect(hasMovedOn(moved, tank, [])).toBe(false);
  });

  it("ignores a test that was saved and deleted again", () => {
    const tested = { ...tank, ...withTest(tank, { id: "slip", at: tank.updatedAt, ph: 9.4 }) };
    expect(hasMovedOn(tested, tank, [])).toBe(true);
    expect(hasMovedOn({ ...tested, ...withoutTest(tested, "slip") }, tank, [])).toBe(false);
  });

  it("notices a change made elsewhere, but not one made from the answer itself", () => {
    const after = { ...tank, livestock: [...tank.livestock, ...stock({ betta: 1 })] };
    expect(hasMovedOn(after, tank, [])).toBe(true);
    expect(hasMovedOn(after, tank, [undoOf(tank, after)])).toBe(false);
  });
});

describe("the preview in the drawing", () => {
  it("draws what stays and outlines what is new", () => {
    const before = { ...tank, livestock: stock({ "cardinal-tetra": 10, "tiger-barb": 6 }) };
    const after = { ...tank, livestock: stock({ "cardinal-tetra": 16, betta: 1 }) };
    const { design, added } = previewOf(before, after);
    expect(design.livestock).toEqual(stock({ "cardinal-tetra": 10 }));
    expect(added).toEqual(stock({ "cardinal-tetra": 6, betta: 1 }));
  });
});
