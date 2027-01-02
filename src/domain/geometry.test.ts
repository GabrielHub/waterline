import { describe, expect, it } from "vite-plus/test";
import { defaultDesign } from "./defaults";
import {
  filledWeightKg,
  GLASS_SAFETY,
  glassPane,
  glassThicknessMm,
  grossLitres,
  setupWeight,
  SHAPE_DIMS,
  standWeightKg,
  substrateLitres,
  surfaceAreaCm2,
  tankWeight,
  volumeOf,
  waterLitres,
  weightInput,
} from "./geometry";
import type { TankShape } from "./geometry";
import { pieceLitres } from "./pieces";
import { DIRT_ID } from "./substrate";
import { fixtureTank } from "./testing";

describe("volumeOf", () => {
  it("matches the formula for each shape", () => {
    expect(volumeOf("rectangle", { lengthCm: 60, widthCm: 30, heightCm: 36 })).toBeCloseTo(64.8);
    expect(volumeOf("cube", { sideCm: 30 })).toBeCloseTo(27);
    expect(volumeOf("cylinder", { diameterCm: 40, heightCm: 50 })).toBeCloseTo(62.83, 2);
    expect(volumeOf("half-cylinder", { diameterCm: 40, heightCm: 50 })).toBeCloseTo(31.42, 2);
    expect(volumeOf("hexagon", { sideCm: 20, heightCm: 50 })).toBeCloseTo(51.96, 2);
    expect(volumeOf("corner", { radiusCm: 60, heightCm: 50 })).toBeCloseTo(141.37, 2);
    expect(volumeOf("sphere", { diameterCm: 30 })).toBeCloseTo(14.14, 2);
    expect(
      volumeOf("l-shape", {
        lengthCm: 100,
        widthCm: 80,
        cutLengthCm: 60,
        cutWidthCm: 40,
        heightCm: 50,
      }),
    ).toBeCloseTo(280);
  });

  it("treats a bow as deep as half its length as a half circle", () => {
    const flat = volumeOf("rectangle", { lengthCm: 100, widthCm: 40, heightCm: 50 });
    const bowed = volumeOf("bow-front", { lengthCm: 100, widthCm: 40, bowCm: 50, heightCm: 50 });
    expect(bowed - flat).toBeCloseTo((Math.PI * 50 ** 2 * 50) / 2 / 1000, 5);
    expect(
      volumeOf("bow-front", { lengthCm: 100, widthCm: 40, bowCm: 0, heightCm: 50 }),
    ).toBeCloseTo(flat);
  });

  it("gives zero, never NaN, for missing or impossible dimensions", () => {
    for (const shape of Object.keys(SHAPE_DIMS) as TankShape[]) {
      expect(volumeOf(shape, {})).toBe(0);
      expect(volumeOf(shape, { lengthCm: -5, heightCm: Number.NaN })).toBe(0);
    }
  });
});

