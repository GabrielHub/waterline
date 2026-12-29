import { BLOCK, type StereoBlock, stereoBlock } from "./math";

const LINES = 8;
/** Delay times in seconds at size 1. Uneven spacing avoids a metallic ring. All are longer than one block. */
const TIMES = [0.0297, 0.0331, 0.0373, 0.0419, 0.0461, 0.0503, 0.0547, 0.0593];
/** Two short all-pass stages per side that smear clicks before they enter the network. */
const DIFFUSERS = [
  [0.0047, 0.0127],
  [0.0036, 0.0093],
];
const DIFFUSION = 0.6;
/** Far below hearing. Stops silent tails from decaying into denormal numbers, which are slow to compute. */
const FLOOR = 1e-15;

/** A delay line written and read a block at a time. */
class Line {
  readonly frames: number;
  private readonly data: Float32Array;
  private at = 0;

  constructor(frames: number) {
    this.frames = frames;
    // Whole blocks, so a write never wraps in the middle.
    this.data = new Float32Array(Math.ceil((frames + BLOCK) / BLOCK) * BLOCK);
  }

  read(into: Float32Array): void {
    const { data } = this;
    let from = this.at - this.frames;
    if (from < 0) from += data.length;
    for (let n = 0; n < BLOCK; n++) {
      into[n] = data[from];
      from += 1;
      if (from === data.length) from = 0;
    }
  }

  write(block: Float32Array): void {
    this.data.set(block, this.at);
    this.at = (this.at + BLOCK) % this.data.length;
  }
}

/** Feedback delay network with a Householder matrix: a smooth room tail whose length can change while it plays. */
export class Reverb {
  private readonly sampleRate: number;
  private readonly lines: Line[];
  private readonly taps = Array.from({ length: LINES }, () => new Float32Array(BLOCK));
  private readonly gains = new Float64Array(LINES);
  private readonly damped = new Float64Array(LINES);
  private readonly diffusers: Line[][];
  private readonly input = stereoBlock();
  private readonly past = new Float32Array(BLOCK);
  private readonly sum = new Float32Array(BLOCK);
  private damping = 0;
  private decay = 0;
  private bright = -1;

  constructor(sampleRate: number, size: number) {
    this.sampleRate = sampleRate;
    this.lines = TIMES.map((t) => new Line(Math.round(t * size * sampleRate)));
    this.diffusers = DIFFUSERS.map((side) => side.map((t) => new Line(Math.round(t * sampleRate))));
  }

  /** Decay is the time to fall by 60 dB in seconds. Bright runs from 0 (curtains and carpet) to 1 (bare glass). */
  tune(decay: number, bright: number): void {
    if (Math.abs(decay - this.decay) < 0.004 && Math.abs(bright - this.bright) < 0.004) return;
    this.decay = decay;
    this.bright = bright;
    for (let i = 0; i < LINES; i++)
      this.gains[i] = 10 ** ((-3 * this.lines[i].frames) / (decay * this.sampleRate));
    this.damping = Math.exp((-2 * Math.PI * 1200 * 8 ** bright) / this.sampleRate);
  }

  /** Adds the tail to the output. */
  process(input: StereoBlock, out: StereoBlock, gain: number): void {
    const { lines, taps, sum } = this;
    this.diffuse(input.l, this.input.l, this.diffusers[0]);
    this.diffuse(input.r, this.input.r, this.diffusers[1]);
    sum.fill(0);
    for (let i = 0; i < LINES; i++) this.tap(i);
    for (let i = 0; i < LINES; i++) {
      const tap = taps[i];
      const side = i & 1 ? this.input.r : this.input.l;
      const heard = i & 1 ? out.r : out.l;
      const signed = i & 2 ? -gain : gain;
      for (let n = 0; n < BLOCK; n++) {
        heard[n] += tap[n] * signed;
        tap[n] += side[n] - sum[n] * (2 / LINES);
      }
      lines[i].write(tap);
    }
  }

  /** Reads one line, softened by the walls and shortened by its share of the decay. */
  private tap(i: number): void {
    const { sum, damping } = this;
    const tap = this.taps[i];
    const gain = this.gains[i];
    let held = this.damped[i];
    this.lines[i].read(tap);
    for (let n = 0; n < BLOCK; n++) {
      held = tap[n] + (held - tap[n]) * damping;
      tap[n] = held * gain;
      sum[n] += tap[n];
    }
    this.damped[i] = held;
  }

  private diffuse(x: Float32Array, y: Float32Array, stages: Line[]): void {
    const { past } = this;
    for (let n = 0; n < BLOCK; n++) y[n] = x[n] + FLOOR;
    for (const line of stages) {
      line.read(past);
      for (let n = 0; n < BLOCK; n++) {
        const old = past[n];
        past[n] = y[n] + old * DIFFUSION;
        y[n] = old - past[n] * DIFFUSION;
      }
      line.write(past);
    }
  }
}
