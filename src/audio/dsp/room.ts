import type { RoomTone } from "../rooms";
import { Filter } from "./filters";
import { BUS, type Grains } from "./grains";
import { Arrivals, BLOCK, Drift, mix, type Rng, Smooth, type StereoBlock } from "./math";
import { addBubble } from "./water";

/** Seconds for one room to melt into the next. */
const CHANGE = 1.6;

/** Longcase clock modes: Hz, level, decay. Two for the brass pallets, two for the wooden case. */
const TICK = [
  [2180, 0.3, 210],
  [3270, 0.14, 330],
  [890, 0.2, 120],
  [196, 0.34, 42],
] as const;

/** Air, weather, clock, birds, city and fire around the tank. Noise is only used where the real source is noise. */
export class Room {
  /** Current values, easing towards the chosen room. */
  private readonly tone: Record<keyof RoomTone, Smooth>;
  private readonly rng: Rng;
  private readonly grains: Grains;
  private readonly sampleRate: number;
  private readonly airFilter: Filter;
  private readonly rainFilter: Filter;
  private readonly roofFilter: Filter;
  private readonly cityFilter: Filter;
  private readonly passFilter: Filter;
  private readonly leafFilter: Filter;
  private readonly fireFilter: Filter;
  private readonly gust: Drift;
  private readonly shower: Drift;
  private readonly traffic: Drift;
  private readonly drops: Arrivals;
  private readonly plinks: Arrivals;
  private readonly embers: Arrivals;
  private beat: number;
  private tock = false;
  private nextSong: number;

  constructor(rng: Rng, grains: Grains, sampleRate: number, tone: RoomTone) {
    this.rng = rng;
    this.grains = grains;
    this.sampleRate = sampleRate;
    const ease = (v: number) => new Smooth(v, CHANGE, sampleRate);
    this.tone = {
      air: ease(tone.air),
      airHz: ease(tone.airHz),
      clock: ease(tone.clock),
      rain: ease(tone.rain),
      songbirds: ease(tone.songbirds),
      blackbird: ease(tone.blackbird),
      city: ease(tone.city),
      breeze: ease(tone.breeze),
      fire: ease(tone.fire),
      decay: ease(tone.decay),
      bright: ease(tone.bright),
    };
    this.airFilter = new Filter(sampleRate, tone.airHz, 0.6);
    this.rainFilter = new Filter(sampleRate, 3400, 0.5);
    this.roofFilter = new Filter(sampleRate, 420, 0.6);
    this.cityFilter = new Filter(sampleRate, 95, 0.6);
    this.passFilter = new Filter(sampleRate, 230, 0.7);
    this.leafFilter = new Filter(sampleRate, 1500, 0.45);
    this.fireFilter = new Filter(sampleRate, 170, 0.7);
    this.gust = new Drift(rng, 0.16, sampleRate);
    this.shower = new Drift(rng, 0.12, sampleRate);
    this.traffic = new Drift(rng, 0.09, sampleRate);
    this.drops = new Arrivals(rng, sampleRate);
    this.plinks = new Arrivals(rng, sampleRate);
    this.embers = new Arrivals(rng, sampleRate);
    this.beat = sampleRate * 0.6;
    this.nextSong = sampleRate * 3;
  }

  get decay(): number {
    return this.tone.decay.value;
  }

  get bright(): number {
    return this.tone.bright.value;
  }

  set(tone: RoomTone): void {
    for (const key of Object.keys(tone) as (keyof RoomTone)[]) this.tone[key].target = tone[key];
  }

  /** Adds steady noise to the room bus and schedules everything that happens as single events. */
  step(noise: StereoBlock, out: StereoBlock): void {
    const { tone } = this;
    for (const key in tone) tone[key as keyof RoomTone].step();
    this.airFilter.tune(tone.airHz.value, 0.6);
    this.airFilter.low(noise, out, 0.012 * tone.air.value);
    this.clockwork(tone.clock.value);
    this.rainfall(tone.rain.value, noise, out);
    this.birds(tone.songbirds.value, tone.blackbird.value);
    this.cityAir(tone.city.value, noise, out);
    this.leaves(tone.breeze.value, noise, out);
    this.hearth(tone.fire.value, noise, out);
  }

  private clockwork(level: number): void {
    this.beat -= BLOCK;
    if (this.beat >= 0) return;
    const { rng, grains } = this;
    this.beat += this.sampleRate;
    this.tock = !this.tock;
    if (level < 0.01) return;
    const tune = this.tock ? 0.84 : 1;
    const amp = 0.03 * level * (this.tock ? 0.85 : 1) * rng.between(0.92, 1.06);
    for (const [hz, part, decay] of TICK) {
      grains.add({
        bus: BUS.room,
        hz: hz * tune,
        decay,
        amp: amp * part,
        pan: -0.45,
        delay: rng.between(0, 0.0015),
      });
      // The escape wheel lands a moment after the pallet lets go.
      grains.add({
        bus: BUS.room,
        hz: hz * tune * 1.12,
        decay: decay * 1.3,
        amp: amp * part * 0.3,
        pan: -0.45,
        delay: 0.034,
      });
    }
  }

