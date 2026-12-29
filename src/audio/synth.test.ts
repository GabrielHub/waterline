import { describe, expect, it } from "vite-plus/test";
import { Grains } from "./dsp/grains";
import { BLOCK, stereoBlock } from "./dsp/math";
import { HARMONIES } from "./dsp/pad";
import { softLimit, Synth } from "./dsp/synth";
import { addBubble, bubbleDecay, minnaertHz } from "./dsp/water";
import type { AmbienceLevels, Blow, OneShot } from "./protocol";
import { roomTone } from "./rooms";

const RATE = 48000;
const STILL: AmbienceLevels = { surface: 0, bubbles: 0, underwater: 0 };

interface Take {
  room?: string;
  levels?: Partial<AmbienceLevels>;
  pad?: number;
  seconds?: number;
  seed?: number;
  /** Seconds at the start that are not measured. */
  skip?: number;
  shots?: [at: number, shot: OneShot, blow?: Blow][];
}

/** Renders without a browser and returns what was heard. */
function take({
  room = "plain",
  levels = {},
  pad = 0,
  seconds = 6,
  seed = 11,
  skip = 1,
  shots = [],
}: Take) {
  const start = { ...STILL, ...levels };
  const synth = new Synth(RATE, seed, roomTone(room, "day"), start);
  synth.setLevels(start.surface, start.bubbles, start.underwater, pad);
  const blocks = Math.floor((seconds * RATE) / BLOCK);
  const left = new Float32Array(blocks * BLOCK);
  const right = new Float32Array(blocks * BLOCK);
  for (let b = 0; b < blocks; b++) {
    for (const [at, shot, blow] of shots)
      if (Math.floor((at * RATE) / BLOCK) === b) synth.play(shot, blow);
    synth.render(
      left.subarray(b * BLOCK, (b + 1) * BLOCK),
      right.subarray(b * BLOCK, (b + 1) * BLOCK),
    );
  }
  return { left: left.subarray(skip * RATE), right: right.subarray(skip * RATE), synth };
}

const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);
const peak = (x: Float32Array) => x.reduce((top, v) => Math.max(top, Math.abs(v)), 0);
const db = (v: number) => 20 * Math.log10(v + 1e-9);

/** Level above a cutoff, through a slope steep enough (36 dB per octave) that the hum does not leak in. */
function above(hz: number, x: Float32Array): number {
  const k = Math.exp((-2 * Math.PI * hz) / RATE);
  let out = x;
  for (let stage = 0; stage < 6; stage++) {
    let low = 0;
    out = out.map((v) => {
      low = v + (low - v) * k;
      return v - low;
    });
  }
  return db(rms(out));
}

/** Strength of one frequency (Goertzel). */
function tone(hz: number, x: Float32Array): number {
  const w = 2 * Math.cos((2 * Math.PI * hz) / RATE);
  let [a, b] = [0, 0];
  for (const v of x) [a, b] = [v + w * a - b, a];
  return (2 * Math.sqrt(Math.max(0, a * a + b * b - w * a * b))) / x.length;
}

function sideToMid({ left, right }: { left: Float32Array; right: Float32Array }): number {
  const side = left.map((v, i) => v - right[i]);
  const mid = left.map((v, i) => v + right[i]);
  return rms(side) / rms(mid);
}

