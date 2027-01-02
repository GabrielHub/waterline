import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import {
  largestScale,
  materialOfPiece,
  pieceKg,
  pieceLitres,
  pieceOf,
  piecePrice,
  PIECES,
} from "./pieces";

const assets = (["decor", "hardscape"] as const).flatMap((folder) =>
  (JSON.parse(readFileSync(`public/assets/${folder}/index.json`, "utf8")) as { id: string }[]).map(
    ({ id }) => ({ kind: folder, asset: id, scale: 1 }),
  ),
);
let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

describe("what is placed in a tank", () => {
  it("knows everything that can be placed, and a record for each", () => {
    expect(assets.filter(({ asset }) => !Object.hasOwn(PIECES, asset))).toEqual([]);
    for (const { asset } of assets) expect(materialOfPiece(asset, kb), asset).toBeDefined();
    for (const [asset, { materialId }] of Object.entries(PIECES))
      expect(kb.materialsById.has(materialId), asset).toBe(true);
  });

  it("prices and weighs each of them within reason", () => {
    for (const item of assets) {
      const [low, high] = piecePrice(item, kb) ?? [0, 0];
      expect(high, item.asset).toBeGreaterThan(low);
      expect(high, item.asset).toBeLessThan(120);
      expect(pieceKg(item), item.asset).toBeLessThan(10);
    }
  });

  it("finds the stone of another shape, and says when it knows nothing", () => {
    expect(pieceOf("seiryu-d")?.materialId).toBe("seiryu-stone");
    expect(pieceOf("garden-gnome")).toBeUndefined();
    expect(piecePrice({ kind: "decor", asset: "garden-gnome", scale: 1 }, kb)).toBeNull();
  });

  it("stays between the panes at the largest scale, however it is turned", () => {
    const ship = [40, 23, 23];
    expect(largestScale(ship, 0, [30, 50, 30])).toBeCloseTo(0.75);
    expect(largestScale(ship, Math.PI / 2, [90, 50, 30])).toBeCloseTo(0.75);
    expect(largestScale(ship, 0, [90, 11.5, 45])).toBeCloseTo(0.5);
    expect(largestScale(ship, 0, [90, Infinity, 46])).toBeCloseTo(2);
    expect(largestScale(ship, 0, [90, 0, 46])).toBe(0);
  });

  it("grows with its size", () => {
    const at = (scale: number) => pieceLitres({ kind: "hardscape", asset: "seiryu-a", scale });
    expect(at(2)).toBeCloseTo(8 * at(1));
  });
});
