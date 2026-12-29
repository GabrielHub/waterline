import { describe, expect, test } from "vite-plus/test";
import { placesBeside, plantScale } from "./plantStage";

const room = { high: 480, wide: 700, depthCm: 44 };

describe("plantScale", () => {
  test("stands at its real height against the depth of the water", () => {
    const { pxPerCm, enlarged } = plantScale(room, { heightCm: 25, widthCm: 20 });
    expect(enlarged).toBe(false);
    expect(pxPerCm * room.depthCm).toBeCloseTo(room.high);
  });
  test("a plant taller than the water still fits", () => {
    const { pxPerCm, enlarged } = plantScale(room, { heightCm: 90, widthCm: 40 });
    expect(enlarged).toBe(false);
    expect(pxPerCm * 90).toBeCloseTo(room.high);
  });
  test("a carpet is shown larger and says so", () => {
    const { pxPerCm, enlarged } = plantScale(room, { heightCm: 4, widthCm: 12 });
    expect(enlarged).toBe(true);
    expect(pxPerCm * 4).toBeGreaterThan(room.high * 0.3);
  });
  test("a floating plant leaves room for the words under it", () => {
    for (const heightCm of [2, 20, 50])
      for (const high of [274, 494]) {
        const { pxPerCm } = plantScale({ ...room, high }, { heightCm, widthCm: 40 }, true);
        expect(high - pxPerCm * heightCm).toBeGreaterThanOrEqual(130 - 1e-6);
      }
  });
  test("never wider than the room", () => {
    for (const widthCm of [5, 40, 120])
      expect(plantScale(room, { heightCm: 12, widthCm }).pxPerCm * widthCm).toBeLessThanOrEqual(
        room.wide + 1e-6,
      );
  });
});

test("the others stand beside the large one", () => {
  const places = placesBeside(12, 0.4);
  expect(places.every((x) => x >= 0 && x <= 1)).toBe(true);
  expect(places.every((x) => x <= 0.3 + 1e-6 || x >= 0.7 - 1e-6)).toBe(true);
  expect(new Set(places.map((x) => x.toFixed(2))).size).toBeGreaterThan(8);
});
