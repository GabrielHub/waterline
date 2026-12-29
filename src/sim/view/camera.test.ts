import { describe, expect, it } from "vite-plus/test";
import { Vector3 } from "three";
import { Rig } from "./camera";

const still = (): void => undefined;

function seen(L: number, W: number, H: number, aspect: number, out: boolean) {
  const rig = new Rig();
  rig.resize(900 * aspect, 900);
  rig.setTank({ L, W, H, water: H - 0.05, glass: 0.015 });
  if (out) for (let i = 0; i < 40; i++) rig.zoom(1.3);
  for (let i = 0; i < 400; i++) rig.update(1 / 30, still);
  const corner = new Vector3();
  let inside = true;
  for (const x of [-L / 2, L / 2])
    for (const y of [0, H]) {
      corner.set(x, y, W / 2).project(rig.camera);
      inside &&= Math.abs(corner.x) < 1 && Math.abs(corner.y) < 1;
    }
  return { inside, eye: rig.camera.position.length() };
}

describe("the view around the tank", () => {
  const sizes = [
    [0.2, 0.15, 0.15],
    [0.9, 0.45, 0.45],
    [2.44, 0.61, 0.76],
    [4, 0.6, 0.6],
    [4, 1.5, 1.2],
  ];

  it("starts with the whole tank in the picture on a wide screen", () => {
    for (const [L, W, H] of sizes) expect(seen(L, W, H, 1.6, false).inside).toBe(true);
  });

  it("shows the whole tank from inside the room when zoomed out, on a phone too", () => {
    for (const [L, W, H] of sizes)
      for (const aspect of [0.46, 1, 2.1]) {
        const { inside, eye } = seen(L, W, H, aspect, true);
        expect(inside).toBe(true);
        expect(eye).toBeLessThan(3.8);
      }
  });

  it("clears what stands right before the eye, but nothing as far away as the tank", () => {
    for (const [L, W, H] of sizes) {
      const rig = new Rig();
      rig.setTank({ L, W, H, water: H - 0.05, glass: 0.015 });
      for (const [dx, dy] of [
        [0, 0],
        [4000, 0],
        [-8000, 4000],
        [0, -8000],
      ]) {
        rig.drag(dx, dy, false);
        for (let i = 0; i < 200; i++) rig.update(1 / 30, still);
        const { x, y, z } = rig.camera.position;
        const glass = new Vector3(
          Math.max(-L / 2, Math.min(L / 2, x)),
          Math.max(0, Math.min(H, y)),
          Math.max(-W / 2, Math.min(W / 2, z)),
        ).distanceTo(rig.camera.position);
        expect(rig.clear).toBeGreaterThan(0);
        expect(rig.clear).toBeLessThan(glass);
      }
      rig.set("drift");
      for (let i = 0; i < 60; i++) rig.update(1 / 30, still);
      expect(rig.clear).toBe(0);
    }
  });
});

describe("swimming among plants", () => {
  const dive = () => {
    const rig = new Rig();
    rig.resize(1440, 900);
    rig.setTank({ L: 0.9, W: 0.45, H: 0.45, water: 0.4, glass: 0.015 });
    return rig;
  };
  const gap = (rig: Rig, [x, y, z]: number[]) =>
    rig.camera.position.distanceTo(new Vector3(x, y, z));
  const bush = [0, 0.17, 0.17, 0.09];

  it("begins in open water, beside a plant that stands in the way", () => {
    const rig = dive();
    rig.setThings(new Float32Array(0), new Float32Array(bush));
    rig.set("dive");
    for (let i = 0; i < 40; i++) rig.update(1 / 30, still);
    expect(gap(rig, bush)).toBeGreaterThan(0.09);
  });

  it("is taken out of a plant that a new layout puts there", () => {
    const rig = dive();
    rig.set("dive");
    for (let i = 0; i < 40; i++) rig.update(1 / 30, still);
    expect(gap(rig, bush)).toBeLessThan(0.09);
    rig.setThings(new Float32Array(0), new Float32Array(bush));
    for (let i = 0; i < 90; i++) rig.update(1 / 30, still);
    expect(gap(rig, bush)).toBeGreaterThan(0.09);
  });
});

describe("following an animal", () => {
  const follow = (leaves: number[]) => {
    const rig = new Rig();
    rig.resize(1440, 900);
    rig.setTank({ L: 0.9, W: 0.45, H: 0.45, water: 0.4, glass: 0.015 });
    rig.subject = () => ({
      position: new Vector3(0, 0.2, 0),
      forward: new Vector3(1, 0, 0),
      size: 0.03,
    });
    rig.seek();
    rig.set("follow");
    for (let i = 0; i < 90; i++) rig.update(1 / 30, still);
    const free = rig.camera.position.clone();
    // A plant now stands halfway between the eye and the animal.
    const half = free.clone().lerp(new Vector3(0, 0.2, 0), 0.5);
    rig.leaves = new Float32Array([half.x, half.y, half.z, ...leaves]);
    return { rig, free };
  };

  it("moves to another side when leaves come between", () => {
    const { rig, free } = follow([0.03]);
    for (let i = 0; i < 150; i++) rig.update(1 / 30, still);
    expect(rig.camera.position.distanceTo(free)).toBeGreaterThan(0.03);
  });

  it("stays while the animal is in sight, and for a while on the side that the reader chose", () => {
    const { rig, free } = follow([0]);
    for (let i = 0; i < 150; i++) rig.update(1 / 30, still);
    expect(rig.camera.position.distanceTo(free)).toBeLessThan(0.005);
    rig.drag(40, 0, false);
    for (let i = 0; i < 60; i++) rig.update(1 / 30, still);
    const chosen = rig.camera.position.clone();
    const half = chosen.clone().lerp(new Vector3(0, 0.2, 0), 0.5);
    rig.leaves = new Float32Array([half.x, half.y, half.z, 0.03]);
    for (let i = 0; i < 120; i++) rig.update(1 / 30, still);
    expect(rig.camera.position.distanceTo(chosen)).toBeLessThan(0.005);
  });

  it("thins out what is nearer than the animal, and only while following", () => {
    const { rig } = follow([0]);
    expect(rig.veil).toBeGreaterThan(0);
    expect(rig.veil).toBeLessThan(rig.camera.position.distanceTo(new Vector3(0, 0.2, 0)));
    rig.set("orbit");
    for (let i = 0; i < 90; i++) rig.update(1 / 30, still);
    expect(rig.veil).toBe(0);
  });
});
