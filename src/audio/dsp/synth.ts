import type { AmbienceLevels, Blow, OneShot } from "../protocol";
import type { RoomTone } from "../rooms";
import { Dive } from "./dive";
import { Filter, PinkNoise } from "./filters";
import { Grains } from "./grains";
import { Hum } from "./hum";
import { BLOCK, clamp01, mix, Rng, Smooth, type StereoBlock, stereoBlock } from "./math";
import { Pad } from "./pad";
import { Reverb } from "./reverb";
import { Room } from "./room";
import { drop, feed, glassTap, plunge, splash, thud } from "./shots";
import { Water } from "./water";

const SHOTS = { drop, feed, glassTap, splash, thud };
/** A stone the size of a fist, for a blow that nobody has described. */
const FIST: Blow = { size: 0.5, hard: 0.8, air: 0.3, pan: 0 };
/** Overall trim. Leaves a busy tank near -30 dBFS RMS, quiet enough to leave on all evening. */
const TRIM = 3.4;
/** Seconds before another dive may play its rush of bubbles, so hovering at the waterline stays calm. */
const PLUNGE_REST = 4;

/** Straight up to 0.7, then bends towards a ceiling of 0.97. Ordinary levels never reach the bend. */
export function softLimit(x: number): number {
  const over = Math.abs(x) - 0.7;
  return over <= 0 ? x : Math.sign(x) * (0.7 + 0.27 * Math.tanh(over / 0.27));
}

/** The whole soundscape as plain arithmetic: no browser APIs, so it runs the same in a worklet and in tests. */
export class Synth {
  private readonly rng: Rng;
  private readonly sampleRate: number;
  private readonly grains: Grains;
  private readonly noise: PinkNoise;
  private readonly water: Water;
  private readonly room: Room;
  private readonly hum: Hum;
  private readonly pad: Pad;
  private readonly walls: Reverb;
  private readonly dive: Dive;
  private readonly pressure: Filter;
  private readonly surface: Smooth;
  private readonly bubbles: Smooth;
  private readonly underwater: Smooth;
  private readonly padLevel: Smooth;
  /** Same order as BUS in grains.ts. */
  private readonly buses = [stereoBlock(), stereoBlock(), stereoBlock(), stereoBlock()] as const;
  private readonly send = stereoBlock();
  private readonly air = stereoBlock();
  private readonly out = stereoBlock();
  /** Memory of the DC filter: last input and output, left then right. */
  private readonly dc = new Float64Array(4);
  private sincePlunge = Number.POSITIVE_INFINITY;
  private below = false;
  private readonly dcKeep: number;

  constructor(sampleRate: number, seed: number, room: RoomTone, levels: AmbienceLevels) {
    const rng = new Rng(seed);
    this.rng = rng;
    this.sampleRate = sampleRate;
    this.grains = new Grains(sampleRate);
    this.noise = new PinkNoise(rng, stereoBlock());
    this.water = new Water(rng, this.grains, sampleRate);
    this.room = new Room(rng, this.grains, sampleRate, room);
    this.hum = new Hum(rng, sampleRate);
    this.pad = new Pad(rng, sampleRate, stereoBlock());
    this.walls = new Reverb(sampleRate, 0.85);
    this.dive = new Dive(sampleRate);
    this.pressure = new Filter(sampleRate, 105, 0.7);
    this.surface = new Smooth(levels.surface, 0.5, sampleRate);
    this.bubbles = new Smooth(levels.bubbles, 0.5, sampleRate);
    this.underwater = new Smooth(levels.underwater, 0.16, sampleRate);
    this.padLevel = new Smooth(0, 1.8, sampleRate);
    this.below = levels.underwater > 0.5;
    this.dcKeep = Math.exp((-2 * Math.PI * 40) / sampleRate);
  }

