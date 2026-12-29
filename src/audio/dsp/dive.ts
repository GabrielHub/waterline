import { Filter } from "./filters";
import { BLOCK, mix, type StereoBlock, stereoBlock } from "./math";

const MASK = 2047;
const TAU = 2 * Math.PI;

/**
 * What hearing does under water. High notes are lost, and because sound reaches both ears almost at once
 * and through the skull, it seems to come from everywhere: muffled and wide.
 */
export class Dive {
  private readonly sampleRate: number;
  private readonly first: Filter;
  private readonly second: Filter;
  private readonly between = stereoBlock();
  private readonly after = stereoBlock();
  private readonly delayL = new Float32Array(MASK + 1);
  private readonly delayR = new Float32Array(MASK + 1);
  private at = 0;
  private sway = 0;
  private depth = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.first = new Filter(sampleRate, 11000, 0.54);
    this.second = new Filter(sampleRate, 11000, 1.31);
  }

  /** Adds the filtered input to the output. Depth runs from 0 (in the room) to 1 (under water). */
  process(input: StereoBlock, out: StereoBlock, depth: number): void {
    const { between, after, delayL, delayR } = this;
    const hz = 11000 * (720 / 11000) ** depth;
    // Two sections with these Q values make a fourth-order Butterworth slope, 24 dB per octave.
    this.first.tune(hz, 0.54);
    this.second.tune(hz, 1.31);
    between.l.fill(0);
    between.r.fill(0);
    after.l.fill(0);
    after.r.fill(0);
    this.first.low(input, between, 1);
    this.second.low(between, after, 1);

    const swayStep = (TAU * 0.13) / this.sampleRate;
    let at = this.at;
    let d = this.depth;
    const slope = (depth - d) / BLOCK;
    for (let n = 0; n < BLOCK; n++) {
      d += slope;
      const l = after.l[n];
      const r = after.r[n];
      delayL[at & MASK] = l;
      delayR[at & MASK] = r;
      const side = 0.5 * (l - r) * (1 + 0.3 * d);
      const mid = 0.5 * (l + r) * (1 - 0.12 * d);
      const echo = 0.5 * d;
      const sway = Math.sin(this.sway + n * swayStep);
      out.l[n] += mid + side + echo * tap(delayR, at - 0.0113 * this.sampleRate - 40 * sway);
      out.r[n] += mid - side + echo * tap(delayL, at - 0.0171 * this.sampleRate + 40 * sway);
      at = (at + 1) & 0x3fffffff;
    }
    this.at = at;
    this.sway = (this.sway + swayStep * BLOCK) % TAU;
    this.depth = depth;
  }
}

/** Reads between two samples of a delay line. */
function tap(line: Float32Array, position: number): number {
  const whole = Math.floor(position);
  return mix(line[whole & MASK], line[(whole + 1) & MASK], position - whole);
}
