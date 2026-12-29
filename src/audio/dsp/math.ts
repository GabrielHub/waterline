/** Every generator works in blocks of this many frames, the size of one Web Audio render quantum. */
export const BLOCK = 128;

export interface StereoBlock {
  l: Float32Array;
  r: Float32Array;
}

export const stereoBlock = (): StereoBlock => ({
  l: new Float32Array(BLOCK),
  r: new Float32Array(BLOCK),
});

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Share of the remaining distance a one-pole smoother covers in one block. */
export const perBlock = (seconds: number, sampleRate: number): number =>
  1 - Math.exp(-BLOCK / (seconds * sampleRate));

/** Seeded xorshift generator, so a render can be repeated exactly. */
export class Rng {
  private readonly state = new Int32Array(1);

  constructor(seed: number) {
    this.state[0] = seed | 0 || 0x5eed;
  }

  /** Uniform in [0, 1). */
  next(): number {
    let x = this.state[0];
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state[0] = x;
    return (x >>> 0) / 4294967296;
  }

  between(low: number, high: number): number {
    return low + (high - low) * this.next();
  }

  /** Whole number, both ends included. */
  count(low: number, high: number): number {
    return Math.floor(this.between(low, high + 1));
  }

  /** Spread evenly over octaves. A skew above 1 favours the low end. */
  octaves(low: number, high: number, skew = 1): number {
    return low * (high / low) ** (this.next() ** skew);
  }
}

/** A value that eases towards its target once per block. */
export class Smooth {
  value: number;
  target: number;
  private readonly k: number;

  constructor(value: number, seconds: number, sampleRate: number) {
    this.value = value;
    this.target = value;
    this.k = perBlock(seconds, sampleRate);
  }

  step(): number {
    this.value += (this.target - this.value) * this.k;
    return this.value;
  }
}

/** Wanders smoothly inside 0..1 at roughly the given rate. Keeps every layer from sounding looped. */
export class Drift {
  private readonly rng: Rng;
  private readonly blocks: number;
  private readonly k: number;
  private wait = 0;
  private target = 0.5;
  private a = 0.5;
  private b = 0.5;

  constructor(rng: Rng, hz: number, sampleRate: number) {
    this.rng = rng;
    this.blocks = sampleRate / BLOCK / hz;
    this.k = perBlock(0.3 / hz, sampleRate);
  }

  step(): number {
    this.wait -= 1;
    if (this.wait <= 0) {
      this.target = this.rng.next();
      this.wait = this.blocks * this.rng.between(0.5, 1.5);
    }
    this.a += (this.target - this.a) * this.k;
    this.b += (this.a - this.b) * this.k;
    return this.b;
  }
}

/**
 * Random arrivals (a Poisson process), sample accurate inside each block. Counts expected arrivals
 * against a random threshold, so it follows a changing rate at once, even from near silence.
 */
export class Arrivals {
  private readonly rng: Rng;
  private readonly sampleRate: number;
  private need: number;
  private at = 0;

  constructor(rng: Rng, sampleRate: number) {
    this.rng = rng;
    this.sampleRate = sampleRate;
    this.need = this.draw();
  }

  /** Frame of the next arrival in this block, or -1 when there are no more. Call until it returns -1. */
  due(perSecond: number): number {
    const perFrame = perSecond / this.sampleRate;
    const left = (BLOCK - this.at) * perFrame;
    if (this.need >= left) {
      this.need -= left;
      this.at = 0;
      return -1;
    }
    this.at += this.need / perFrame;
    this.need = this.draw();
    return this.at;
  }

  private draw(): number {
    return -Math.log(1 - this.rng.next());
  }
}