  setLevels(surface: number, bubbles: number, underwater: number, pad: number): void {
    this.surface.target = clamp01(surface);
    this.bubbles.target = clamp01(bubbles);
    this.underwater.target = clamp01(underwater);
    this.padLevel.target = clamp01(pad);
  }

  setRoom(tone: RoomTone): void {
    this.room.set(tone);
  }

  play(shot: OneShot, blow = FIST): void {
    SHOTS[shot](this.grains, this.rng, blow);
  }

  /** Fills both channels. Lengths must be a multiple of BLOCK. */
  render(left: Float32Array, right: Float32Array): void {
    for (let at = 0; at < left.length; at += BLOCK) {
      this.renderBlock();
      left.set(this.out.l, at);
      right.set(this.out.r, at);
    }
  }

  private renderBlock(): void {
    const surface = this.surface.step();
    const bubbles = this.bubbles.step();
    const depth = this.underwater.step();
    const pad = this.padLevel.step();
    const [water, body, room, far] = this.buses;
    for (const bus of this.buses) clear(bus);
    clear(this.send);
    clear(this.air);
    clear(this.out);

    this.crossSurface(depth);
    this.noise.render();
    this.water.step(surface, bubbles, depth);
    this.room.step(this.noise.out, room);
    this.grains.render(this.buses);

    // The room fades as the ears go under, while the tank itself comes closer.
    const roomGain = mix(1, 0.2, depth);
    const waterGain = mix(1, 1.15, depth);
    const wet = mix(0.13, 0.3, depth);
    const { send, air, out } = this;
    for (let n = 0; n < BLOCK; n++) {
      send.l[n] = water.l[n] * wet + (room.l[n] * 0.22 + far.l[n] * 0.8) * roomGain;
      send.r[n] = water.r[n] * wet + (room.r[n] * 0.22 + far.r[n] * 0.8) * roomGain;
      air.l[n] = water.l[n] * waterGain + (room.l[n] + far.l[n] * 0.3) * roomGain;
      air.r[n] = water.r[n] * waterGain + (room.r[n] + far.r[n] * 0.3) * roomGain;
    }
    this.walls.tune(this.room.decay, this.room.bright);
    this.walls.process(send, air, 0.6);

    if (depth > 0.002) this.pressure.band(this.noise.out, air, 0.013 * depth);
    // The motor reaches the ear through glass and water, so its tones skip the muffling.
    this.hum.render(this.noise.out, air, body, pumpLevel(surface) * mix(1, 1.7, depth));
    this.dive.process(air, out, depth);
    this.pad.render(out, pad * mix(1, 0.8, depth));
    this.finish(body, out);
  }

  /** A soft rush of bubbles when the camera goes under, but not for every bob at the waterline. */
  private crossSurface(depth: number): void {
    this.sincePlunge += BLOCK / this.sampleRate;
    if (depth < 0.35) this.below = false;
    if (this.below || depth < 0.6) return;
    this.below = true;
    if (this.sincePlunge < PLUNGE_REST) return;
    this.sincePlunge = 0;
    plunge(this.grains, this.rng);
  }

  /** Adds the body bus, removes anything below hearing, trims and limits. */
  private finish(body: StereoBlock, out: StereoBlock): void {
    const keep = this.dcKeep;
    const s = this.dc;
    for (let n = 0; n < BLOCK; n++) {
      const l = (out.l[n] + body.l[n]) * TRIM;
      const r = (out.r[n] + body.r[n]) * TRIM;
      s[1] = keep * (s[1] + l - s[0]);
      s[3] = keep * (s[3] + r - s[2]);
      s[0] = l;
      s[2] = r;
      out.l[n] = softLimit(s[1]);
      out.r[n] = softLimit(s[3]);
    }
  }
}

function clear(b: StereoBlock): void {
  b.l.fill(0);
  b.r.fill(0);
}

/** A still surface means no filter is running, so the pump falls silent with it. */
function pumpLevel(surface: number): number {
  return Math.min(1, surface * 12) * (0.6 + 0.4 * surface);
}