describe("the tank", () => {
  const d = fixtureTank({ tank: { lengthCm: 60, widthCm: 30, heightCm: 40, waterGapCm: 2 } });

  it("subtracts the gap, the solid part of the substrate and the hardscape", () => {
    expect(grossLitres(d.tank)).toBeCloseTo(72);
    expect(surfaceAreaCm2(d.tank)).toBe(1800);
    expect(substrateLitres(d.tank, 3, 5)).toBeCloseTo(7.2);
    expect(waterLitres(d)).toBeCloseTo(68.4 - 7.2 * 0.6);
    const rock = {
      id: "r",
      asset: "seiryu-a",
      x: 0,
      y: 0,
      z: 0,
      rotY: 0,
      tiltX: 0,
      tiltZ: 0,
      scale: 2,
      seed: 1,
    };
    const rocky = { ...d, scene: { ...d.scene, items: [{ ...rock, kind: "hardscape" as const }] } };
    expect(waterLitres(d) - waterLitres(rocky)).toBeCloseTo(
      pieceLitres({ ...rock, kind: "hardscape" }),
    );
  });

  it("counts sculpted hills", () => {
    const substrate = { ...d.scene.substrate, sculpt: Array.from({ length: 512 }, () => 2) };
    const hilly = { ...d, scene: { ...d.scene, substrate } };
    expect(waterLitres(d) - waterLitres(hilly)).toBeCloseTo(1800 * 2 * 0.6 * 0.001);
  });

  it("counts the sand cap and sculpted hills without displacing the same water twice", () => {
    const design = { ...d, substrateId: DIRT_ID };
    const soil = { densityKgPerL: 0.4 };
    const sand = { densityKgPerL: 1.6 };
    const plain = tankWeight(design, soil, sand);
    expect(plain.bedKg).toBeCloseTo(3.6 * 0.4 + 3.6 * 1.6);
    expect(plain.waterKg).toBeCloseTo(waterLitres(d));
    const substrate = { ...d.scene.substrate, sculpt: [1, 3] };
    const hilly = { ...design, scene: { ...d.scene, substrate } };
    const raised = tankWeight(hilly, soil, sand);
    expect(raised.bedKg - plain.bedKg).toBeCloseTo(3.6 * 1.6);
    expect(raised.waterKg).toBeCloseTo(waterLitres(hilly));
  });

  it("weighs more than its water, and acrylic weighs less than glass", () => {
    const glass = filledWeightKg(d, { densityKgPerL: 1.5 });
    const acrylic = filledWeightKg(
      { ...d, tank: { ...d.tank, glass: "acrylic" } },
      { densityKgPerL: 1.5 },
    );
    expect(glass).toBeGreaterThan(80);
    expect(glass).toBeLessThan(100);
    expect(acrylic).toBeLessThan(glass);
    expect(filledWeightKg(d, undefined)).toBeCloseTo(glass);
  });

  it("weighs a design and its measurements with one sum", () => {
    const { scene } = d;
    const design = {
      ...defaultDesign(),
      scene: {
        ...defaultDesign().scene,
        // Hills count as well as the slope.
        substrate: { ...scene.substrate, sculpt: Array.from({ length: 512 }, () => 1.5) },
      },
    };
    const soil = { densityKgPerL: 1 };
    const weight = tankWeight(design, soil);
    expect(weight.waterKg).toBeCloseTo(waterLitres(design));
    expect(weight.filledKg).toBeCloseTo(
      weight.waterKg + weight.tankKg + weight.bedKg + weight.rockKg,
    );
    expect(weight.totalKg - weight.filledKg).toBeCloseTo(standWeightKg(design.tank));
    expect(filledWeightKg(design, soil)).toBe(weight.filledKg);
    expect(setupWeight(weightInput(design, soil))).toEqual(weight);
  });

  it("estimates a stand that grows with the tank, within what stands weigh", () => {
    const stand = (lengthCm: number): number => standWeightKg({ ...d.tank, lengthCm });
    expect(stand(30)).toBe(20);
    expect(stand(180)).toBeGreaterThan(stand(120));
    expect(stand(900)).toBe(80);
  });

  it("uses thicker glass for taller and longer tanks", () => {
    expect(glassThicknessMm({ ...d.tank, lengthCm: 40, heightCm: 25 })).toBeLessThanOrEqual(5);
    expect(glassThicknessMm({ ...d.tank, lengthCm: 150, heightCm: 60 })).toBeGreaterThanOrEqual(12);
  });

  it("agrees with the glass calculator, whichever way round the tank stands", () => {
    for (const [frame, edge] of [
      ["black", "braced"],
      ["rimless", "rimless"],
    ] as const)
      for (const [lengthCm, heightCm] of [
        [30, 20],
        [60, 36],
        [90, 45],
        [180, 60],
      ]) {
        const { sheetMm } = glassPane(lengthCm, heightCm, GLASS_SAFETY[edge]);
        const tank = { ...d.tank, frame, lengthCm, widthCm: 20, heightCm };
        expect(glassThicknessMm(tank)).toBe(sheetMm);
        expect(glassThicknessMm({ ...tank, lengthCm: 20, widthCm: lengthCm })).toBe(sheetMm);
      }
  });

  it("never goes below 5 mm without a rim", () => {
    const small = { ...d.tank, lengthCm: 20, widthCm: 20, heightCm: 15 };
    expect(glassThicknessMm({ ...small, frame: "rimless" })).toBe(5);
    expect(glassThicknessMm({ ...small, frame: "black" })).toBe(4);
  });
});
