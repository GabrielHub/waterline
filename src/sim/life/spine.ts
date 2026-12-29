import type { BufferGeometry } from "three";

/** Half extents in body lengths for each of the six links, including its fins. */
export interface FishProfile {
  top: Float32Array;
  bottom: Float32Array;
  side: Float32Array;
  /** Overhang of barbels and fin tips past the two end joints. */
  ends: Float32Array;
  height: number;
  reach: number;
}

/** Read the actual body and fin geometry once, before the renderer makes its lightweight copies. */
export function measureFish(geometry: BufferGeometry[], longFins: boolean): FishProfile {
  const top = new Float32Array(6);
  const bottom = new Float32Array(6);
  const side = new Float32Array(6);
  const ends = new Float32Array(6);
  for (const geo of geometry) {
    const p = geo.getAttribute("position");
    const rig = geo.getAttribute("aData");
    for (let i = 0; i < p.count; i++) {
      const j = Math.min(5, Math.floor(6 * rig.getX(i)));
      const g = rig.getY(i);
      const part = Math.round(10 * rig.getZ(i));
      // Reserve room for the membrane flutter and rowing strokes in the swim shader.
      const trail = (part === 4 ? 0.038 : 0.014) + (longFins ? 0.055 : 0.007);
      const stroke = part === 8 || part === 9 ? 0.055 : part === 6 || part === 7 ? 0.012 : 0;
      const feeler = part === 10 ? g * g : 0;
      top[j] = Math.max(top[j], p.getY(i) + 0.02 * feeler);
      bottom[j] = Math.max(bottom[j], -p.getY(i) + 0.02 * feeler);
      side[j] = Math.max(side[j], Math.abs(p.getZ(i)) + g * g * trail + g * stroke + 0.03 * feeler);
      ends[j] = Math.max(ends[j], Math.abs(p.getX(i)) - 0.5);
    }
  }
  const height = Math.max(...top) + Math.max(...bottom);
  const reach = Math.hypot(0.5, Math.max(...top, ...bottom), Math.max(...side)) + Math.max(...ends);
  return { top, bottom, side, ends, height, reach };
}

/**
 * Six rigid links from the middle of the fish out to the snout and tail. A wave
 * of joint angles travels backwards, growing stronger towards the tail. Bending
 * shortens the chord while leaving the length along the spine unchanged.
 *
 * Packed as six x,z pairs in nose-to-tail order. The middle joint is always
 * (0,0), so it needn't be uploaded. Shared by the body, fins and shadow.
 */
export function spine(
  out: Float32Array,
  offset: number,
  phase: number,
  amplitude: number,
  bend: number,
) {
  for (let sign = -1; sign <= 1; sign += 2) {
    let x = 0;
    let z = 0;
    for (let link = 0; link < 3; link++) {
      const u = 0.5 - (sign * (link + 0.5)) / 6;
      const wave = amplitude * (0.035 + 0.5 * u * u) * Math.cos(phase - 6.1 * u);
      const angle = bend * 1.65 * (0.4 - u) + wave;
      x += (sign * Math.cos(angle)) / 6;
      z += (sign * Math.sin(angle)) / 6;
      const k = offset + (sign > 0 ? 4 - 2 * link : 6 + 2 * link);
      out[k] = x;
      out[k + 1] = z;
    }
  }
}