describe("bubbles", () => {
  it("ring at the Minnaert frequency and fade at the damped rate", () => {
    expect(minnaertHz(1)).toBeCloseTo(3260);
    expect(minnaertHz(5)).toBeCloseTo(652);
    expect(bubbleDecay(1)).toBeGreaterThan(bubbleDecay(3));

    const grains = new Grains(RATE);
    const buses = [stereoBlock(), stereoBlock(), stereoBlock(), stereoBlock()];
    addBubble(grains, { mm: 6, amp: 1, pan: 0, climb: 0 });
    const heard: number[] = [];
    for (let b = 0; b < 12; b++) {
      for (const bus of buses) bus.l.fill(0);
      grains.render(buses);
      heard.push(...buses[0].l);
    }
    const crossings = heard.flatMap((v, i) => (i > 0 && heard[i - 1] < 0 && v >= 0 ? [i] : []));
    const period = (crossings[8] - crossings[0]) / 8;
    expect(RATE / period).toBeCloseTo(minnaertHz(6), -1);
  });

  it("give their slot back when they have faded", () => {
    const grains = new Grains(RATE);
    const buses = [stereoBlock(), stereoBlock(), stereoBlock(), stereoBlock()];
    for (let i = 0; i < 500; i++) addBubble(grains, { mm: 2, amp: 0.1, pan: 0 });
    const crowded = grains.active;
    expect(crowded).toBeLessThan(500);
    addBubble(grains, { mm: 2, amp: 0.1, pan: 0 }, 0, true);
    expect(grains.active).toBe(crowded + 1);
    for (let b = 0; b < 60; b++) grains.render(buses);
    expect(grains.active).toBe(0);
  });
});

describe("the soundscape", { timeout: 30_000 }, () => {
  it("repeats exactly for the same seed", () => {
    const options = { levels: { surface: 0.5, bubbles: 0.4 }, seconds: 2, room: "conservatory" };
    expect(take(options).left).toEqual(take(options).left);
    expect(take({ ...options, seed: 12 }).left).not.toEqual(take(options).left);
  });

  it("sits at a restful level", () => {
    const { left } = take({ room: "study", levels: { surface: 0.5 }, seconds: 10 });
    expect(db(rms(left))).toBeGreaterThan(-42);
    expect(db(rms(left))).toBeLessThan(-26);
    expect(peak(left)).toBeLessThan(0.5);
  });

  it("never clips, even with everything on and one-shots piled up", () => {
    const boulder = { size: 1, hard: 1, air: 1, pan: 0 };
    const shots = Array.from({ length: 50 }, (_, i): [number, OneShot, Blow] => [
      1.5 + i * 0.05,
      (["drop", "feed", "glassTap", "splash", "thud"] as const)[i % 5],
      boulder,
    ]);
    for (const underwater of [0, 1]) {
      const { left, right } = take({
        room: "conservatory",
        levels: { surface: 1, bubbles: 1, underwater },
        pad: 1,
        seconds: 8,
        shots,
      });
      expect(Math.max(peak(left), peak(right))).toBeLessThan(0.98);
      expect([...left, ...right].every(Number.isFinite)).toBe(true);
    }
  });

  it("gets livelier with the outflow and the air stone", () => {
    const still = above(400, take({}).left);
    const some = above(400, take({ levels: { surface: 0.25 } }).left);
    const strong = above(400, take({ levels: { surface: 1 } }).left);
    const air = above(400, take({ levels: { bubbles: 0.8 } }).left);
    expect(some).toBeGreaterThan(still + 6);
    expect(strong).toBeGreaterThan(some + 5);
    expect(air).toBeGreaterThan(still + 10);
  });

  it("is muffled and wider under water", () => {
    const levels = { surface: 0.7, bubbles: 0.6 };
    const dry = take({ levels, seconds: 6 });
    const under = take({ levels: { ...levels, underwater: 1 }, seconds: 6 });
    expect(above(3000, under.left)).toBeLessThan(above(3000, dry.left) - 25);
    expect(sideToMid(under)).toBeGreaterThan(sideToMid(dry) * 1.25);
  });

  it("moves between levels without a jump", () => {
    const synth = new Synth(RATE, 5, roomTone("study", "evening"), {
      surface: 0.6,
      bubbles: 0,
      underwater: 0,
    });
    const left = new Float32Array(BLOCK);
    const right = new Float32Array(BLOCK);
    let last = 0;
    let jump = 0;
    for (let b = 0; b < 1500; b++) {
      const depth = b > 700 && b < 1100 ? 1 : 0;
      synth.setLevels(0.6, 0, depth, 0);
      synth.render(left, right);
      jump = Math.max(jump, Math.abs(left[0] - last));
      last = left[BLOCK - 1];
    }
    expect(jump).toBeLessThan(0.12);
  });

  it("plays the pad on just intervals and falls silent again", () => {
    const { left, synth } = take({ pad: 1, seconds: 12, skip: 4 });
    // The first bass note is the root, 110 Hz. The semitone above it must be all but absent.
    expect(tone(110, left)).toBeGreaterThan(8 * tone(116.5, left));
    // Exact ratios of small whole numbers, so every one of them divides by a twelfth.
    for (const ratio of HARMONIES.flat()) expect(ratio * 12).toBeCloseTo(Math.round(ratio * 12), 9);

    synth.setLevels(0, 0, 0, 0);
    const l = new Float32Array(BLOCK * 375 * 16);
    const r = new Float32Array(l.length);
    synth.render(l, r);
    const quiet = take({ seconds: 12, skip: 4 }).left;
    expect(tone(110, l.subarray(-RATE * 2))).toBeLessThan(tone(110, left) / 8);
    expect(db(rms(l.subarray(-RATE * 2)))).toBeLessThan(db(rms(quiet)) + 2);
  });

  it("makes every one-shot stand out from a still tank", () => {
    const still = peak(take({ seconds: 3 }).left);
    for (const shot of ["drop", "feed", "glassTap", "splash", "thud"] as const) {
      const heard = peak(take({ seconds: 3, shots: [[1.2, shot]] }).left);
      expect(heard, shot).toBeGreaterThan(still * 2.5);
      expect(heard, shot).toBeLessThan(0.6);
    }
  });

  it("makes large things splash and land louder and deeper than small ones", () => {
    const blow = (size: number): Blow => ({ size, hard: 1, air: 0.3, pan: 0 });
    for (const shot of ["splash", "thud"] as const) {
      const [small, large] = [0.1, 1].map(
        (size) => take({ seconds: 2.5, shots: [[1.2, shot, blow(size)]] }).left,
      );
      expect(peak(large), shot).toBeGreaterThan(peak(small) * 1.3);
      expect(peak(large), shot).toBeLessThan(0.75);
      const deep = (x: Float32Array) => rms(x) / (10 ** (above(500, x) / 20) + 1e-9);
      expect(deep(large), shot).toBeGreaterThan(deep(small));
    }
  });
});

