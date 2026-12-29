import {
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from "three";
import { upload } from "../gl/upload";

/** One grain: place, speed, size, how far it has rolled, how long it still lies there. */
const STRIDE = 10;
/** Seconds in which a grain that has come to rest becomes part of the bed again. */
const SINK = 0.7;

export interface GritLook {
  /** Radius of a grain, m. */
  grain: number;
  /** How fast it sinks in still water, m/s. */
  fall: number;
}

/** Loose grains on the move: they hop, roll downhill into hollows, lie still and become part of the bed again. */
export class Grit {
  readonly mesh: InstancedMesh | null;
  readonly look: GritLook;
  count = 0;
  private p: Float32Array;
  private max: number;
  private m = new Matrix4();
  private q = new Quaternion();
  private at = new Vector3();
  private axis = new Vector3();
  private size = new Vector3();

  constructor(
    max: number,
    look: GritLook,
    shape?: { geometry: BufferGeometry; material: Material },
  ) {
    this.max = max;
    this.look = look;
    this.p = new Float32Array(max * STRIDE);
    this.mesh = shape ? new InstancedMesh(shape.geometry, shape.material, max) : null;
    if (!this.mesh) return;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  }

  /** Room left for more grains, 0..1. */
  get room(): number {
    return 1 - this.count / Math.max(1, this.max);
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, size = 1) {
    if (this.count >= this.max) return;
    this.p.set(
      [
        x,
        y,
        z,
        vx,
        vy,
        vz,
        this.look.grain * size,
        0,
        0.7 + Math.random() * 1.6,
        Math.random() * 6.28,
      ],
      this.count++ * STRIDE,
    );
  }

  update(dt: number, floor: (x: number, z: number) => number, halfL: number, halfW: number) {
    const { p, look } = this,
      weight = 5.9,
      hold = weight / (look.fall * look.fall);
    for (let i = 0; i < this.count; i++) {
      const o = i * STRIDE,
        r = p[o + 6],
        ground = floor(p[o], p[o + 2]) + r * 0.3;
      if (p[o + 8] <= 0) {
        // Lying still: it sinks between the others.
        p[o + 8] -= dt;
        p[o + 1] = ground;
        if (p[o + 8] < -SINK) {
          this.count--;
          p.copyWithin(o, this.count * STRIDE, (this.count + 1) * STRIDE);
          i--;
          continue;
        }
      } else {
        const lies = p[o + 1] <= ground + 1e-4 && p[o + 4] <= 0.001;
        let vx = p[o + 3],
          vy = p[o + 4],
          vz = p[o + 5];
        if (lies) {
          // It rolls the way the bed falls, and the others round it slow it down.
          const e = 0.004,
            sx = (floor(p[o] - e, p[o + 2]) - floor(p[o] + e, p[o + 2])) / (2 * e),
            sz = (floor(p[o], p[o + 2] - e) - floor(p[o], p[o + 2] + e)) / (2 * e),
            v = Math.hypot(vx, vz),
            grip = Math.max(0, 1 - (0.55 * dt) / Math.max(1e-4, v));
          vx = vx * grip + sx * weight * 0.4 * dt;
          vz = vz * grip + sz * weight * 0.4 * dt;
          vy = 0;
          if (Math.hypot(vx, vz) < 0.006) p[o + 8] -= dt;
        } else vy -= weight * dt;
        const brake = 1 / (1 + hold * Math.hypot(vx, vy, vz) * dt);
        vx *= brake;
        vy *= brake;
        vz *= brake;
        p[o] += vx * dt;
        p[o + 1] += vy * dt;
        p[o + 2] += vz * dt;
        p[o + 7] += (Math.hypot(vx, vz) / r) * dt;
        for (const [k, half] of [
          [0, halfL],
          [2, halfW],
        ] as const)
          if (Math.abs(p[o + k]) > half - r) {
            p[o + k] = Math.sign(p[o + k]) * (half - r);
            if (k) vz *= -0.3;
            else vx *= -0.3;
          }
        const under = floor(p[o], p[o + 2]) + r * 0.3;
        if (p[o + 1] < under) {
          p[o + 1] = under;
          if (vy < -0.03) {
            vy *= -0.3;
            vx *= 0.7;
            vz *= 0.7;
          } else vy = 0;
        }
        p[o + 3] = vx;
        p[o + 4] = vy;
        p[o + 5] = vz;
      }
      if (this.mesh) this.draw(i, o);
    }
    if (!this.mesh) return;
    this.mesh.count = this.count;
    upload(this.mesh.instanceMatrix, this.count);
  }

  private draw(i: number, o: number) {
    const { p, at, axis, size, q, m } = this,
      a = p[o + 9],
      r = p[o + 6] * (1 + Math.min(0, p[o + 8]) / SINK);
    axis.set(p[o + 5], 0.0003 * Math.cos(a), -p[o + 3]);
    if (axis.lengthSq() < 1e-6) axis.set(Math.cos(a), 0.4, Math.sin(a));
    q.setFromAxisAngle(axis.normalize(), a + p[o + 7]);
    at.set(p[o], p[o + 1] - (p[o + 6] - r) * 0.8, p[o + 2]);
    m.compose(at, q, size.set(r, r * 0.86, r * 0.94));
    this.mesh!.setMatrixAt(i, m);
  }

  clear() {
    this.count = 0;
    if (this.mesh) this.mesh.count = 0;
  }
}
