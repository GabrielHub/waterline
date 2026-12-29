import { BUS, type Bus, type Grains } from "./grains";
import { Arrivals, Drift, type Rng } from "./math";

export interface Bubble {
  /** Radius in millimetres. Decides both the pitch and how long it rings. */
  mm: number;
  amp: number;
  pan: number;
  bus?: Bus;
  delay?: number;
  /** How strongly the pitch climbs as the bubble nears the surface. 0.1 is typical, 0.5 is a clear "bloop". */
  climb?: number;
}

/** Minnaert resonance of an air bubble in water at one atmosphere: f = 3.26 / r. */
export const minnaertHz = (mm: number): number => 3260 / mm;

/** Thermal and radiation damping in 1/s, from van den Doel, "Physically based models for liquid sounds" (2005). */
export const bubbleDecay = (mm: number): number => 130 / mm + 0.0072 * (mm / 1000) ** -1.5;

export function addBubble(grains: Grains, b: Bubble, at = 0, priority = false): void {
  const hz = minnaertHz(b.mm);
  const decay = bubbleDecay(b.mm);
  const glide = hz * decay * (b.climb ?? 0.1);
  grains.add(
    {
      bus: b.bus ?? BUS.water,
      hz,
      decay,
      amp: b.amp,
      pan: b.pan,
      delay: b.delay,
      glide,
      // The climb levels out as the bubble reaches the surface, about when it has faded.
      bend: (-glide * decay) / 5,
      // Larger bubbles pinch off more slowly; a softer start keeps them round instead of clicky.
      attack: 0.0002 + b.mm * 0.00022,
    },
    at,
    priority,
  );
}

/** A run of related bubbles torn off by one eddy. These runs are what makes water babble. */
export function addGurgle(
  grains: Grains,
  rng: Rng,
  mm: number,
  amp: number,
  pan: number,
  at = 0,
): void {
  const run = rng.count(3, 9);
  let size = mm;
  let delay = 0;
  for (let i = 0; i < run; i++) {
    const swell = Math.sin((Math.PI * (i + 0.7)) / (run + 0.4));
    addBubble(
      grains,
      {
        mm: size,
        amp: amp * swell * rng.between(0.5, 1),
        pan: pan + rng.between(-0.12, 0.12),
        delay,
        climb: rng.between(0.05, 0.45),
      },
      at,
    );
    size = Math.min(11, Math.max(1.3, size * rng.between(0.78, 1.24)));
    delay += rng.between(0.014, 0.055);
  }
}

interface Orifice {
  arrivals: Arrivals;
  mm: number;
  pan: number;
  perSecond: number;
}

/** Schedules every bubble in the tank: the filter outflow, the air stone, and those that drift past a submerged listener. */
export class Water {
  private readonly rng: Rng;
  private readonly grains: Grains;
  private readonly swirl: Drift;
  private readonly flutter: Drift;
  private readonly boil: Drift;
  private readonly sparkle: Arrivals;
  private readonly gurgles: Arrivals;
  private readonly glugs: Arrivals;
  private readonly bursts: Arrivals;
  private readonly rolls: Arrivals;
  private readonly passing: Arrivals;
  private readonly orifices: Orifice[];

  constructor(rng: Rng, grains: Grains, sampleRate: number) {
    const arrivals = () => new Arrivals(rng, sampleRate);
    this.rng = rng;
    this.grains = grains;
    this.swirl = new Drift(rng, 0.35, sampleRate);
    this.flutter = new Drift(rng, 2.6, sampleRate);
    this.boil = new Drift(rng, 1.1, sampleRate);
    this.sparkle = arrivals();
    this.gurgles = arrivals();
    this.glugs = arrivals();
    this.bursts = arrivals();
    this.rolls = arrivals();
    this.passing = arrivals();
    this.orifices = Array.from({ length: 8 }, (_, i) => ({
      arrivals: arrivals(),
      mm: rng.octaves(1.15, 2.3),
      pan: -0.42 + i * 0.07,
      perSecond: rng.between(9, 19),
    }));
  }

  step(surface: number, bubbles: number, underwater: number): void {
    this.outflow(surface);
    this.airStone(bubbles);
    this.drifting(underwater);
  }

  private outflow(level: number): void {
    const { rng, grains } = this;
    const flow = level * (0.45 + 0.75 * this.swirl.step()) * (0.65 + 0.7 * this.flutter.step());
    const loud = 0.35 + 0.65 * level;
    let at: number;
    while ((at = this.sparkle.due(150 * flow)) >= 0) {
      const mm = rng.octaves(0.7, 2.2, 0.8);
      addBubble(
        grains,
        { mm, amp: 0.02 * loud * mm * rng.next() ** 2, pan: 0.2 + rng.between(-0.5, 0.5) },
        at,
      );
    }
    while ((at = this.gurgles.due(9 * flow)) >= 0) {
      addGurgle(
        grains,
        rng,
        rng.octaves(2, 6.5),
        0.075 * loud * rng.between(0.35, 1),
        0.2 + rng.between(-0.35, 0.35),
        at,
      );
    }
    while ((at = this.glugs.due(0.7 * flow)) >= 0) {
      addBubble(
        grains,
        {
          mm: rng.octaves(7, 13),
          amp: 0.09 * loud * rng.between(0.4, 1),
          pan: 0.2 + rng.between(-0.2, 0.2),
          climb: 0.2,
        },
        at,
      );
    }
  }

  private airStone(level: number): void {
    const { rng, grains } = this;
    const boil = 0.6 + 0.8 * this.boil.step();
    const loud = 0.3 + 0.7 * level;
    const rate = level * (0.5 + 0.5 * level);
    let at: number;
    for (const o of this.orifices) {
      while ((at = o.arrivals.due(o.perSecond * rate)) >= 0) {
        addBubble(
          grains,
          {
            mm: o.mm * rng.between(0.87, 1.14),
            amp: 0.026 * loud * rng.between(0.4, 1),
            pan: o.pan,
            climb: 0.04,
          },
          at,
        );
      }
    }
    // Where the column breaks the surface.
    while ((at = this.bursts.due(38 * rate * boil)) >= 0) {
      addBubble(
        grains,
        {
          mm: rng.octaves(1.8, 5),
          amp: 0.045 * loud * rng.next() ** 1.5,
          pan: -0.18 + rng.between(-0.25, 0.25),
          climb: rng.between(0.1, 0.6),
        },
        at,
      );
    }
    while ((at = this.rolls.due(3.2 * rate * boil)) >= 0) {
      addGurgle(
        grains,
        rng,
        rng.octaves(4, 9),
        0.06 * loud * rng.between(0.5, 1),
        -0.18 + rng.between(-0.2, 0.2),
        at,
      );
    }
  }

  /** Now and then a few bubbles rise close to the listener's head. */
  private drifting(underwater: number): void {
    const { rng, grains } = this;
    let at: number;
    while ((at = this.passing.due(0.5 * underwater)) >= 0) {
      const pan = rng.between(-0.95, 0.95);
      const run = rng.count(2, 6);
      let delay = 0;
      for (let i = 0; i < run; i++) {
        addBubble(
          grains,
          {
            bus: BUS.body,
            mm: rng.octaves(4.5, 12),
            amp: 0.035 * underwater * rng.between(0.4, 1),
            pan: pan * (1 - i * 0.12),
            delay,
            climb: rng.between(0.1, 0.35),
          },
          at,
        );
        delay += rng.between(0.05, 0.16);
      }
    }
  }
}
