import { Matrix4, Quaternion, Vector3 } from "three";
import type { PlacedItem } from "../../domain/types";
import type { ObjectEntry } from "./library";

/**
 * How things travel between a hand and their place in the tank. The design is saved the moment something is placed;
 * a journey only says how far from that place it is drawn, and it always ends exactly there.
 */

/** What a thing is, as far as the water can tell. */
export type Stuff =
  | "stone"
  | "clay"
  | "resin"
  | "hollow"
  | "wood"
  | "leaf"
  | "plant"
  | "float"
  | "gear";

interface Matter {
  /** kg/m³ with the air that stays trapped. */
  density: number;
  /** Share of its box that is filled. */
  fill: number;
  /** Largest rocking on the way down, rad, and how often it rocks, Hz. */
  rock: number;
  beat: number;
  /** Side to side on the way down, m. */
  sway: number;
  /** 0..1 air it brings along. */
  air: number;
  /** 0..1 how hard it sounds against the bed. */
  hard: number;
}

const MATTER: Record<Stuff, Matter> = {
  stone: { density: 2650, fill: 0.45, rock: 0.07, beat: 1.1, sway: 0.002, air: 0.25, hard: 1 },
  clay: { density: 1900, fill: 0.42, rock: 0.1, beat: 1, sway: 0.004, air: 0.6, hard: 0.65 },
  resin: { density: 1650, fill: 0.35, rock: 0.11, beat: 1, sway: 0.004, air: 0.35, hard: 0.55 },
  hollow: { density: 1330, fill: 0.4, rock: 0.2, beat: 0.9, sway: 0.007, air: 1, hard: 0.7 },
  wood: { density: 1115, fill: 0.27, rock: 0.19, beat: 0.55, sway: 0.011, air: 0.75, hard: 0.3 },
  leaf: { density: 1040, fill: 0.3, rock: 0.34, beat: 0.75, sway: 0.022, air: 0.15, hard: 0 },
  plant: { density: 1060, fill: 0.3, rock: 0.13, beat: 0.6, sway: 0.008, air: 0.2, hard: 0 },
  float: { density: 400, fill: 0.2, rock: 0.12, beat: 1.4, sway: 0, air: 0, hard: 0 },
  gear: { density: 1500, fill: 0.2, rock: 0, beat: 1, sway: 0, air: 0.2, hard: 0.35 },
};

const G = 9.81;
/** A plain fall through forty centimetres of water is over before the eye has followed it. */
const PACE = 0.36;
const SLOWEST = 0.075;
const FASTEST = 0.95;

export interface Body extends Matter {
  stuff: Stuff;
  /** Of a disc as large as its outline from above, m. */
  radius: number;
  height: number;
  /** Half the length and width of the outline, before turning, m. */
  half: readonly [number, number];
  /** kg */
  mass: number;
  /** The speed at which water holds it, m/s. */
  terminal: number;
}

const HOLLOW = /amphora|vase|pot|cave|coconut|helmet|chest|well|glass-floats|cholla|bamboo/;

function stuffOf(
  i: Pick<PlacedItem, "kind" | "asset">,
  e: Pick<ObjectEntry, "category" | "kind">,
): Stuff {
  if (i.kind === "plant") return e.kind === "floating" ? "float" : "plant";
  if (i.kind === "equipment") return "gear";
  if (HOLLOW.test(i.asset)) return "hollow";
  if (e.category === "botanical") return "leaf";
  if (e.category === "wood" || /wreck/.test(i.asset)) return "wood";
  if (/dragon|lava|moai/.test(i.asset)) return "clay";
  return i.kind === "hardscape" || e.category === "ruins" || e.category === "garden"
    ? "stone"
    : "resin";
}

/** What an item weighs and how it goes through water, from its size and what it is made of. */
export function bodyOf(
  i: Pick<PlacedItem, "kind" | "asset" | "scale">,
  e: Pick<ObjectEntry, "category" | "kind" | "size" | "height" | "spread">,
): Body {
  const stuff = stuffOf(i, e),
    m = MATTER[stuff],
    // Leaves reach much further than the bunch of stems a hand holds.
    spread = (e.spread ?? 0.1) * 0.45,
    [x, y, z] = (e.size ?? [spread, e.height ?? 0.1, spread]).map((v) => v * i.scale),
    outline = x * z * 0.62,
    volume = x * y * z * m.fill,
    fall =
      stuff === "plant"
        ? 0.22 - Math.min(0.05, y * 0.12)
        : PACE *
          Math.sqrt(Math.max(0, (2 * G * (m.density / 1000 - 1) * volume) / (1.1 * outline)));
  return {
    ...m,
    stuff,
    radius: Math.sqrt(outline / Math.PI),
    height: y,
    half: [x / 2, z / 2],
    mass: volume * m.density,
    terminal: Math.min(FASTEST, Math.max(SLOWEST, fall)),
  };
}

