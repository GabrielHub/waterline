import { BLOCK, type Rng, type StereoBlock } from "./math";

/** Stereo state variable filter (Simper's trapezoidal form), stable while its cutoff moves. */
export class Filter {
  private readonly sampleRate: number;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private k = 1;
  private readonly state = new Float64Array(4);

  constructor(sampleRate: number, hz: number, q = Math.SQRT1_2) {
    this.sampleRate = sampleRate;
    this.tune(hz, q);
  }

  tune(hz: number, q = Math.SQRT1_2): void {
    const g = Math.tan((Math.PI * Math.min(hz, this.sampleRate * 0.45)) / this.sampleRate);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  /** Adds the low-passed input to the output. */
  low(input: StereoBlock, out: StereoBlock, gain: number): void {
    this.channel(input.l, out.l, 0, 0, gain);
    this.channel(input.r, out.r, 2, 0, gain);
  }

  /** Adds the band-passed input to the output. The peak has unity gain. */
  band(input: StereoBlock, out: StereoBlock, gain: number): void {
    this.channel(input.l, out.l, 0, gain * this.k, 0);
    this.channel(input.r, out.r, 2, gain * this.k, 0);
  }

  private channel(x: Float32Array, y: Float32Array, at: number, band: number, low: number): void {
    const { a1, a2, a3, state } = this;
    let s1 = state[at];
    let s2 = state[at + 1];
    for (let n = 0; n < BLOCK; n++) {
      const v3 = x[n] - s2;
      const v1 = a1 * s1 + a2 * v3;
      const v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      y[n] += v1 * band + v2 * low;
    }
    state[at] = s1;
    state[at + 1] = s2;
  }
}

/** Two independent channels of pink noise at about unit RMS (Kellet's three-pole approximation). */
export class PinkNoise {
  readonly out: StereoBlock;
  private readonly seeds: Int32Array;
  private readonly state = new Float64Array(6);

  constructor(rng: Rng, out: StereoBlock) {
    this.out = out;
    this.seeds = new Int32Array([rng.next() * 2 ** 31 || 1, rng.next() * 2 ** 31 || 2]);
  }

  render(): void {
    this.channel(this.out.l, 0);
    this.channel(this.out.r, 1);
  }

  private channel(y: Float32Array, c: number): void {
    const { state, seeds } = this;
    let x = seeds[c];
    let b0 = state[c * 3];
    let b1 = state[c * 3 + 1];
    let b2 = state[c * 3 + 2];
    for (let n = 0; n < BLOCK; n++) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      const w = x / 2147483648;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      y[n] = (b0 + b1 + b2 + w * 0.1848) * 0.8;
    }
    seeds[c] = x;
    state[c * 3] = b0;
    state[c * 3 + 1] = b1;
    state[c * 3 + 2] = b2;
  }
}
