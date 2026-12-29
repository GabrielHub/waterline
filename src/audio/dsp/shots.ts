import type { Blow } from "../protocol";
import { BUS, type Grains } from "./grains";
import { mix, type Rng } from "./math";
import { addBubble } from "./water";

/** One drop falls in: the tick of contact, then the bubble it traps sings upwards, then a few smaller ones. */
export function drop(grains: Grains, rng: Rng): void {
  const pan = rng.between(-0.25, 0.25);
  const mm = rng.octaves(3, 5.2);
  grains.add({ bus: BUS.water, hz: rng.between(2600, 3800), decay: 900, amp: 0.02, pan }, 0, true);
  addBubble(grains, { mm, amp: 0.11, pan, delay: 0.018, climb: rng.between(0.35, 0.6) }, 0, true);
  const echoes = rng.count(1, 3);
  let delay = 0.06;
  for (let i = 0; i < echoes; i++) {
    delay += rng.between(0.035, 0.09);
    addBubble(
      grains,
      {
        mm: mm * rng.between(0.4, 0.75),
        amp: 0.045 / (i + 1),
        pan: pan + rng.between(-0.15, 0.15),
        delay,
        climb: 0.35,
      },
      0,
      true,
    );
  }
}

/** A pinch of food patters onto the water, then the fish come up and sip at it. */
export function feed(grains: Grains, rng: Rng): void {
  const pan = rng.between(-0.2, 0.2);
  for (let i = 0; i < 18; i++) {
    const delay = 0.75 * rng.next() ** 1.4;
    grains.add(
      {
        bus: BUS.water,
        hz: rng.octaves(1500, 4200),
        decay: rng.between(500, 1100),
        amp: 0.032 * rng.between(0.25, 1),
        pan: pan + rng.between(-0.35, 0.35),
        delay,
      },
      0,
      true,
    );
  }
  const sips = rng.count(5, 8);
  let delay = 0.9;
  for (let i = 0; i < sips; i++) {
    delay += rng.between(0.12, 0.42);
    addBubble(
      grains,
      {
        mm: rng.octaves(3.2, 6.5),
        amp: 0.07 * rng.between(0.4, 1),
        pan: pan + rng.between(-0.5, 0.5),
        delay,
        climb: rng.between(0.25, 0.5),
      },
      0,
      true,
    );
  }
}

/** Low modes of a water-backed glass panel: Hz, level, decay. The water behind it keeps the ring short. */
const PANE = [
  [174, 0.1, 34],
  [318, 0.07, 46],
  [547, 0.042, 70],
  [1040, 0.023, 130],
  [1860, 0.011, 260],
] as const;

/** A fingertip on the glass. */
export function glassTap(grains: Grains, rng: Rng): void {
  const tune = rng.between(0.96, 1.05);
  const force = rng.between(0.85, 1);
  for (const [hz, amp, decay] of PANE) {
    grains.add(
      {
        bus: BUS.body,
        hz: hz * tune,
        decay,
        amp: amp * force,
        pan: rng.between(-0.1, 0.1),
        attack: 0.0015,
      },
      0,
      true,
    );
  }
  grains.add({ bus: BUS.room, hz: 2900 * tune, decay: 700, amp: 0.018 * force, pan: 0 }, 0, true);
}

/**
 * Something goes through the surface: the slap, the hollow it tears into the water closing with a deep note,
 * drops that patter back, and the air it took along bubbling out. A shrimp makes a plip, a boulder a plunge.
 */
export function splash(grains: Grains, rng: Rng, { size, air, pan }: Blow): void {
  const slaps = 2 + Math.round(6 * size);
  for (let i = 0; i < slaps; i++) {
    grains.add(
      {
        bus: BUS.water,
        hz: rng.octaves(mix(2200, 700, size), mix(4200, 3000, size)),
        decay: rng.between(1, 2) * mix(700, 190, size),
        amp: mix(0.016, 0.03, size) * rng.between(0.5, 1),
        pan: pan + rng.between(-0.2, 0.2),
        delay: rng.between(0, 0.004 + 0.022 * size),
      },
      0,
      true,
    );
  }
  const closes = 0.016 + 0.06 * size;
  const mm = mix(2.6, 15, size ** 0.8) * rng.between(0.92, 1.08);
  addBubble(
    grains,
    { mm, amp: mix(0.05, 0.13, size), pan, delay: closes, climb: rng.between(0.25, 0.45) },
    0,
    true,
  );
  if (size > 0.25)
    addBubble(
      grains,
      { mm: mm * 0.55, amp: 0.07 * size, pan, delay: closes * 1.9, climb: 0.4 },
      0,
      true,
    );
  const drops = Math.round(1 + 8 * size);
  for (let i = 0; i < drops; i++) {
    addBubble(
      grains,
      {
        mm: rng.octaves(1.1, 2.2 + 1.6 * size),
        amp: 0.026 * rng.between(0.3, 1),
        pan: pan + rng.between(-0.4, 0.4),
        delay: closes + 0.09 + (0.1 + 0.42 * size) * rng.next() ** 0.8,
        climb: rng.between(0.2, 0.5),
      },
      0,
      true,
    );
  }
  const gulps = Math.round(11 * air * (0.25 + 0.75 * size));
  let delay = closes + 0.08;
  for (let i = 0; i < gulps; i++) {
    delay += rng.between(0.03, 0.13);
    addBubble(
      grains,
      {
        mm: rng.octaves(2.4, 4 + 6 * size),
        amp: 0.05 * (1 - (0.7 * i) / gulps) * rng.between(0.4, 1),
        pan: pan + rng.between(-0.15, 0.15),
        delay,
        climb: rng.between(0.1, 0.4),
      },
      0,
      true,
    );
  }
}

/** Something lands on the bed: a dull knock through the water, and the crunch of the grains that give way. */
export function thud(grains: Grains, rng: Rng, { size, hard, pan }: Blow): void {
  const low = mix(196, 74, size ** 0.7) * rng.between(0.96, 1.05);
  const force = mix(0.35, 1, size) * mix(0.55, 1, hard);
  for (const [ratio, amp, decay] of [
    [1, 0.15, 24],
    [1.83, 0.07, 40],
    [3.1, 0.032 * hard, 75],
  ] as const) {
    grains.add(
      { bus: BUS.body, hz: low * ratio, decay, amp: amp * force, pan: pan * 0.6, attack: 0.004 },
      0,
      true,
    );
  }
  const crunch = Math.round(2 + 12 * hard * (0.35 + 0.65 * size));
  for (let i = 0; i < crunch; i++) {
    grains.add(
      {
        bus: BUS.body,
        hz: rng.octaves(1100, 3300),
        decay: rng.between(260, 620),
        amp: 0.011 * mix(0.5, 1, size) * rng.between(0.3, 1),
        pan: pan + rng.between(-0.2, 0.2),
        delay: 0.004 + 0.13 * rng.next() ** 1.7,
      },
      0,
      true,
    );
  }
}

/** The camera goes under: a soft rush of bubbles past both ears. */
export function plunge(grains: Grains, rng: Rng): void {
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    addBubble(
      grains,
      {
        bus: BUS.body,
        mm: rng.octaves(4, 13) * (1 - 0.35 * t),
        amp: 0.06 * (1 - 0.6 * t) * rng.between(0.4, 1),
        pan: rng.between(-0.9, 0.9),
        delay: 0.7 * t ** 1.3 + rng.between(0, 0.03),
        climb: 0.25,
      },
      0,
      true,
    );
  }
}
