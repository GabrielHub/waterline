import { CylinderGeometry, Group, Mesh, Vector3 } from "three";
import { expect, it } from "vite-plus/test";
import type { PlacedItem } from "../../domain/types";
import { createShared } from "../gl/shared";
import { Items } from "./items";
import { Library, type ObjectEntry } from "./library";

const piece: PlacedItem = {
  id: "one",
  kind: "hardscape",
  asset: "fork",
  x: 0.1,
  y: 0,
  z: -0.03,
  rotY: Math.PI / 2,
  tiltX: 0,
  tiltZ: 0,
  scale: 1.2,
  seed: 0,
};

// No vertices between the ends of each branch, as on a long straight pipe.
const tube = (x: number) =>
  new Mesh(new CylinderGeometry(0.004, 0.004, 0.18, 8).translate(x, 0.09, 0));

function scene(entry: ObjectEntry, ...parts: Mesh[]) {
  const lib = new Library();
  lib.index = async () => new Map([[entry.id, entry]]);
  lib.model = async () => new Group().add(...parts);
  return new Items(lib, createShared());
}

function clearance(s: Float32Array, p: Vector3) {
  let nearest = Infinity;
  for (let i = 0; i < s.length; i += 4)
    nearest = Math.min(nearest, Math.hypot(p.x - s[i], p.y - s[i + 1], p.z - s[i + 2]) - s[i + 3]);
  return nearest;
}

it("fills gaps along both branches after moving the wood, leaving the fork open", async () => {
  const items = scene(
    { id: piece.asset, category: "wood", colliders: [[0, 0.01, 0, 0.02]] },
    tube(-0.05),
    tube(0.05),
  );
  await items.set([{ ...piece }]);
  for (const x of [0.1, -0.2]) {
    const item = items.items[0];
    item.x = x;
    items.layout();
    const { solid } = items.volumes();
    const at = (u: number, y: number) =>
      clearance(solid, new Vector3(u, y, 0).applyMatrix4(items.matrixOf(item)));
    for (const side of [-0.05, 0.05])
      for (let y = 0.01; y <= 0.18; y += 0.005) expect(at(side, y)).toBeLessThan(0.005);
    expect(at(0, 0.1)).toBeGreaterThan(0.025);
  }
});

it("shrinks the collision radius with mounted equipment and ignores its trailing cable", async () => {
  const cable = tube(0.13);
  cable.name = "cable";
  const items = scene(
    {
      id: "heater",
      category: "heater",
      size: [0.02, 0.18, 0.02],
      mount: { type: "suction", anchor: [0, 0, -0.02], rimY: 0.2 },
      colliders: [[0, 0.01, 0, 0.01]],
    },
    tube(0),
    cable,
  );
  const heater: PlacedItem = { ...piece, kind: "equipment", asset: "heater", scale: 4 };
  await items.set([heater]);
  const { solid } = items.volumes(),
    transform = items.matrixOf(heater);
  const scale = transform.getMaxScaleOnAxis();
  expect(scale).toBeLessThan(heater.scale);
  expect(solid[3]).toBeCloseTo(0.01 * scale, 6);
  expect(clearance(solid, new Vector3(0, 0.09, 0).applyMatrix4(transform))).toBeLessThan(0.005);
  expect(clearance(solid, new Vector3(0.13, 0.09, 0).applyMatrix4(transform))).toBeGreaterThan(0.1);
});
