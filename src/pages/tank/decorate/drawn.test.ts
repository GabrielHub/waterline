import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vite-plus/test";
import type { PlacedItem } from "../../../domain/types";
import { Items } from "../../../sim/world/items";
import { Library } from "../../../sim/world/library";
import type { Mount, ObjectEntry } from "../../../sim/world/library";
import { createShared } from "../../../sim/gl/shared";

/** A tank 60 cm long, 30 cm deep and 40 cm high, with water up to 37 cm and a level bed of 5 cm. */
async function drawn(
  size: [number, number, number],
  mount: unknown,
  place: Partial<PlacedItem> = {},
): Promise<Box3> {
  const lib = new Library();
  const box = new BoxGeometry(...size).translate(0, size[1] / 2, 0);
  const entry: ObjectEntry = { id: "piece", size, ...(mount ? { mount: mount as Mount } : {}) };
  lib.model = async () => new Group().add(new Mesh(box, new MeshStandardMaterial()));
  lib.index = async () => new Map([["piece", entry]]);
  const shared = createShared();
  shared.uTank.value.set(0.3, 0.37, 0.15, 0.4);
  const items = new Items(lib, shared);
  items.floor = () => 0.05;
  const item: PlacedItem = {
    ...{ id: "a", kind: "decor", asset: "piece", x: 0, y: 0, z: 0 },
    ...{ rotY: 0, tiltX: 0, tiltZ: 0, scale: 1, seed: 1 },
    ...place,
  };
  await items.set([item]);
  box.computeBoundingBox();
  return box.boundingBox!.clone().applyMatrix4(items.matrixOf(item));
}

describe("an ornament in a small tank", () => {
  it("never goes through the glass, also from a tank that was saved like that", async () => {
    for (const rotY of [0, 0.6, Math.PI / 2, 4])
      for (const kind of ["decor", "hardscape"] as const) {
        const { min, max } = await drawn([0.7, 0.2, 0.25], null, { kind, rotY, x: 0.2, z: -0.1 });
        expect(Math.max(max.x, -min.x), `${rotY}`).toBeLessThanOrEqual(0.3);
        expect(Math.max(max.z, -min.z), `${rotY}`).toBeLessThanOrEqual(0.15);
      }
  });

  it("ends at the rim, while a branch may rise over it", async () => {
    expect((await drawn([0.1, 0.6, 0.1], null)).max.y).toBeCloseTo(0.4);
    const branch = await drawn([0.1, 0.6, 0.1], null, { kind: "hardscape" });
    expect(branch.max.y).toBeCloseTo(0.65);
  });
});

describe("an ornament that does not stand on the bed", () => {
  const leaf = { type: "glass", anchor: [0, 0.03, -0.045], waterY: 0.07 };
  const log = { type: "surface", anchor: [0, 0.06, -0.04], waterY: 0.06 };

  it("hangs on the glass behind it, below the surface", async () => {
    const { min, max } = await drawn([0.08, 0.03, 0.09], leaf, { x: 0.1, z: 0.1 });
    expect(min.z).toBeCloseTo(-0.15, 5);
    expect(max.y).toBeCloseTo(0.33, 5);
    expect((min.x + max.x) / 2).toBeCloseTo(0.1, 5);
  });

  it("goes to the glass at the side when it is turned", async () => {
    const { min, max } = await drawn([0.08, 0.03, 0.09], leaf, { rotY: Math.PI / 2, z: 0.05 });
    expect(min.x).toBeCloseTo(-0.3, 5);
    expect((min.z + max.z) / 2).toBeCloseTo(0.05, 5);
  });

  it("floats where it was put, with its water line on the surface", async () => {
    const { min, max } = await drawn([0.14, 0.08, 0.08], log, { x: -0.1, z: 0.05, y: 0.2 });
    expect(min.y + 0.06).toBeCloseTo(0.37, 5);
    expect([(min.x + max.x) / 2, (min.z + max.z) / 2].map((v) => v.toFixed(3))).toEqual([
      "-0.100",
      "0.050",
    ]);
    const edge = await drawn([0.14, 0.08, 0.08], log, { x: 0.5 });
    expect(edge.max.x).toBeLessThanOrEqual(0.3);
  });
});
