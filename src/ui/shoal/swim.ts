import { clamp, hash } from "../figures/shapes";
import type { Spot, TankBox } from "../cutaway/layout";

/** How the animals of the drawn tank move. Centimetres and seconds; x from the left pane, y up from the floor. */

export interface School {
  key: string;
  /** The animal, when several groups may be of the same one: those that live here, and those being considered. */
  kind?: string;
  /** Not in the tank yet. They show up in the water, and are the ones that stay when they are added. */
  considered?: boolean;
  lengthCm: number;
  heightCm: number;
  /** Swims with its own kind. */
  schools: boolean;
  /** Lives on the bottom: short trips and long pauses. */
  rests: boolean;
  /** Walks or crawls, so its body does not wave. */
  walks: boolean;
}

export interface Swimmer {
  school: School;
  /** Its number in the school, and with that its place in the layout. */
  index: number;
  x: number;
  y: number;
  /** Height it likes to keep. */
  home: number;
  vx: number;
  vy: number;
  /** From -1, facing left, to 1. In between it is turning towards or away from the glass. */
  face: number;
  /** Where the wave along its body stands, in radians. */
  beat: number;
  /** Nose down is positive, in radians. */
  roll: number;
  /** 0 at the back of the tank, 1 at the front glass. */
  near: number;
  doing: "swimming" | "falling" | "leaving" | "fading";
  /** 1 when fully there. New ones appear and removed ones vanish in the air above the tank. */
  shown: number;
  /** Seconds until it falls. A large group comes in one after the other. */
  wait: number;
  /** Its part of what the water does, so that many together do not make a storm. */
  share: number;
  /** How much of the line around a considered animal is left. It fades when the animal is added. */
  halo: number;
}

interface Trip {
  x: number;
  y: number;
  until: number;
}

export interface Splash {
  xCm: number;
  /** Of the animal. Negative when it leaves the water. */
  lengthCm: number;
  /** 1 for an animal on its own, less for one of many. */
  share: number;
}

/** A large group is in the water after this many seconds. */
const CASCADE_S = 0.5;
/** This many animals may each hit the water with all their weight. */
const FULL_SPLASHES = 3;
const shareOf = (count: number) => Math.min(1, (FULL_SPLASHES / count) ** 0.6);

/** Bodies fill about this much of the box around them. */
const FULLNESS = 0.6;
/** What the animals in front of a floating title may cover of the water, so that it can still be read. */
const FRONT_COVER = 0.1;
/** Where animals cover more of the water than this, a single one before a figure would hide what is left of it. */
const CROWDED = 0.4;

/**
 * From which depth on animals swim in front of the title that floats in their tank. While they are few, all of them
 * do. Of many only the nearest do, and in a crowd of large ones none does.
 */
export function frontFrom(swimmers: readonly Pick<Swimmer, "near" | "school">[], box: TankBox) {
  const area = box.lengthCm * box.waterCm;
  const bodyOf = ({ lengthCm, heightCm }: School) => lengthCm * heightCm * FULLNESS;
  if (swimmers.reduce((sum, s) => sum + bodyOf(s.school), 0) > area * CROWDED) return Infinity;
  let left = area * FRONT_COVER;
  let from = 0;
  for (const { near, school } of [...swimmers].sort((a, b) => b.near - a.near)) {
    left -= bodyOf(school);
    // The nearest one always does.
    if (left < 0 && from > 0) return from;
    from = near;
  }
  return 0;
}

/** Body lengths per second when nothing is the matter. Small fish are livelier for their size. */
const cruise = ({ lengthCm, rests, walks, schools }: School): number =>
  lengthCm *
  (walks ? 0.12 : rests ? 0.24 : schools ? 0.5 : 0.26) *
  Math.min(1, 14 / (lengthCm + 6));

const turn = (from: number, to: number, share: number) => from + (to - from) * Math.min(1, share);

const isIn = (s: Swimmer) => s.doing === "swimming" || s.doing === "falling";

export class Shoals {
  swimmers: Swimmer[] = [];
  /** Animals at this depth or nearer pass in front of a title that floats in the tank. */
  front = 0;
  private box: TankBox = { lengthCm: 100, waterCm: 40, frontCm: 4, backCm: 6 };
  private trips = new Map<string, Trip>();
  private time = 0;
  /** Added animals were in the water before, so the surface answers once for all of them. */
  private greeting: Splash | null = null;
  private readonly next: () => number;

