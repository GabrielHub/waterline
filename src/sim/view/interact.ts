import { Raycaster, Vector2, Vector3, type PerspectiveCamera } from "three";
import { WATER_IOR } from "../gl/shared";
import type { TankShell } from "../world/tank";

export interface Ray {
  /** Where the line of sight enters the water. */ origin: Vector3;
  direction: Vector3;
  /** Pane it came through, or null under water. */ face: string | null;
}

/** Follows the pointer into the tank along the refracted line of sight, so picks land where things appear to be. */
export class Sight {
  readonly caster = new Raycaster();
  private n = new Vector2();

  into(
    px: number,
    py: number,
    w: number,
    h: number,
    cam: PerspectiveCamera,
    shell: TankShell,
  ): Ray | null {
    this.n.set((px / w) * 2 - 1, 1 - (py / h) * 2);
    this.caster.setFromCamera(this.n, cam);
    const { origin: o, direction: d } = this.caster.ray,
      { L, W, water } = shell.dims;
    this.caster.near = 0;
    this.caster.far = 10;
    if (Math.abs(o.x) < L / 2 && Math.abs(o.z) < W / 2 && o.y > 0 && o.y < water)
      return { origin: o.clone(), direction: d.clone(), face: null };
    for (const f of shell.faces) {
      const k = d.dot(f.normal);
      if (k >= -1e-5) continue;
      const t = (f.point.dot(f.normal) - o.dot(f.normal)) / k,
        p = o.clone().addScaledVector(d, t);
      const e = 1e-4;
      if (
        t < 0 ||
        Math.abs(p.x) > L / 2 + e ||
        Math.abs(p.z) > W / 2 + e ||
        p.y < -e ||
        p.y > water + e
      )
        continue;
      const r = 1 / WATER_IOR,
        c = -k,
        s = r * r * (1 - c * c),
        dir = d
          .clone()
          .multiplyScalar(r)
          .addScaledVector(f.normal, r * c - Math.sqrt(1 - s))
          .normalize();
      this.caster.ray.origin.copy(p);
      this.caster.ray.direction.copy(dir);
      return { origin: p, direction: dir, face: f.name };
    }
    return null;
  }

  /** Aims the caster straight along the line of sight, for whatever stands out of the water. */
  straight(px: number, py: number, w: number, h: number, cam: PerspectiveCamera): Raycaster {
    this.n.set((px / w) * 2 - 1, 1 - (py / h) * 2);
    this.caster.near = 0;
    this.caster.far = 10;
    this.caster.setFromCamera(this.n, cam);
    return this.caster;
  }

  /** Where a point in the water seems to be: the spot on the pane its light passes through on the way to the eye. */
  static apparent(p: Vector3, cam: PerspectiveCamera, shell: TankShell): Vector3 {
    const eye = cam.position,
      { L, W, water } = shell.dims;
    const wet = Math.abs(eye.x) < L / 2 && Math.abs(eye.z) < W / 2 && eye.y > 0 && eye.y < water;
    if (wet || p.y > water) return p.clone();
    let fallback: Vector3 | null = null;
    for (const f of shell.faces) {
      const he = eye.clone().sub(f.point).dot(f.normal),
        hp = Math.max(1e-5, -p.clone().sub(f.point).dot(f.normal));
      if (he <= 1e-4) continue;
      const fe = eye.clone().addScaledVector(f.normal, -he),
        dir = p.clone().addScaledVector(f.normal, hp).sub(fe),
        d = dir.length();
      dir.normalize();
      let x = (d * he) / (he + hp / WATER_IOR);
      for (let i = 0; i < 5; i++) {
        const a = x * x + he * he,
          b = (d - x) * (d - x) + hp * hp;
        const v = x / Math.sqrt(a) - (WATER_IOR * (d - x)) / Math.sqrt(b),
          g = (he * he) / (a * Math.sqrt(a)) + (WATER_IOR * hp * hp) / (b * Math.sqrt(b));
        x = Math.max(0, Math.min(d, x - v / g));
      }
      const c = fe.addScaledVector(dir, x),
        e = 1e-3;
      if (Math.abs(c.x) <= L / 2 + e && Math.abs(c.z) <= W / 2 + e && c.y >= -e && c.y <= water + e)
        return c;
      if (!fallback || f.name === "front") fallback = c;
    }
    return fallback ?? p.clone();
  }

  /** First point on the bed along the ray. */
  static bed(ray: Ray, shell: TankShell, floor: (x: number, z: number) => number): Vector3 | null {
    const { L, W } = shell.dims,
      p = new Vector3();
    const n = Math.ceil(Math.hypot(L, W, shell.dims.water) / 0.01) + 2;
    for (let i = 0; i <= n; i++) {
      p.copy(ray.origin).addScaledVector(ray.direction, i * 0.01);
      const inside = Math.abs(p.x) <= L / 2 + 1e-3 && Math.abs(p.z) <= W / 2 + 1e-3;
      if (!inside) return i === 0 ? null : clampTo(p.addScaledVector(ray.direction, -0.01), L, W);
      if (p.y < floor(p.x, p.z)) {
        let a = Math.max(0, i - 1) * 0.01,
          b = i * 0.01;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) / 2;
          p.copy(ray.origin).addScaledVector(ray.direction, m);
          if (p.y < floor(p.x, p.z)) b = m;
          else a = m;
        }
        return p;
      }
    }
    return null;
  }

  /** Point on the ray halfway through the tank. */
  static middle(ray: Ray, shell: TankShell, floor: (x: number, z: number) => number): Vector3 {
    const { L, W, water } = shell.dims,
      p = new Vector3(),
      q = new Vector3().copy(ray.origin);
    let len = 0;
    const n = Math.ceil(Math.hypot(L, W, water) / 0.015) + 1;
    for (let i = 1; i <= n; i++) {
      p.copy(ray.origin).addScaledVector(ray.direction, i * 0.015);
      if (Math.abs(p.x) > L / 2 || Math.abs(p.z) > W / 2 || p.y > water || p.y < floor(p.x, p.z))
        break;
      len = i * 0.015;
    }
    return q.addScaledVector(ray.direction, len * 0.5);
  }
}

const clampTo = (p: Vector3, L: number, W: number) => {
  p.x = Math.max(-L / 2 + 0.01, Math.min(L / 2 - 0.01, p.x));
  p.z = Math.max(-W / 2 + 0.01, Math.min(W / 2 - 0.01, p.z));
  return p;
};
