import { BLOCK, type StereoBlock } from "./math";

/** Where a grain is heard: at the water surface, through the glass, in the room, or far away outside. */
export const BUS = { water: 0, body: 1, room: 2, far: 3 } as const;
export type Bus = (typeof BUS)[keyof typeof BUS];

export interface Grain {
  bus: Bus;
  hz: number;
  /** Exponential decay rate, 1/s. */
  decay: number;
  amp: number;
  /** -1 left .. 1 right */
  pan: number;
  /** Seconds until it sounds. */
  delay?: number;
  /** Pitch slope at the start, Hz per second. */
  glide?: number;
  /** Change of that slope, Hz per second squared. Turns a straight glide into an arc. */
  bend?: number;
  /** Seconds to full level. */
  attack?: number;
}

const CAPACITY = 144;
/** Slots that only one-shots may use, so a tap is never lost in a busy tank. */
const RESERVED = 60;
/** About -90 dBFS after the final trim. */
const SILENT = 1e-5;
/** Slowest and fastest phase step, in cycles per frame. */
const STEP_MIN = 0.0004;
const STEP_MAX = 0.4;

/** A pool of decaying, gliding sine grains. Bubbles, rain, clock ticks and birds are all made of these. */
export class Grains {
  private readonly sampleRate: number;
  private readonly free = new Int16Array(CAPACITY);
  private freeCount = CAPACITY;
  private readonly live = new Uint8Array(CAPACITY);
  private readonly bus = new Uint8Array(CAPACITY);
  private readonly wait = new Float64Array(CAPACITY);
  private readonly phase = new Float64Array(CAPACITY);
  private readonly step = new Float64Array(CAPACITY);
  private readonly slope = new Float64Array(CAPACITY);
  private readonly curve = new Float64Array(CAPACITY);
  private readonly level = new Float64Array(CAPACITY);
  private readonly fall = new Float64Array(CAPACITY);
  private readonly onset = new Float64Array(CAPACITY);
  private readonly onsetFall = new Float64Array(CAPACITY);
  private readonly left = new Float64Array(CAPACITY);
  private readonly right = new Float64Array(CAPACITY);

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    for (let i = 0; i < CAPACITY; i++) this.free[i] = i;
  }

  get active(): number {
    return CAPACITY - this.freeCount;
  }

  /** `at` is the frame inside the current block. Priority grains may use the reserved slots. */
  add(g: Grain, at = 0, priority = false): void {
    if (this.freeCount <= (priority ? 0 : RESERVED)) return;
    const sr = this.sampleRate;
    this.freeCount -= 1;
    const i = this.free[this.freeCount];
    const angle = ((g.pan + 1) * Math.PI) / 4;
    this.live[i] = 1;
    this.bus[i] = g.bus;
    this.wait[i] = Math.floor(at + (g.delay ?? 0) * sr);
    this.phase[i] = 0;
    this.step[i] = g.hz / sr;
    this.slope[i] = (g.glide ?? 0) / (sr * sr);
    this.curve[i] = (g.bend ?? 0) / (sr * sr * sr);
    this.level[i] = g.amp;
    this.fall[i] = Math.exp(-g.decay / sr);
    // The envelope is one decay minus a faster one, which starts at zero and swells without a corner.
    this.onset[i] = g.amp;
    this.onsetFall[i] = Math.exp(-(g.decay + 3 / (g.attack ?? 0.0004)) / sr);
    this.left[i] = Math.cos(angle);
    this.right[i] = Math.sin(angle);
  }

  render(buses: readonly StereoBlock[]): void {
    for (let i = 0; i < CAPACITY; i++) {
      if (this.live[i] === 0) continue;
      const start = this.wait[i];
      if (start >= BLOCK) {
        this.wait[i] = start - BLOCK;
        continue;
      }
      this.wait[i] = 0;
      this.sound(i, start, buses[this.bus[i]]);
      if (this.level[i] < SILENT) {
        this.live[i] = 0;
        this.free[this.freeCount] = i;
        this.freeCount += 1;
      }
    }
  }

  private sound(i: number, start: number, { l, r }: StereoBlock): void {
    const left = this.left[i];
    const right = this.right[i];
    const fall = this.fall[i];
    const onsetFall = this.onsetFall[i];
    const curve = this.curve[i];
    let phase = this.phase[i];
    let step = this.step[i];
    let slope = this.slope[i];
    let level = this.level[i];
    let onset = this.onset[i];
    for (let n = start; n < BLOCK; n++) {
      // Refined parabola: a sine to within 0.1 percent at a fraction of the cost of Math.sin.
      const q = phase - 0.5;
      const y = q < 0 ? q * (-16 * q - 8) : q * (16 * q - 8);
      const v = y * (0.775 + 0.225 * (y < 0 ? -y : y)) * (level - onset);
      l[n] += v * left;
      r[n] += v * right;
      level *= fall;
      onset *= onsetFall;
      slope += curve;
      step += slope;
      phase += step;
      if (phase >= 1) phase -= 1;
    }
    this.phase[i] = phase;
    this.step[i] = Math.min(STEP_MAX, Math.max(STEP_MIN, step));
    this.slope[i] = slope;
    this.level[i] = level;
    this.onset[i] = onset;
  }
}
