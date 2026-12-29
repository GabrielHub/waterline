import { Mood } from "./moods.ts";
import type { Scene, Shoal } from "./scene.ts";
import type { Traits } from "./traits.ts";
import { length2, length3, lerp } from "./maths.ts";

export function newShoal(): Shoal {
  return {
    count: 0,
    formed: 0,
    x: 0,
    y: 0,
    z: 0,
    hx: 1,
    hy: 0,
    hz: 0,
    gx: 0,
    gy: 0,
    gz: 0,
    travelling: true,
    state: 0,
    leg: 0,
    pace: 1,
    spread: 0.05,
    den: new Float32Array(3),
  };
}

/** Next place for the group: usually the other end of the tank, at another depth, clear of rocks. */
function chooseGoal(sc: Scene, shoal: Shoal, t: Traits): void {
  const { field: f, rng } = sc;
  const maxX = Math.max(0.01, f.halfLength - Math.max(t.length, shoal.spread * 0.6) - 0.02);
  const maxZ = Math.max(0.005, f.halfWidth - Math.max(t.length * 0.6, shoal.spread * 0.5) - 0.02);
  const cross = rng.chance(0.8);
  for (let tries = 0; tries < 6; tries++) {
    shoal.gx = cross ? (shoal.x > 0 ? -1 : 1) * rng.range(0.5, 1) * maxX : rng.range(-1, 1) * maxX;
    shoal.gz = rng.range(-1, 1) * maxZ;
    const level = f.level(
      shoal.gx,
      shoal.gz,
      t.grounded ? 0 : rng.range(t.low + 0.08, t.high - 0.08),
    );
    shoal.gy = t.grounded ? level + 0.6 * t.length : lerp(shoal.y, level, 0.75);
    if (f.clearance(shoal.gx, shoal.gy, shoal.gz, 0.08) > 0.02 + 0.4 * t.length) break;
  }
  const travel = length3(shoal.gx - shoal.x, shoal.gy - shoal.y, shoal.gz - shoal.z);
  shoal.pace = rng.range(0.95, 1.25) + 0.45 * t.cohesion * rng.next();
  shoal.leg = 2 + (1.8 * travel) / Math.max(0.004, t.cruise * shoal.pace);
}

/** Measure every group and move its shared intention along. */
export function updateShoals(sc: Scene, dt: number): void {
  const { herd: h, shoals, traits, rng, field: f } = sc;
  for (const s of shoals) {
    s.formed = 0;
    s.count = 0;
  }
  for (let i = 0; i < h.count; i++) {
    if (h.wait[i] > 0) continue;
    const s = shoals[h.stockIndex[i]];
    const t = traits[h.stockIndex[i]];
    s.count++;
    const mood = h.mood[i];
    if (
      t.style === "shoaler"
        ? mood !== Mood.schooling
        : mood === Mood.hiding || mood === Mood.breathing
    )
      continue;
    const k = i * 3;
    if (s.formed === 0) s.x = s.y = s.z = s.hx = s.hy = s.hz = 0;
    s.formed++;
    s.x += h.position[k];
    s.y += h.position[k + 1];
    s.z += h.position[k + 2];
    s.hx += h.forward[k];
    s.hy += h.forward[k + 1];
    s.hz += h.forward[k + 2];
  }
  for (let e = 0; e < shoals.length; e++) {
    const s = shoals[e];
    const t = traits[e];
    if (s.formed > 0) {
      const m = 1 / s.formed;
      s.x *= m;
      s.y *= m;
      s.z *= m;
      s.hx *= m;
      s.hy *= m;
      s.hz *= m;
    }
    if (t.cohesion === 0 || s.count < 2) continue;
    s.spread = 0.62 * Math.cbrt(s.count) * t.spacing * t.length + 0.4 * t.length;
    s.state -= dt;
    s.leg -= dt;
    const resting = t.nocturnal ? sc.night < 0.4 : sc.night > 0.6;
    if (s.state <= 0) {
      s.travelling = !s.travelling;
      s.state = s.travelling
        ? lerp(8, 50, t.cohesion * (1 - t.idle)) * rng.range(0.6, 1.4)
        : (3 + 30 * t.idle) * rng.range(0.5, 1.3) * (1 + 1.5 * sc.calm);
      if (!s.travelling) {
        // Drowsy groups drift towards shelter, low in their part of the water.
        f.shelter(rng, t.length, s.x, s.y, s.z, s.den, 0);
        const low = f.level(s.den[0], s.den[2], t.grounded ? 0 : lerp(t.low, t.high, 0.12) * 0.8);
        s.den[1] = Math.max(low, f.floor(s.den[0], s.den[2]) + t.length * 0.5);
      }
    }
    if (resting && s.travelling) s.state = 0;
    const there =
      length2(s.gx - s.x, s.gz - s.z) < Math.max(0.03, 0.5 * s.spread, 0.12 * f.halfLength);
    if (s.leg <= 0 || (there && s.travelling)) chooseGoal(sc, s, t);
  }
}
