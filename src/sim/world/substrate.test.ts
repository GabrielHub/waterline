import { Matrix4, MeshPhysicalMaterial, Raycaster, Vector3 } from "three";
import { expect, it } from "vite-plus/test";
import { createShared } from "../gl/shared";
import { Library } from "./library";
import { Substrate } from "./substrate";

const dims = { L: 0.5, W: 0.25, H: 0.3, water: 0.27, glass: 0.006 };
const gravel = () => {
  const lib = new Library();
  lib.surface = async () => new MeshPhysicalMaterial();
  return Substrate.create(
    dims,
    { asset: "river-gravel", frontCm: 3, backCm: 5, sculpt: [] },
    lib,
    createShared(),
    900,
  );
};

it("keeps contacts on the rendered triangles when sculpting under a weight", async () => {
  const bed = await gravel();
  const x = 0.0073,
    z = -0.0092;
  const ray = new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0));
  const hit = () => ray.intersectObject(bed.surface)[0].point.y;
  bed.brush(x, z, "raise", 4, 1);
  const unpressed = hit();
  expect(bed.height(x, z)).toBeCloseTo(unpressed, 7);
  bed.press(
    new Set([
      {
        x,
        z,
        outline: new Float32Array(24).fill(0.02),
        reach: 0.02,
        depth: 0.009,
        rim: 0.003,
        wide: 0.008,
      },
    ]),
    true,
  );
  expect(bed.height(x, z)).toBeCloseTo(unpressed, 7);
  expect(bed.seen(x, z)).toBeLessThan(unpressed);
  expect(bed.seen(x, z)).toBeCloseTo(hit(), 7);
  bed.brush(x, z, "lower", 8, 10);
  expect(hit()).toBeGreaterThan(0);
  expect(bed.seen(x, z)).toBeCloseTo(hit(), 7);
  bed.dispose();
});

it("closes the bed against the glass and leaves every pebble inside it", async () => {
  const bed = await gravel();
  bed.brush(0.12, dims.W / 2, "raise", 5, 2);
  const top = bed.surface.geometry.getAttribute("position"),
    side = bed.parts[1].mesh.geometry.getAttribute("position"),
    topUV = bed.surface.geometry.getAttribute("uv"),
    sideUV = bed.parts[1].mesh.geometry.getAttribute("uv"),
    v = new Vector3(),
    wall = new Map<string, number>();
  for (let i = 0; i < side.count; i++) wall.set(v.fromBufferAttribute(side, i).toArray().join(), i);
  let seam = 0;
  for (let i = 0; i < top.count; i++) {
    v.fromBufferAttribute(top, i);
    if (Math.abs(v.x) === dims.L / 2 || Math.abs(v.z) === dims.W / 2) {
      const j = wall.get(v.toArray().join());
      if (j === undefined) throw new Error("Gap along the glass");
      seam = Math.max(
        seam,
        Math.abs(topUV.getX(i) - sideUV.getX(j)),
        Math.abs(topUV.getY(i) - sideUV.getY(j)),
      );
    }
  }
  expect(seam).toBeLessThan(1e-6);
  const grains = bed.grains!,
    p = grains.geometry.getAttribute("position"),
    m = new Matrix4();
  let clearance = Infinity;
  for (let i = 0; i < grains.count; i++) {
    grains.getMatrixAt(i, m);
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).applyMatrix4(m);
      clearance = Math.min(clearance, dims.L / 2 - Math.abs(v.x), dims.W / 2 - Math.abs(v.z));
    }
  }
  expect(clearance).toBeGreaterThan(0);
  bed.dispose();
});