  constructor(random: () => number = Math.random) {
    this.next = random;
  }

  /**
   * Brings the animals in line with the design. `spots` says where each one belongs. When `lively`, new ones drop in
   * from above, removed ones are lifted out, and considered ones come and go in the water and turn into real ones
   * where they are. Otherwise everybody is simply in place.
   */
  sync(schools: readonly School[], spots: readonly Spot[], box: TankBox, lively: boolean): void {
    this.box = box;
    const here = new Set(lively ? this.swimmers.filter(isIn) : []);
    const gone = lively ? this.swimmers.filter((s) => !isIn(s)) : [];
    const kept: Swimmer[] = [];
    const missing: { school: School; spot: Spot }[] = [];
    const stay = (s: Swimmer, school: School, spot: Spot) => {
      here.delete(s);
      s.school = school;
      s.index = spot.index;
      s.home = spot.y;
      kept.push(s);
    };
    for (const school of schools) {
      const own = new Map(
        [...here].filter((s) => s.school.key === school.key).map((s) => [s.index, s]),
      );
      for (const spot of spots) {
        if (spot.shoal !== school.key) continue;
        const swimmer = own.get(spot.index);
        if (swimmer) stay(swimmer, school, spot);
        else missing.push({ school, spot });
      }
    }

    const joined: Swimmer[] = [];
    const falling: Swimmer[] = [];
    for (const { school, spot } of missing) {
      const guest = school.considered
        ? undefined
        : [...here].find((s) => s.school.considered && s.school.kind === school.kind);
      if (guest) {
        stay(guest, school, spot);
        guest.vx = guest.face * cruise(school) * 3.4;
        joined.push(guest);
        continue;
      }
      const swimmer = this.create(school, spot);
      kept.push(swimmer);
      if (!lively) continue;
      swimmer.shown = 0;
      if (!school.considered) falling.push(swimmer);
    }
    this.dropIn(falling);
    if (joined.length)
      this.greeting = {
        xCm: joined.reduce((sum, s) => sum + s.x, 0) / joined.length,
        lengthCm: joined[0].school.lengthCm,
        share: 0.7,
      };
    this.takeOut([...here]);
    this.swimmers = [...kept, ...gone, ...here].sort((a, b) => a.near - b.near);
    this.front = frontFrom(kept, box);
  }

  private create(school: School, spot: Spot): Swimmer {
    const face = spot.flip ? 1 : -1;
    // The same every time, so that a still picture keeps its order.
    const depth = (hash(`${school.kind ?? school.key}${spot.index}`) % 997) / 997;
    return {
      school,
      index: spot.index,
      x: spot.x,
      y: spot.y,
      home: spot.y,
      vx: face * cruise(school) * (school.considered ? 2.4 : 0.5),
      vy: 0,
      face,
      beat: depth * 9,
      roll: 0,
      near: school.considered ? 0.6 + depth * 0.4 : depth,
      doing: "swimming",
      shown: 1,
      wait: 0,
      share: 1,
      halo: school.considered ? 1 : 0,
    };
  }

  /** From the air, one after the other and spread over the tank. */
  private dropIn(swimmers: readonly Swimmer[]): void {
    const spread = swimmers.length > 6 ? 0.8 : 0.52;
    const start = this.next();
    swimmers.forEach((s, i) => {
      const { lengthCm } = this.box;
      const side = Math.min(s.school.lengthCm * 0.5, lengthCm / 2);
      const u = 0.5 + (((start + i * 0.618) % 1) - 0.5) * spread;
      s.doing = "falling";
      s.x = clamp(u * lengthCm, side, lengthCm - side);
      s.y = Infinity;
      s.roll = 0.65;
      s.wait = i * Math.min(0.07, CASCADE_S / swimmers.length);
      s.share = shareOf(swimmers.length);
    });
  }

  private takeOut(swimmers: readonly Swimmer[]): void {
    const lifted = swimmers.filter((s) => !s.school.considered).length;
    for (const s of swimmers) {
      s.doing = s.school.considered ? "fading" : "leaving";
      if (s.school.considered) continue;
      s.share = shareOf(lifted);
      s.vx *= 0.4;
      s.vy = Math.max(s.vy, 0);
    }
  }