export type Phase = "wait" | "air" | "water" | "bed" | "held" | "leaving" | "done";

/** One thing on its way. Heights are above the place where the design has it. */
export interface Journey {
  body: Body;
  phase: Phase;
  /** Seconds until a hand lets go of it. */
  wait: number;
  y: number;
  /** Upwards, m/s. */
  v: number;
  /** Height of its foot above the surface when it stands in its place, so negative under water. */
  foot: number;
  /** 0..1 how far it rocks now, and where in the swing it is. */
  sway: number;
  swing: number;
  /** Leaves swept together on the way down, 0..1. */
  fold: number;
  /** How a hand tilts it while it pulls it through the water, rad. */
  leanX: number;
  leanZ: number;
  /** Free water beside it in length and width, m, so that swaying never takes it through the glass. */
  room: readonly [number, number];
  /** Direction of the swing, rad, and seconds under way. */
  side: number;
  age: number;
  touched: boolean;
  /** Seconds since it came to stand, and for which the bed still holds what a hand pulls at. */
  rest: number;
  grip: number;
  /** The way round somebody's head, when the straight one would go through it. */
  detour: Detour | null;
}

/** How far aside something comes down, m, and from which height above its place on it goes straight to it. */
export interface Detour {
  x: number;
  z: number;
  from: number;
}

/** Things that happen on the way. */
export interface Witness {
  /** The foot has gone through the surface, at a speed in m/s. */
  enter?(speed: number): void;
  touch?(speed: number): void;
  /** The bed has let go of it. */
  free?(): void;
  /** The foot has come out of the water. */
  leave?(speed: number): void;
}

/** Steps finer than any frame keep a fall the same at every frame rate. */
const STEP = 1 / 240;
const LONGEST = 14;
/** What a hand lifts off the bed before it moves it, m. */
export const HOLD = 0.012;
/** The hand is this far above the water when it lets go. */
const HAND = 0.055;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

function start(body: Body, foot: number, seed: number, room: readonly [number, number]): Journey {
  return {
    body,
    phase: "wait",
    wait: 0,
    y: 0,
    v: 0,
    foot,
    sway: 0,
    swing: (seed * 2.399) % (Math.PI * 2),
    fold: 0,
    leanX: 0,
    leanZ: 0,
    room,
    side: (seed * 1.618) % Math.PI,
    age: 0,
    touched: false,
    rest: 0,
    grip: 0,
    detour: null,
  };
}

/**
 * A hand lets go of something above the water. `foot` is how high its foot stands above the surface once it is in place.
 * Tall things are held with the foot in the water already, as anyone would.
 */
export function letGo(
  body: Body,
  foot: number,
  seed: number,
  wait = 0,
  room: readonly [number, number] = [1, 1],
): Journey {
  const j = start(body, foot, seed, room),
    { stuff, height } = body,
    dip =
      stuff === "plant"
        ? Math.max(0, height * 0.8 - 0.01)
        : stuff === "gear"
          ? Math.max(0, height * 0.75)
          : Math.max(0, height - 0.17) * 0.9;
  j.wait = wait;
  // However tall it is, most of the way down is there to be seen.
  j.y = Math.max(0.03, HAND - dip - foot, stuff === "gear" ? 0 : -foot * 0.7);
  if (stuff === "gear") j.y = Math.min(j.y, 0.16);
  j.sway = stuff === "float" ? 1 : 0;
  // Out of the water leaves hang together like wet hair. They open on the way down.
  if (stuff === "plant") j.fold = 1.2;
  return j;
}

/** Free water between a diver's eye and what comes down next to it, m. */
const APART = 0.05;

/**
 * Finds a way round the eye of a diver for something that belongs at `at`. It comes down on the side the diver looks to,
 * where there is room for it, and moves over to its place below the eye. Null when the straight way is free.
 */
