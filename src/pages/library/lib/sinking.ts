/** Things let go over the water: they fall, break the surface, sink and land. Lengths in px, y grows downwards. */

const AIR_PULL = 2400;
/** The water takes most of the speed at once and the rest little by little, 1/s. */
const BREAKS_TO = 0.34;
const DRAG = 3.4;

export interface Sinking {
  /** The foot, from the surface down. */
  y: number;
  speed: number;
  stage: "air" | "water" | "down";
}

export type Event = "splash" | "land" | null;

/** Moves it on. `floor` is where its foot comes to rest, `terminal` the speed it sinks with in the end. */
export function sink(state: Sinking, seconds: number, floor: number, terminal: number): Event {
  if (state.stage === "down") return null;
  if (state.stage === "air") {
    state.speed += AIR_PULL * seconds;
    state.y += state.speed * seconds;
    if (state.y < 0) return null;
    state.stage = "water";
    state.speed = Math.max(terminal, state.speed * BREAKS_TO);
    return "splash";
  }
  state.speed += (terminal - state.speed) * Math.min(1, DRAG * seconds);
  state.y += state.speed * seconds;
  if (state.y < floor) return null;
  state.y = floor;
  state.stage = "down";
  return "land";
}

export interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  /** Which of the tones of the substrate it has. */
  tone: number;
  resting: boolean;
  /** Seconds since it came to rest. */
  age: number;
}

const GRAIN_PULL = 760;
const GRAIN_DRAG = 3.1;
const TONES = 5;

/** The two hex digits from `at` on. */
const channel = (hex: string, at: number): number => parseInt(hex.slice(at, at + 2), 16);

/** Darker and lighter grains of one colour, `#rrggbb`. */
export function tonesOf(hex: string): string[] {
  const rgb = [channel(hex, 1), channel(hex, 3), channel(hex, 5)];
  return Array.from({ length: TONES }, (_, i) => {
    const light = 0.62 + i * 0.17;
    return `rgb(${rgb.map((v) => Math.min(255, Math.round(v * light))).join(" ")})`;
  });
}

export const grainAt = (x: number, y: number, random: () => number): Grain => ({
  x,
  y,
  vx: 0,
  vy: 0,
  size: 1.1 + random() ** 2 * 2.1,
  tone: Math.floor(random() * TONES),
  resting: false,
  age: 0,
});

/** What flies up where something lands. Most of it leaves flat and sideways, as sand does under water. */
export function thrownUp(
  x: number,
  y: number,
  count: number,
  force: number,
  random: () => number,
): Grain[] {
  return Array.from({ length: count }, () => {
    const side = random() < 0.5 ? -1 : 1;
    const grain = grainAt(x + side * random() * 18, y - 1, random);
    grain.size *= 1.25;
    grain.vx = side * (0.2 + random()) * force * 0.8;
    grain.vy = -(0.2 + random()) * force;
    return grain;
  });
}

/** Moves a grain on. In the air it falls freely, in the water it is braked, on the ground it stays. */
export function moveGrain(grain: Grain, seconds: number, floorAt: (x: number) => number): void {
  if (grain.resting) {
    grain.age += seconds;
    return;
  }
  const wet = grain.y > 0;
  grain.vy += (wet ? GRAIN_PULL : AIR_PULL) * seconds;
  if (wet) {
    const left = Math.exp(-GRAIN_DRAG * seconds);
    grain.vx *= left;
    grain.vy *= left;
  }
  grain.x += grain.vx * seconds;
  grain.y += grain.vy * seconds;
  const floor = floorAt(grain.x);
  if (grain.y < floor) return;
  grain.y = floor;
  grain.vx = 0;
  grain.vy = 0;
  grain.resting = true;
}
