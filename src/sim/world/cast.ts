import { FrontSide, Matrix4, Ray, Vector3 } from "three";
import type { BufferGeometry, InstancedMesh, Material, Raycaster } from "three";

interface Shape {
  /** x, y, z of every corner. */
  at: Float32Array;
  /** Three corners per triangle. */
  index: ArrayLike<number>;
}
const shapes = new WeakMap<BufferGeometry, Shape>();

/** The files keep their numbers packed. Unpacking them for every ray is what makes a ray slow. */
function shapeOf(g: BufferGeometry): Shape {
  let s = shapes.get(g);
  if (!s) {
    const p = g.getAttribute("position"),
      at = new Float32Array(p.count * 3);
    for (let n = 0; n < p.count; n++) {
      at[n * 3] = p.getX(n);
      at[n * 3 + 1] = p.getY(n);
      at[n * 3 + 2] = p.getZ(n);
    }
    s = { at, index: g.index?.array ?? Uint32Array.from({ length: p.count }, (_, n) => n) };
    shapes.set(g, s);
  }
  return s;
}

export interface Hit {
  /** Which of the copies. */
  n: number;
  point: Vector3;
  distance: number;
}
const world = new Matrix4(),
  local = new Ray(),
  back = new Matrix4(),
  entry = new Vector3();

/** The first point of any copy of a shape that a ray meets. Looks at triangles only where the ray passes through the box around them. */
export function cast(
  { ray, far }: Raycaster,
  mesh: InstancedMesh,
  skip: (n: number) => boolean,
): Hit | null {
  const g = mesh.geometry,
    { at, index } = shapeOf(g),
    // A closed shape is not seen from within.
    closed = (mesh.material as Material).side === FrontSide;
  if (!g.boundingBox) g.computeBoundingBox();
  let best: Hit | null = null;
  for (let n = 0; n < mesh.count; n++) {
    if (skip(n)) continue;
    mesh.getMatrixAt(n, world);
    world.premultiply(mesh.matrixWorld);
    if (world.determinant() === 0) continue;
    local.origin.copy(ray.origin);
    local.direction.copy(ray.direction);
    // Not made one long again, so that distances stay those of the tank.
    back.copy(world).invert();
    local.origin.applyMatrix4(back);
    const e = back.elements,
      { x: rx, y: ry, z: rz } = ray.direction,
      dx = e[0] * rx + e[4] * ry + e[8] * rz,
      dy = e[1] * rx + e[5] * ry + e[9] * rz,
      dz = e[2] * rx + e[6] * ry + e[10] * rz,
      { x: ox, y: oy, z: oz } = local.origin;
    local.direction.set(dx, dy, dz);
    if (!g.boundingBox!.containsPoint(local.origin) && !local.intersectBox(g.boundingBox!, entry))
      continue;
    let near: number = best?.distance ?? far;
    let found = false;
    for (let k = 0; k < index.length; k += 3) {
      const a = index[k] * 3,
        b = index[k + 1] * 3,
        c = index[k + 2] * 3,
        ax = at[a],
        ay = at[a + 1],
        az = at[a + 2],
        ux = at[b] - ax,
        uy = at[b + 1] - ay,
        uz = at[b + 2] - az,
        vx = at[c] - ax,
        vy = at[c + 1] - ay,
        vz = at[c + 2] - az,
        px = dy * vz - dz * vy,
        py = dz * vx - dx * vz,
        pz = dx * vy - dy * vx,
        det = ux * px + uy * py + uz * pz;
      if (closed ? det <= 0 : det === 0) continue;
      const tx = ox - ax,
        ty = oy - ay,
        tz = oz - az,
        u = (tx * px + ty * py + tz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = ty * uz - tz * uy,
        qy = tz * ux - tx * uz,
        qz = tx * uy - ty * ux,
        v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const t = (vx * qx + vy * qy + vz * qz) / det;
      if (t < 0 || t >= near) continue;
      near = t;
      found = true;
    }
    if (found) best = { n, distance: near, point: ray.at(near, new Vector3()) };
  }
  return best;
}