export function detourOf(
  body: Body,
  at: { x: number; y: number; z: number },
  eye: { x: number; y: number; z: number },
  look: { x: number; z: number },
  tank: readonly [halfLength: number, halfWidth: number],
): Detour | null {
  const need = Math.max(...body.half) * 0.9 + APART,
    dx = at.x - eye.x,
    dz = at.z - eye.z;
  if (eye.y < at.y - APART || Math.hypot(dx, dz) >= need) return null;
  const long = Math.hypot(look.x, look.z) || 1,
    [fx, fz] = [look.x / long, look.z / long],
    room = tank.map((v) => Math.max(0, v - body.radius));
  let best: Detour | null = null,
    most = 0;
  for (const [x, z] of [
    [dx / need + fx * 0.8, dz / need + fz * 0.8],
    [fx, fz],
    [-fz, fx],
    [fz, -fx],
    [-fx, -fz],
  ]) {
    const l = Math.hypot(x, z) || 1,
      along = (dx * x + dz * z) / l,
      k = Math.sqrt(along * along + need * need - dx * dx - dz * dz) - along,
      to = [
        clamp(at.x + (x / l) * k, -room[0], room[0]),
        clamp(at.z + (z / l) * k, -room[1], room[1]),
      ],
      free = Math.hypot(to[0] - eye.x, to[1] - eye.z);
    if (free > most + 1e-3) {
      most = free;
      best = {
        x: to[0] - at.x,
        z: to[1] - at.z,
        from: clamp(eye.y - APART - body.height - at.y, 0.05, 0.16),
      };
    }
    if (free > need * 0.97) break;
  }
  return best;
}

/** How far beside its place it is now, m. */
export function besides(j: Journey): [x: number, z: number] {
  const w = j.detour ? smooth(j.y / j.detour.from) : 0;
  return j.detour && w > 0 ? [j.detour.x * w, j.detour.z * w] : [0, 0];
}

/**
 * A hand takes something out: the bed holds it for a moment, and out of the water it weighs more. All of that is quick,
 * because whoever takes things out wants to see the tank without them.
 */
export function takeOut(body: Body, foot: number, seed: number, from?: Journey): Journey {
  const j = from ?? start(body, foot, seed, [1, 1]);
  j.phase = "leaving";
  j.wait = 0;
  j.touched = false;
  j.v = Math.max(0, j.v);
  j.age = 0;
  // Roots hold best. A stone sits as deep as it is heavy.
  j.grip =
    from || body.stuff === "float"
      ? 0
      : body.stuff === "plant"
        ? 0.15
        : 0.05 + 0.08 * Math.min(1, body.mass / 3);
  return j;
}

/** A hand has got hold of something that stands, or that is still on its way. */
export function grasp(body: Body, foot: number, seed: number, from?: Journey): Journey {
  const j = from ?? start(body, foot, seed, [1, 1]);
  j.phase = "held";
  j.wait = 0;
  j.touched = false;
  return j;
}

/** The hand opens a little above the bed. */
export function release(j: Journey): void {
  j.phase = j.foot + j.y > 0 ? "air" : "water";
  j.touched = false;
}

/** True while the thing is not where it stands: nothing should swim round it yet. */
export const isAway = (j: Journey | undefined): boolean =>
  !!j && j.phase !== "bed" && j.phase !== "done";

/** Height at which it first meets the bed. The rest of the way it sinks in. */
const seatOf = (b: Body) =>
  b.stuff === "plant"
    ? 0.012
    : b.stuff === "leaf"
      ? 0.001
      : 0.0015 + 0.004 * Math.min(1, b.mass / 4);

function fall(j: Journey, h: number, see: Witness): void {
  const b = j.body,
    under = clamp(-(j.foot + j.y) / Math.max(0.02, b.height), 0, 1),
    rho = b.density / 1000,
    // The water around a falling body has to be moved as well, so it starts as if it were heavier.
    wet = (G * (rho - 1)) / (rho + 0.5),
    pull = G * (1 - under) + wet * under,
    drag = (Math.max(under, j.foot + j.y < 0 ? 0.12 : 0) * wet) / (b.terminal * b.terminal);
  j.v = (j.v - pull * h) / (1 + drag * Math.abs(j.v) * h);
  j.y += j.v * h;
  if (j.phase === "air" && j.foot + j.y <= 0) {
    j.phase = "water";
    see.enter?.(-j.v);
  }
  const seat = seatOf(b);
  if (j.y > seat || j.v > 0) return;
  const hit = -j.v;
  j.y = seat;
  if (!j.touched) {
    j.touched = true;
    see.touch?.(hit);
  }
  // Gravel takes nearly everything out of a fall. What is left is one small hop.
  j.v = hit * 0.2 * b.hard;
  if (j.v < 0.03) {
    j.v = 0;
    j.phase = "bed";
  }
}

