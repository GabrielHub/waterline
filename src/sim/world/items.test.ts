import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { describe, expect, it } from "vite-plus/test";
import { createShared } from "../gl/shared";
import { feetOf, Items, sinkOf } from "./items";
import { Library } from "./library";

it("keeps the open spaces in a net in both the tank and its shadow", async () => {
  const lib = new Library();
  const map = new Texture();
  const net = new MeshStandardMaterial({ map, transparent: true, depthWrite: false });
  lib.model = async () => new Group().add(new Mesh(new BoxGeometry(), net));
  lib.index = async () => new Map();
  const items = new Items(lib, createShared());
  await items.prepare("equipment/net");
  const [{ main, shadow }] = items.parts;
  expect(main).toMatchObject({ map, transparent: true, depthWrite: false });
  expect(shadow?.defines.CUT).toBeTruthy();
  expect(shadow?.uniforms.tMap.value).toBe(map);
});

/** A block 20 cm wide, 10 cm high and 12 cm deep whose underside is at y = -below. */
const block = (below = 0) => {
  const box = new BoxGeometry(0.2, 0.1, 0.12);
  box.translate(0, 0.05 - below, 0);
  return feetOf([box]);
};
const at = { x: 0, z: 0, rotY: 0, scale: 1, height: 0.1 };
/** A bed that falls towards the front glass, 1 cm in 10 cm. */
const slope = (_x: number, z: number) => 0.05 - z * 0.1;

/** The largest gap under a corner of the block once it has sunk. */
const gap = (turn: number, scale: number, floor: (x: number, z: number) => number) => {
  const sunk = sinkOf(block(), { ...at, rotY: turn, scale }, floor);
  let most = -Infinity;
  for (const [x, z] of [
    [0.1, 0.06],
    [-0.1, 0.06],
    [0.1, -0.06],
    [-0.1, -0.06],
  ]) {
    const [c, s] = [Math.cos(turn) * scale, Math.sin(turn) * scale];
    most = Math.max(most, floor(0, 0) - sunk - floor(x * c + z * s, z * c - x * s));
  }
  return most;
};

describe("a stone on the bed", () => {
  it("stands on level ground without sinking", () => {
    expect(sinkOf(block(), at, () => 0.05)).toBe(0);
  });

  it("leaves no gap under any side on a slope, however it is turned and scaled", () => {
    for (const turn of [0, 0.7, 1.6, 3, 5.1])
      for (const scale of [0.5, 1, 1.8]) expect(gap(turn, scale, slope)).toBeLessThan(0.0011);
  });

  it("sinks less when the model already reaches below the ground", () => {
    expect(sinkOf(block(0.004), at, slope)).toBeCloseTo(sinkOf(block(), at, slope) - 0.004, 4);
    expect(sinkOf(block(0.03), at, slope)).toBe(0);
  });

  it("does not leave the downhill stone hovering when another has a deeper base", () => {
    const uphill = new BoxGeometry(0.06, 0.06, 0.06).translate(0, 0.02, -0.04),
      downhill = new BoxGeometry(0.03, 0.03, 0.03).translate(0, 0.014, 0.07);
    const sunk = sinkOf(feetOf([uphill, downhill]), at, slope);
    const front = slope(0, 0) - sunk - 0.001;
    expect(front).toBeCloseTo(slope(0, 0.085), 5);
  });

  it("never disappears in a steep bed", () => {
    expect(sinkOf(block(), at, (_x, z) => 0.3 - z * 4)).toBeCloseTo(0.03, 5);
  });
});
