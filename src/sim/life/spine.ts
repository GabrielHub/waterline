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