  /** `pxPerCm` makes a fall look the same in a small and in a large drawing, `airCm` is how high it may start. */
  step(seconds: number, pxPerCm: number, airCm: number, splash: (at: Splash) => void): void {
    this.time += seconds;
    if (this.greeting) splash(this.greeting);
    this.greeting = null;
    const pull = 1500 / pxPerCm;
    const flocks = this.flocks();
    for (const s of this.swimmers) {
      if (s.doing === "falling") this.fall(s, seconds, pull, airCm, splash);
      else if (s.doing === "leaving") this.rise(s, seconds, pull, airCm, splash);
      else {
        s.shown = clamp(s.shown + seconds * (s.doing === "fading" ? -6 : 5), 0, 1);
        this.swim(s, seconds, flocks);
      }
      s.halo = clamp(s.halo + seconds * (s.school.considered ? 5 : -2.6), 0, 1);
    }
    this.swimmers = this.swimmers.filter((s) => s.shown > 0 || isIn(s));
  }

  private fall(
    s: Swimmer,
    dt: number,
    pull: number,
    airCm: number,
    splash: (at: Splash) => void,
  ): void {
    const { waterCm } = this.box;
    s.wait -= dt;
    if (s.wait > 0) return;
    if (s.y === Infinity) s.y = waterCm + airCm * (0.7 + this.next() * 0.3);
    s.shown = Math.min(1, s.shown + dt * 9);
    const before = s.y;
    s.vy -= pull * dt;
    s.y += s.vy * dt;
    if (before >= waterCm && s.y < waterCm)
      splash({ xCm: s.x, lengthCm: s.school.lengthCm, share: s.share });
    if (s.y >= waterCm) return;
    s.vy *= Math.exp(-7 * dt);
    s.roll *= Math.exp(-3 * dt);
    s.beat += dt * 14;
    // Bottom animals sink all the way, the others swim off as soon as they are slow enough.
    const deep = s.school.rests ? s.y <= s.home : s.vy > -pull * 0.05;
    if (s.school.rests) s.vy = Math.min(s.vy, -pull * 0.025);
    if (!deep && s.y > s.home) return;
    s.doing = "swimming";
    s.vy *= 0.5;
    s.vx = s.face * cruise(s.school) * 2.4;
  }

  private rise(
    s: Swimmer,
    dt: number,
    pull: number,
    airCm: number,
    splash: (at: Splash) => void,
  ): void {
    const { waterCm } = this.box;
    const before = s.y;
    s.vy += pull * 0.62 * dt;
    s.y += s.vy * dt;
    s.x += s.vx * dt;
    s.beat += dt * 24;
    s.roll = turn(s.roll, -0.5, dt * 5);
    if (before <= waterCm && s.y > waterCm)
      splash({ xCm: s.x, lengthCm: -s.school.lengthCm * 0.6, share: s.share });
    if (s.y > waterCm) s.shown = clamp(1 - (s.y - waterCm) / (airCm * 0.6), 0, 1);
  }

  /** The middle of every school and where it is heading. A new trip starts every few seconds. */
  private flocks() {
    const flocks = new Map<string, { x: number; y: number; n: number; trip: Trip }>();
    for (const s of this.swimmers) {
      if (s.doing !== "swimming") continue;
      const flock = flocks.get(s.school.key) ?? {
        x: 0,
        y: 0,
        n: 0,
        trip: { x: 0, y: 0, until: 0 },
      };
      flock.x += s.x;
      flock.y += s.y;
      flock.n++;
      flocks.set(s.school.key, flock);
    }
    for (const [key, flock] of flocks) {
      flock.x /= flock.n;
      flock.y /= flock.n;
      let trip = this.trips.get(key);
      if (!trip || this.time > trip.until) {
        const first = !trip;
        trip = {
          x: first ? flock.x : this.box.lengthCm * (0.14 + this.next() * 0.72),
          y: (this.next() - 0.5) * this.box.waterCm * 0.14,
          until: this.time + 4 + this.next() * 8,
        };
        this.trips.set(key, trip);
      }
      flock.trip = trip;
    }
    return flocks;
  }

