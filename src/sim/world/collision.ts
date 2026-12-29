import { Vector3, type Mesh } from "three";
import type { ObjectEntry } from "./library";

type Sphere = [number, number, number, number];
type Source = { mesh: Mesh; detail: "near" | "far" | "both" };

// Model-space metres. Keep the authored solids and fill the gaps that a small fish can slip through.
const GAP = 0.002;
const EXTRA = 96;
const cache = new WeakMap<ObjectEntry, Sphere[]>();

/** Branches and narrow pipes can extend well past the handful of spheres shipped with a model.
 * Fit the extra ones once in local coordinates, so every placement shares the same shape. */
export function collisionSpheres(entry: ObjectEntry, sources: Source[]): Sphere[] {
  const original = entry.colliders ?? [];
  const { mount } = entry;
  if (!original.length || (entry.category !== "wood" && (!mount || mount.type === "hand")))
    return original;
  const cached = cache.get(entry);
  if (cached) return cached;
  // Only the part facing into the tank matters, not the hoses and motor behind the glass.
  const back = mount && mount.type !== "substrate" ? mount.anchor[2] : -Infinity;
  const top = mount?.waterY ?? mount?.rimY ?? Infinity;
  // Follow the thickness of the narrowest authored part. Don't plug the spaces between branches.
  const maxRadius = Math.max(0.01, Math.min(...original.map((s) => s[3]), 0.05) * 0.8);
  const spacing = Math.max(0.008, maxRadius * 0.5);
  const samples: Vector3[] = [];
  const gaps: number[] = [];
  const nearest: number[] = [];
  const sample = (p: Vector3) => {
    if (p.y < 0 || p.y > top || p.z < back) return;
    let gap = Infinity,
      closest = 0;
    for (let i = 0; i < original.length; i++) {
      const s = original[i];
      const d = Math.sqrt((p.x - s[0]) ** 2 + (p.y - s[1]) ** 2 + (p.z - s[2]) ** 2) - s[3];
      if (d <= 0) return;
      if (d < gap) {
        gap = d;
        closest = i;
      }
    }
    samples.push(p.clone());
    gaps.push(gap);
    nearest.push(closest);
  };

  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    p = new Vector3();
  for (const { mesh, detail } of sources) {
    if (detail === "far" || /cable/.test(`${mesh.name} ${mesh.parent?.name ?? ""}`)) continue;
    const position = mesh.geometry.getAttribute("position"),
      index = mesh.geometry.index;
    for (let i = 0; i < position.count; i++) sample(p.fromBufferAttribute(position, i));
    // Long triangles on a pipe can span the whole tank without a vertex along the tube.
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      a.fromBufferAttribute(position, index?.getX(i) ?? i);
      b.fromBufferAttribute(position, index?.getX(i + 1) ?? i + 1);
      c.fromBufferAttribute(position, index?.getX(i + 2) ?? i + 2);
      const ab = a.distanceTo(b),
        bc = b.distanceTo(c),
        ca = c.distanceTo(a);
      const rows = Math.ceil(Math.max(ab, bc, ca) / spacing);
      if (rows < 2) continue;
      // Grow rows parallel to the shortest edge. Narrow tubes need only a few samples per row.
      const width = Math.min(ab, bc, ca);
      const tip = width === ab ? c : width === bc ? a : b;
      const left = (tip === a ? b : a).sub(tip);
      const right = (tip === c ? b : c).sub(tip);
      for (let j = 1; j <= rows; j++) {
        const t = j / rows;
        const cols = Math.max(1, Math.ceil((t * width) / spacing));
        for (let k = 0; k <= cols; k++) {
          sample(
            p
              .copy(tip)
              .addScaledVector(left, t * (1 - k / cols))
              .addScaledVector(right, (t * k) / cols),
          );
        }
      }
    }
  }
  // Farthest first, centring each sphere between opposite sides of the same twig or tube.
  const spheres = original.slice();
  for (let count = 0; count < EXTRA; count++) {
    let next = -1;
    for (let i = 0; i < gaps.length; i++)
      if (gaps[i] > GAP && (next < 0 || gaps[i] > gaps[next])) next = i;
    if (next < 0) break;
    const r = Math.min(maxRadius, gaps[next] * 1.5);
    let n = 0;
    p.set(0, 0, 0);
    for (const v of samples) {
      if (v.distanceToSquared(samples[next]) > r * r) continue;
      p.add(v);
      n++;
    }
    p.multiplyScalar(1 / n);
    spheres.push([p.x, p.y, p.z, r]);
    for (let i = 0; i < gaps.length; i++) {
      if (gaps[i] <= 0) continue;
      const d = p.distanceTo(samples[i]) - r;
      if (d < gaps[i]) {
        gaps[i] = d;
        nearest[i] = spheres.length - 1;
      }
    }
  }
  // Close the last slivers at twig tips without widening unrelated branches
  // or changing the original model shared with the placement tools.
  const extra = new Float32Array(spheres.length);
  for (let i = 0; i < gaps.length; i++) {
    const j = nearest[i];
    extra[j] = Math.max(extra[j], Math.min(2 * GAP, gaps[i]));
  }
  for (let j = 0; j < spheres.length; j++) {
    if (!extra[j]) continue;
    const [x, y, z, r] = spheres[j];
    spheres[j] = [x, y, z, r + extra[j]];
  }
  cache.set(entry, spheres);
  return spheres;
}