/** Afloat: it drops the last bit through the air and then rides the ring it made. */
function bob(j: Journey, h: number, see: Witness): void {
  if (j.phase === "air") {
    j.v -= G * h;
    j.y += j.v * h;
    if (j.y > 0) return;
    see.enter?.(-j.v);
    see.touch?.(0);
    j.touched = true;
    j.phase = "bed";
    j.v *= 0.35;
    return;
  }
  const w = Math.PI * 2 * 1.9;
  j.v = (j.v - w * w * j.y * h) / (1 + 2 * 0.22 * w * h);
  j.y += j.v * h;
}

/** Gear is not dropped. A hand lowers it along the glass until it sits. */
function lower(j: Journey, h: number, see: Witness): void {
  const before = j.foot + j.y,
    speed = Math.min(0.42, 0.02 + j.y * 7);
  j.v += (-speed - j.v) * Math.min(1, h * 12);
  j.y = Math.max(0, j.y + j.v * h);
  if (j.phase === "air" && before <= 0) j.phase = "water";
  else if (before > 0 && j.foot + j.y <= 0) {
    j.phase = "water";
    see.enter?.(-j.v * 0.6);
  }
  if (j.y > 0.0004) return;
  j.touched = true;
  see.touch?.(0.02);
  j.v = 0;
  j.phase = "bed";
}

function once(j: Journey, h: number, see: Witness): void {
  const { body: b } = j;
  j.age += h;
  const moving = j.phase === "water" || j.phase === "air";
  switch (j.phase) {
    case "air":
    case "water":
      if (b.stuff === "float") bob(j, h, see);
      else if (b.stuff === "gear") lower(j, h, see);
      else fall(j, h, see);
      break;
    case "bed":
      if (b.stuff === "float") bob(j, h, see);
      else j.y *= Math.exp(-h / (b.stuff === "plant" ? 0.2 : 0.11));
      break;
    case "held": {
      const w = 26;
      j.v = (j.v - w * w * (j.y - HOLD) * h) / (1 + 2 * w * h);
      j.y += j.v * h;
      // The hand decides now.
      if (j.detour) {
        j.detour.x *= Math.exp(-h * 9);
        j.detour.z *= Math.exp(-h * 9);
      }
      break;
    }
    case "leaving": {
      const was = j.foot + j.y;
      if (j.grip > 0) {
        // One edge comes up first.
        j.grip -= h;
        j.y += 0.03 * h;
        const tip = b.stuff === "plant" ? 0.35 : 0.9;
        j.leanX -= Math.sin(j.side) * tip * h;
        j.leanZ += Math.cos(j.side) * tip * h;
        if (j.grip <= 0) see.free?.();
        break;
      }
      const dry = clamp(1 + was / b.height, 0, 1) * Math.min(1, b.mass / 3);
      j.v += (1.9 - 0.7 * dry - j.v) * Math.min(1, h * 5.5);
      j.y += j.v * h;
      if (was <= 0 && j.foot + j.y > 0) see.leave?.(j.v);
      break;
    }
  }
  const inWater = j.phase === "water" && j.foot + j.y < 0,
    // It rocks as soon as water holds it, and stops soon after it stands.
    to = inWater ? 1 : 0;
  j.sway += (to - j.sway) * Math.min(1, h * (inWater ? 5 : b.stuff === "float" ? 1.4 : 9));
  j.swing += h * Math.PI * 2 * b.beat * (j.phase === "bed" && b.stuff !== "float" ? 2.4 : 1);
  // Leaves trail behind a plant, and hang together once they are out of the water.
  const pulled = j.phase === "leaving" && j.v > 0,
    swept =
      b.stuff === "plant" && (moving || pulled)
        ? clamp(Math.abs(j.v) / b.terminal, 0, 1) +
          (pulled ? 0.8 * clamp(1 + (j.foot + j.y) / b.height, 0, 1) : 0)
        : 0;
  j.fold += (swept - j.fold) * Math.min(1, h * (swept > j.fold ? 9 : 3));
  if (j.phase === "bed") j.rest += h;
  if (j.phase !== "held" && j.grip <= 0) {
    const k = Math.exp(-h * 9);
    j.leanX *= k;
    j.leanZ *= k;
  }
}

