import {
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Raycaster,
  TorusKnotGeometry,
  Vector3,
} from "three";
import { expect, it } from "vite-plus/test";
import { cast } from "./cast";

/** A small generator, so that a failure can be repeated. */
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

for (const side of ["closed", "open"] as const)
  it(`meets a ${side} shape where three.js meets it`, () => {
    const next = random(7),
      spread = (by: number) => (next() - 0.5) * by,
      material = new MeshBasicMaterial(side === "open" ? { side: DoubleSide } : {}),
      mesh = new InstancedMesh(new TorusKnotGeometry(0.1, 0.03, 40, 8), material, 4);
    for (let n = 0; n < 4; n++) {
      const turn = new Quaternion(spread(1), spread(1), spread(1), 1).normalize(),
        size = 0.6 + next();
      mesh.setMatrixAt(
        n,
        new Matrix4().compose(
          new Vector3(spread(0.5), spread(0.2), spread(0.5)),
          turn,
          new Vector3(size, size, size),
        ),
      );
    }
    let hits = 0;
    for (let k = 0; k < 900; k++) {
      const from = new Vector3(spread(1), spread(1), spread(1)),
        ray = new Raycaster(from, new Vector3(spread(1), spread(1), spread(1)).normalize()),
        [theirs] = ray.intersectObject(mesh, false),
        ours = cast(ray, mesh, () => false);
      expect(ours?.n).toBe(theirs?.instanceId);
      if (!theirs) continue;
      hits++;
      expect(ours!.distance).toBeCloseTo(theirs.distance, 4);
      expect(ours!.point.distanceTo(theirs.point)).toBeLessThan(1e-4);
    }
    expect(hits).toBeGreaterThan(40);
  });