  private rainfall(level: number, noise: StereoBlock, out: StereoBlock): void {
    if (level < 0.003) return;
    const { rng, grains } = this;
    const fall = level * (0.55 + 0.7 * this.shower.step());
    this.rainFilter.band(noise, out, 0.0038 * fall);
    this.roofFilter.band(noise, out, 0.004 * fall);
    let at: number;
    while ((at = this.drops.due(110 * fall)) >= 0) {
      grains.add(
        {
          bus: BUS.room,
          hz: rng.octaves(1500, 5600),
          decay: rng.between(320, 900),
          amp: 0.05 * level * rng.next() ** 4,
          pan: rng.between(-1, 1),
        },
        at,
      );
    }
    while ((at = this.plinks.due(1.6 * fall)) >= 0) {
      addBubble(
        grains,
        {
          bus: BUS.room,
          mm: rng.octaves(2.4, 4.6),
          amp: 0.014 * level * rng.between(0.3, 1),
          pan: rng.between(-0.9, 0.9),
          climb: 0.5,
        },
        at,
      );
    }
  }

  private cityAir(level: number, noise: StereoBlock, out: StereoBlock): void {
    if (level < 0.003) return;
    const passing = this.traffic.step() ** 3;
    this.cityFilter.band(noise, out, 0.009 * level);
    this.passFilter.tune(mix(170, 300, passing), 0.7);
    this.passFilter.band(noise, out, 0.012 * level * passing);
  }

  private leaves(level: number, noise: StereoBlock, out: StereoBlock): void {
    if (level < 0.003) return;
    const gust = this.gust.step();
    this.leafFilter.tune(mix(700, 2100, gust), 0.45);
    this.leafFilter.band(noise, out, 0.01 * level * gust * gust);
  }

  private hearth(level: number, noise: StereoBlock, out: StereoBlock): void {
    if (level < 0.003) return;
    const { rng, grains } = this;
    const flare = this.shower.step();
    this.fireFilter.low(noise, out, 0.009 * level * (0.5 + 0.8 * flare));
    let at: number;
    while ((at = this.embers.due(9 * level * (0.2 + 1.3 * flare))) >= 0) {
      const pan = 0.4 + rng.between(-0.2, 0.2);
      const amp = 0.035 * level * rng.next() ** 3;
      const snaps = rng.count(1, 4);
      for (let i = 0; i < snaps; i++) {
        grains.add(
          {
            bus: BUS.room,
            hz: rng.octaves(550, 3600),
            decay: rng.between(260, 900),
            amp: amp * rng.between(0.4, 1),
            pan,
            delay: i * rng.between(0.004, 0.028),
          },
          at,
        );
      }
    }
  }

  private birds(small: number, blackbird: number): void {
    const chance = small + blackbird;
    if (chance < 0.02) return;
    this.nextSong -= BLOCK;
    if (this.nextSong > 0) return;
    const { rng } = this;
    this.nextSong = this.sampleRate * rng.between(5, 13) * (1.6 - 0.6 * Math.min(1, chance));
    const pan = rng.between(-0.85, 0.85);
    const amp = 0.016 * rng.between(0.35, 1) * Math.min(1, chance * 1.4);
    if (rng.next() * chance < blackbird) this.sing(pan, amp);
    else if (rng.next() < 0.5) this.call(pan, amp * 0.8);
    else this.trickle(pan, amp * 0.55);
  }

  private note(
    hz: number,
    seconds: number,
    amp: number,
    pan: number,
    delay: number,
    glide: number,
    bend = 0,
  ): void {
    this.grains.add({
      bus: BUS.far,
      hz,
      decay: 2.6 / seconds,
      amp,
      pan,
      delay,
      glide,
      bend,
      attack: seconds * 0.35,
    });
  }

  /** Blackbird: a few slow, fluted notes with a flourish at the end. */
  private sing(pan: number, amp: number): void {
    const { rng } = this;
    const notes = rng.count(3, 5);
    let delay = 0;
    for (let i = 0; i < notes; i++) {
      const seconds = rng.between(0.13, 0.26);
      const swing = rng.between(-1, 1) * 2600;
      this.note(rng.between(1750, 2650), seconds, amp, pan, delay, swing, (-1.7 * swing) / seconds);
      delay += seconds * rng.between(1, 1.35);
    }
    this.note(rng.between(3300, 4300), 0.07, amp * 0.35, pan, delay, 9000);
    this.note(rng.between(3600, 4600), 0.06, amp * 0.3, pan, delay + 0.075, -11000);
  }

  /** Great tit: two notes, over and over. */
  private call(pan: number, amp: number): void {
    const { rng } = this;
    const high = rng.between(3900, 4500);
    const pairs = rng.count(3, 5);
    for (let i = 0; i < pairs; i++) {
      this.note(high, 0.085, amp, pan, i * 0.31, -1800);
      this.note(high * 0.76, 0.12, amp * 0.9, pan, i * 0.31 + 0.14, 900);
    }
  }

  /** Robin: a thin run of quick notes that falls away. */
  private trickle(pan: number, amp: number): void {
    const { rng } = this;
    const notes = rng.count(6, 11);
    let hz = rng.between(5000, 6200);
    let delay = 0;
    for (let i = 0; i < notes; i++) {
      const seconds = rng.between(0.045, 0.11);
      this.note(hz, seconds, amp * rng.between(0.5, 1), pan, delay, rng.between(-1, 1) * 16000);
      hz = Math.max(2700, hz * rng.between(0.84, 1.04));
      delay += seconds * rng.between(0.9, 1.5);
    }
  }
}