const still = (j: Journey) =>
  Math.abs(j.y) < 1e-4 &&
  Math.abs(j.v) < 2e-3 &&
  j.sway * j.body.rock < 1e-3 &&
  j.fold < 4e-3 &&
  Math.abs(j.leanX) + Math.abs(j.leanZ) < 1e-3;

/** How high something has to go before nobody sees it any more, m above the water. */
const GONE = 0.34;

/** Moves one thing on by any length of time. Afterwards it may be `done`, which means: draw it where the design has it. */
export function advance(j: Journey, dt: number, see: Witness = {}): void {
  let left = Number.isFinite(dt) ? Math.max(0, dt) : LONGEST;
  if (j.phase === "wait") {
    if (left < j.wait) {
      j.wait -= left;
      return;
    }
    left -= j.wait;
    j.wait = 0;
    j.phase = j.foot + j.y > 0 ? "air" : "water";
    // Held with its foot in the water already: there is a ring where the hand went in, but nothing falls.
    if (j.phase === "water") see.enter?.(0.12);
  }
  if (j.phase === "held") left = Math.min(left, 0.5);
  while (left > 1e-9 && j.phase !== "done") {
    const h = Math.min(STEP, left);
    left -= h;
    once(j, h, see);
    if (
      (j.phase === "bed" && still(j)) ||
      (j.phase === "leaving" && j.foot + j.y > GONE) ||
      (j.phase !== "held" && j.age > LONGEST)
    ) {
      if (!j.touched && j.phase !== "leaving") see.touch?.(0);
      j.touched = true;
      j.phase = "done";
    }
  }
}

const P = new Vector3(),
  Q = new Quaternion(),
  AXIS = new Vector3(),
  T = new Matrix4(),
  S = new Vector3();

/** Moves a transform from the place in the design to where the thing is now. Leaves it alone when that is the same place. */
export function shift(m: Matrix4, j: Journey | undefined): Matrix4 {
  if (!j || j.phase === "done") return m;
  if (j.phase === "wait") return m.multiply(T.makeScale(0, 0, 0));
  const b = j.body,
    x = m.elements[12],
    y = m.elements[13],
    z = m.elements[14],
    // It turns about its middle in open water and about its foot once it stands.
    pivot = y + clamp(j.y, 0, b.height * 0.4),
    angle = Math.sin(j.swing) * j.sway * b.rock,
    aside = Math.sin(j.swing * 0.5 + 1) * j.sway * b.sway * smooth(j.y / 0.07),
    [dx, dz] = besides(j),
    reach = (limit: number) => clamp(aside, -Math.max(0, limit), Math.max(0, limit));
  if (j.fold > 0) {
    const k = 1 - 0.34 * j.fold;
    m.multiply(T.makeScale(k, 1 + 0.07 * j.fold, k));
  }
  const cos = Math.cos(j.side),
    sin = Math.sin(j.side);
  AXIS.set(-sin * angle + j.leanX, 0, cos * angle + j.leanZ);
  const turn = AXIS.length();
  Q.setFromAxisAngle(turn > 0 ? AXIS.divideScalar(turn) : AXIS.set(1, 0, 0), turn);
  P.set(-x, -pivot, -z).applyQuaternion(Q);
  T.compose(
    P.set(
      P.x + x + dx + reach(j.room[0]) * cos,
      P.y + pivot + j.y,
      P.z + z + dz + reach(j.room[1]) * sin,
    ),
    Q,
    S.set(1, 1, 1),
  );
  return m.premultiply(T);
}

/** The longest that many things take to be let go of, s. */
export const CASCADE = 1.5;
/** All splashes and puffs of one cascade together are worth this many of a single thing. */
export const BUDGET = 4;

/** Many things at once: large ones first, quickly one after another, with the effects shared out between them. */
export function cascade(bodies: readonly Body[]): { wait: number; share: number }[] {
  const n = bodies.length,
    last = Math.max(1, n - 1),
    span = Math.min(CASCADE, 0.16 * (n - 1)),
    out = bodies.map(() => ({ wait: 0, share: 1 })),
    total = bodies.reduce((s, b) => s + b.radius, 0) || 1;
  [...bodies.keys()]
    .sort((a, b) => bodies[b].mass - bodies[a].mass)
    .forEach((k, rank) => {
      out[k].wait = span * (rank / last) ** 0.85;
      out[k].share = Math.min(1, (BUDGET * bodies[k].radius) / total);
    });
  return out;
}
