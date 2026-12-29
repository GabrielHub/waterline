import { describe, expect, it } from "vite-plus/test";
import { dentAt, groundOf, outlineOf, printOf, relax, spanOf } from "./dents";
import { bodyOf } from "./falling";
import type { Feet } from "./items";

/** A block 20 by 12 cm. */
const feet: Feet = {
  points: [
    [0.1, 0.06],
    [-0.1, 0.06],
    [0.1, -0.06],
    [-0.1, -0.06],
    [0.1, 0],
    [-0.1, 0],
    [0, 0.06],
    [0, -0.06],
  ],
  below: 0,
};
const stone = bodyOf(
  { kind: "hardscape", asset: "river-boulder", scale: 1 },
  { category: "rock", size: [0.2, 0.15, 0.12] },
);
const wood = bodyOf(
  { kind: "hardscape", asset: "bogwood-stump", scale: 1 },
  { category: "wood", size: [0.2, 0.15, 0.12] },
);
const fern = bodyOf(
  { kind: "plant", asset: "cabomba", scale: 1 },
  { kind: "stem", height: 0.3, spread: 0.17 },
);
const at = { x: 0.1, z: -0.05, rotY: 0, scale: 1 };
const soil = groundOf("aqua-soil");
const CELL = 0.0056;

describe("the bed under a thing", () => {
  it("is hollow under the foot, raised around it and level further away", () => {
    const p = printOf(stone, at, feet, soil, CELL),
      along = Array.from({ length: 60 }, (_, k) => dentAt(p, at.x + k * 0.005, at.z));
    expect(along[0]).toBeCloseTo(-p.depth, 4);
    expect(Math.max(...along)).toBeGreaterThan(p.rim * 0.8);
    // The rim stands just outside the edge, at 10 cm.
    expect(along.indexOf(Math.max(...along)) * 0.005).toBeGreaterThan(0.1);
    expect(along.indexOf(Math.max(...along)) * 0.005).toBeLessThan(0.125);
    expect(dentAt(p, at.x + spanOf(p) + 0.001, at.z)).toBe(0);
    expect(along.at(-1)).toBe(0);
  });

  it("follows the foot when it turns", () => {
    const p = printOf(stone, { ...at, rotY: Math.PI / 2 }, feet, soil, CELL);
    // The long side now lies along z.
    expect(dentAt(p, at.x, at.z + 0.09)).toBeLessThan(0);
    expect(dentAt(p, at.x + 0.09, at.z)).toBeGreaterThanOrEqual(0);
    expect(outlineOf(feet.points, Math.PI / 2, 1, 0)[0]).toBeCloseTo(0.06, 2);
  });

  it("gives way more under stone than under wood, and stays shallow", () => {
    const heavy = printOf(stone, at, feet, soil, CELL).depth,
      light = printOf(wood, at, feet, soil, CELL).depth;
    expect(heavy).toBeGreaterThan(light * 1.5);
    expect(heavy).toBeLessThan(0.012);
    expect(heavy).toBeGreaterThan(0.002);
  });

  it("is a small mound where a plant was put in", () => {
    const p = printOf(fern, at, undefined, soil, CELL);
    expect(dentAt(p, at.x, at.z)).toBeGreaterThan(0.002);
    expect(dentAt(p, at.x + 0.06, at.z)).toBe(0);
  });
});

describe("grains on the move", () => {
  const asked = Float32Array.from([-0.005, 0.003, 0]);

  it("give way at once and roll back slowly, and end exactly level", () => {
    const bed = new Float32Array(3);
    for (let n = 0; n < 24; n++) relax(bed, asked, 1 / 60);
    expect(bed[0]).toBeLessThan(-0.0049);
    const level = new Float32Array(3);
    for (let n = 0; n < 24; n++) relax(bed, level, 1 / 60);
    expect(bed[0]).toBeLessThan(-0.0035);
    let left = 1000;
    while (relax(bed, level, 1 / 60) && left--);
    expect(left).toBeGreaterThan(0);
    expect([...bed].map(Math.abs)).toEqual([0, 0, 0]);
  });

  it("can take any length of time", () => {
    const bed = new Float32Array(3);
    relax(bed, asked, 1e9);
    expect([...bed]).toEqual([...asked]);
    relax(bed, new Float32Array(3), 0);
    expect([...bed]).toEqual([...asked]);
  });
});
