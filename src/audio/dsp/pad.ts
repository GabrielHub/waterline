import { BLOCK, type Rng, type StereoBlock } from "./math";
import { Reverb } from "./reverb";

/** A2. Matches the filter hum, see hum.ts. */
export const PAD_ROOT_HZ = 110;

/**
 * Harmonies as exact frequency ratios to the root (just intonation), so held notes lock together without
 * beating. The first ratio in each is its bass. Every pair inside a harmony is a simple 5-limit ratio.
 */
export const HARMONIES: readonly (readonly number[])[] = [
  [1, 3 / 2, 2, 9 / 4, 5 / 2, 3, 15 / 4],
  [5 / 6, 5 / 4, 5 / 3, 2, 5 / 2, 3],
  [2 / 3, 4 / 3, 5 / 3, 2, 5 / 2, 10 / 3],
  [3 / 4, 3 / 2, 2, 9 / 4, 3, 15 / 4],
];

const VOICES = 8;
const TAU = 2 * Math.PI;
/** Left and right play the same note this far apart, about two cents, for a slow drift across the room. */
const SPREAD = 1.0006;

interface Voice {
  active: boolean;
  ratio: number;
  step: number;
  phaseL: number;
  phaseR: number;
  age: number;
  attack: number;
  hold: number;
  release: number;
  amp: number;
  shine: number;
  pan: number;
  level: number;
}

/** Slow generative music for relax mode: a few long notes at a time, each chosen from the harmony of the moment. */
export class Pad {
  private readonly rng: Rng;
  private readonly sampleRate: number;
  private readonly voices: Voice[];
  private readonly dry: StereoBlock;
  private readonly hall: Reverb;
  private harmony = 0;
  private harmonyLeft = 0;
  private nextNote = 0;
  private lastRatio = 0;
  private tail = 0;

  constructor(rng: Rng, sampleRate: number, dry: StereoBlock) {
    this.rng = rng;
    this.sampleRate = sampleRate;
    this.dry = dry;
    this.hall = new Reverb(sampleRate, 1.9);
    this.hall.tune(6.5, 0.25);
    this.voices = Array.from({ length: VOICES }, () => ({
      active: false,
      ratio: 1,
      step: 0,
      phaseL: 0,
      phaseR: 0,
      age: 0,
      attack: 1,
      hold: 0,
      release: 1,
      amp: 0,
      shine: 0,
      pan: 0,
      level: 0,
    }));
  }

  render(out: StereoBlock, level: number): void {
    if (level > 0.002) {
      this.compose();
      this.tail = this.sampleRate * 9;
    }
    // Nothing left to hear: cost nothing while relax mode is off.
    if (this.tail <= 0) return;
    this.tail -= BLOCK;
    this.dry.l.fill(0);
    this.dry.r.fill(0);
    for (const v of this.voices) if (v.active) this.sound(v, level);
    for (let n = 0; n < BLOCK; n++) {
      out.l[n] += this.dry.l[n] * 0.55;
      out.r[n] += this.dry.r[n] * 0.55;
    }
    this.hall.process(this.dry, out, 0.5);
  }

  private compose(): void {
    const { rng, sampleRate } = this;
    this.harmonyLeft -= BLOCK;
    this.nextNote -= BLOCK;
    if (this.harmonyLeft <= 0) {
      const move = this.tail > 0 ? rng.count(1, HARMONIES.length - 1) : 0;
      this.harmony = (this.harmony + move) % HARMONIES.length;
      this.harmonyLeft = sampleRate * rng.between(26, 44);
      this.play(HARMONIES[this.harmony][0], 1, true);
      this.nextNote = Math.min(this.nextNote, sampleRate * 1.8);
    }
    if (this.nextNote > 0) return;
    this.nextNote = sampleRate * rng.between(2.6, 5.4);
    const ratios = HARMONIES[this.harmony];
    let ratio = ratios[rng.count(1, ratios.length - 1)];
    if (ratio === this.lastRatio) ratio = ratios[1 + (ratios.indexOf(ratio) % (ratios.length - 1))];
    this.play(ratio, rng.between(0.55, 0.9), false);
  }

  private play(ratio: number, amp: number, bass: boolean): void {
    const { rng, sampleRate } = this;
    const voice = this.voices.find((v) => !v.active);
    if (!voice) return;
    if (!bass) this.lastRatio = ratio;
    voice.active = true;
    voice.ratio = ratio;
    voice.step = (TAU * PAD_ROOT_HZ * ratio) / sampleRate;
    voice.phaseL = 0;
    voice.phaseR = 0;
    voice.age = 0;
    voice.attack = sampleRate * (bass ? 4 : rng.between(3, 5));
    voice.hold = sampleRate * (bass ? rng.between(9, 14) : rng.between(1, 4));
    voice.release = sampleRate * (bass ? 9 : rng.between(5, 8));
    // High notes are played more softly, as a pianist would.
    voice.amp = 0.02 * amp * Math.min(1, 1.6 / ratio) ** 0.8;
    voice.shine = rng.between(0.4, 1);
    voice.pan = bass ? 0 : rng.between(-0.55, 0.55);
    voice.level = 0;
  }

  private sound(v: Voice, level: number): void {
    v.age += BLOCK;
    const envelope =
      v.age < v.attack
        ? 0.5 - 0.5 * Math.cos((Math.PI * v.age) / v.attack)
        : 0.5 +
          0.5 *
            Math.cos(Math.PI * Math.min(1, Math.max(0, (v.age - v.attack - v.hold) / v.release)));
    const target = v.amp * envelope * level;
    const slope = (target - v.level) / BLOCK;
    // Overtones open up with the note and close again, like breath.
    const second = 0.24 * v.shine * envelope;
    const third = 0.09 * v.shine * envelope * envelope;
    const left = Math.cos(((v.pan + 1) * Math.PI) / 4);
    const right = Math.sin(((v.pan + 1) * Math.PI) / 4);
    this.channel(this.dry.l, v.phaseL, v.step, v.level * left, slope * left, second, third);
    this.channel(
      this.dry.r,
      v.phaseR,
      v.step * SPREAD,
      v.level * right,
      slope * right,
      second,
      third,
    );
    v.phaseL = (v.phaseL + v.step * BLOCK) % TAU;
    v.phaseR = (v.phaseR + v.step * SPREAD * BLOCK) % TAU;
    v.level = target;
    if (v.age >= v.attack + v.hold + v.release) v.active = false;
  }

  private channel(
    out: Float32Array,
    phase: number,
    step: number,
    from: number,
    slope: number,
    second: number,
    third: number,
  ): void {
    const c = Math.cos(step);
    const s = Math.sin(step);
    let x = Math.cos(phase);
    let y = Math.sin(phase);
    let amp = from;
    for (let n = 0; n < BLOCK; n++) {
      amp += slope;
      // Double and triple angle formulas give both overtones from one oscillator.
      out[n] += amp * y * (1 + second * 2 * x + third * (3 - 4 * y * y));
      const next = x * c - y * s;
      y = x * s + y * c;
      x = next;
    }
  }
}