describe("softLimit", () => {
  it("leaves ordinary levels alone and never reaches full scale", () => {
    expect(softLimit(0.5)).toBe(0.5);
    expect(softLimit(-0.7)).toBe(-0.7);
    expect(softLimit(40)).toBeLessThan(0.98);
    expect(softLimit(-40)).toBeGreaterThan(-0.98);
    expect(softLimit(0.8)).toBeGreaterThan(softLimit(0.75));
  });
});

describe("roomTone", () => {
  it("gives each kind of room its own character", () => {
    expect(roomTone("study", "evening").clock).toBe(1);
    expect(roomTone("victorian-conservatory", "day").rain).toBeGreaterThan(0);
    expect(roomTone("night-lounge", "night").city).toBeGreaterThan(0);
    expect(roomTone("marble-gallery", "day").decay).toBeGreaterThan(roomTone("study", "day").decay);
    expect(roomTone("log-cabin", "evening").fire).toBe(1);
    expect(roomTone("japanese-garden-room", "day").rain).toBe(0);
  });

  it("falls back to still air and follows the time of day", () => {
    const unknown = roomTone("somewhere-new", "day");
    expect(unknown.air).toBeGreaterThan(0);
    expect(unknown.clock + unknown.rain + unknown.city + unknown.fire).toBe(0);
    expect(roomTone("conservatory", "day").songbirds).toBeGreaterThan(
      roomTone("conservatory", "evening").songbirds,
    );
    expect(
      roomTone("conservatory", "night").songbirds + roomTone("conservatory", "night").blackbird,
    ).toBe(0);
  });
});