  private swim(s: Swimmer, dt: number, flocks: ReturnType<Shoals["flocks"]>): void {
    const { school } = s;
    const { lengthCm: long, heightCm: tall, rests } = school;
    const speed = cruise(school);
    const flock = flocks.get(school.key);
    const own = s.near * 40;
    // Bottom animals sit still most of the time, each in its own rhythm.
    const awake = rests ? clamp(Math.sin(this.time * 0.33 + own) * 3 - 1.2, 0, 1) : 1;
    let ax = Math.sin(this.time * 0.7 + own) * speed * 0.9;
    let ay = Math.sin(this.time * 0.9 + own * 3) * speed * 0.35;
    if (flock) {
      const pull = school.schools ? 0.12 : 0.03;
      const toTrip = school.schools ? 0.1 : 0.05;
      ax += (flock.trip.x - s.x) * (toTrip / (1 + flock.n * 0.02)) + (flock.x - s.x) * pull;
      ay += (s.home + flock.trip.y - s.y) * 0.3;
    }
    for (const other of this.swimmers) {
      if (other === s || other.doing !== "swimming") continue;
      const dx = s.x - other.x;
      const dy = (s.y - other.y) * 1.7;
      const reach = (long + other.school.lengthCm) * 0.52;
      const gap = Math.hypot(dx, dy);
      if (gap >= reach || gap < 0.01) continue;
      const push = (1 - gap / reach) * 2.7 * Math.min(long, 12);
      ax += (dx / gap) * push * 0.7;
      ay += (dy / gap) * push;
    }
    ax *= awake;
    // Glass, bed and surface are soft until close, then firm.
    const side = Math.min(long * 0.6, this.box.lengthCm / 2);
    if (s.x < side) ax += (side - s.x) * 6;
    if (s.x > this.box.lengthCm - side) ax -= (s.x - this.box.lengthCm + side) * 6;
    const floor = this.box.frontCm + tall * 0.5;
    // A long one that noses up or down needs more room.
    const roof = this.box.waterCm - tall * 0.52 - long * 0.03 - 0.5;
    if (rests) ay = (s.home - s.y) * 12;
    else if (floor < roof) {
      if (s.y < floor) ay += (floor - s.y) * 7;
      if (s.y > roof) ay -= (s.y - roof) * 7;
    }

    s.vx += ax * dt;
    s.vy += ay * dt;
    const pace = Math.hypot(s.vx, s.vy);
    const drag = pace > speed * 1.5 ? 2.2 : rests ? 2.4 - awake * 1.7 : 0.7;
    s.vx *= Math.exp(-drag * dt);
    s.vy *= Math.exp(-(drag + (rests ? 5 : 1.2)) * dt);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const heading = Math.abs(s.vx) > speed * 0.16 ? Math.sign(s.vx) : Math.sign(s.face) || 1;
    s.face = turn(s.face, heading, dt * (rests ? 4 : 7) * Math.min(1, 14 / long + 0.3));
    s.beat += dt * (rests ? awake * 7 : 2.6 + (pace / long) * 9) * Math.min(1, 9 / long + 0.35);
    const slope = rests ? 0 : clamp((-s.vy / (Math.abs(s.vx) + speed * 0.7)) * 0.7, -0.35, 0.35);
    s.roll = turn(s.roll, slope, dt * 4);
  }

  /** The animal at a point, or the nearest one within `slackCm` of it. The front one wins. */
  at(xCm: number, yCm: number, slackCm: number): Swimmer | null {
    let best: Swimmer | null = null;
    let least = 1;
    for (const s of this.swimmers) {
      if (s.doing !== "swimming") continue;
      const a = Math.max(s.school.lengthCm * 0.5, slackCm);
      const b = Math.max(s.school.heightCm * 0.5, slackCm);
      const d = Math.hypot((s.x - xCm) / a, (s.y - yCm) / b) - s.near * 0.05;
      if (d >= least) continue;
      least = d;
      best = s;
    }
    return best;
  }

  /** The smallest upright rectangle around all animals of a school, or null when none is swimming. */
  bounds(key: string): { left: number; right: number; low: number; high: number } | null {
    const own = this.swimmers.filter((s) => s.school.key === key && s.doing === "swimming");
    if (own.length === 0) return null;
    const { lengthCm: long, heightCm: tall } = own[0].school;
    return {
      left: Math.min(...own.map((s) => s.x)) - long / 2,
      right: Math.max(...own.map((s) => s.x)) + long / 2,
      low: Math.min(...own.map((s) => s.y)) - tall / 2,
      high: Math.max(...own.map((s) => s.y)) + tall / 2,
    };
  }
}
