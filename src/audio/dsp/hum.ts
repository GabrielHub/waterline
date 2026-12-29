import { Filter } from "./filters";
import { BLOCK, Drift, type Rng, type StereoBlock } from "./math";

/**
 * A pump hums at the mains frequency and its multiples. Ours turns at 55 Hz, between the real 50 and 60,
 * because that is the pad's root note two octaves down: the filter is always in tune with the music.
 */
const ROOT = 55;
const PARTIALS = [0.3, 0.55, 0.1, 0.16, 0.03, 0.05];

/** The filter: motor hum through the cabinet, and the faint rush of water past the impeller. */
export class Hum {
  private readonly phases = new Float64Array(PARTIALS.length);
  private readonly steps: Float64Array;
  private readonly levels = new Float64Array(PARTIALS.length);
  private readonly drifts: Drift[];
  private readonly rush: Filter;

  constructor(rng: Rng, sampleRate: number) {
    this.steps = Float64Array.from(PARTIALS, (_, i) => (2 * Math.PI * ROOT * (i + 1)) / sampleRate);
    this.drifts = PARTIALS.map(() => new Drift(rng, 0.11, sampleRate));
    this.rush = new Filter(sampleRate, 310, 0.9);
  }

  /** Adds the rush of water to one bus and the motor tones to the other. */
  render(noise: StereoBlock, rush: StereoBlock, out: StereoBlock, level: number): void {
    if (level < 0.001) return;
    this.rush.band(noise, rush, 0.0045 * level);
    const { phases, steps, levels } = this;
    for (let i = 0; i < PARTIALS.length; i++) {
      const target = 0.0125 * level * PARTIALS[i] * (0.65 + 0.7 * this.drifts[i].step());
      const slope = (target - levels[i]) / BLOCK;
      // Neighbouring partials lean to opposite sides, which gives the hum a little body.
      const left = i & 1 ? 0.62 : 0.78;
      const right = 1.4 - left;
      // One rotation per partial and frame is cheaper as a recurrence than as calls to Math.sin.
      const c = Math.cos(steps[i]);
      const s = Math.sin(steps[i]);
      let x = Math.cos(phases[i]);
      let y = Math.sin(phases[i]);
      let amp = levels[i];
      for (let n = 0; n < BLOCK; n++) {
        amp += slope;
        out.l[n] += y * amp * left;
        out.r[n] += y * amp * right;
        const next = x * c - y * s;
        y = x * s + y * c;
        x = next;
      }
      levels[i] = target;
      phases[i] = (phases[i] + steps[i] * BLOCK) % (2 * Math.PI);
    }
  }
}
