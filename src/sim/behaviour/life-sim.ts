import { Field } from "./field.ts";
import { CAPACITY, Herd, Mode } from "./herd.ts";
import { intend, think } from "./mind.ts";
import { Mood, moodWord } from "./moods.ts";
import { cling, contain, pose, swim, walk } from "./motion.ts";
import { NeighbourGrid } from "./neighbours.ts";
import { Rng } from "./rng.ts";
import type { Scene } from "./scene.ts";
import { LAZY } from "./scene.ts";
import { alarm, makeWay, perceive } from "./senses.ts";
import { newShoal, updateShoals } from "./shoal.ts";
import type { Traits } from "./traits.ts";
import { deriveTraits } from "./traits.ts";
import type { Environment, StockEntry, World } from "./types.ts";
import { length2, length3 } from "./maths.ts";

const MAX_STEP = 1 / 30;
/** Food pieces that can be tracked at once; animals ignore any beyond this. */
const MAX_FOOD = 1024;

/** Longest body that can still turn round and stand upright in this tank. */
const longestFor = (w: World) => Math.min(1.7 * w.halfLength, 1.92 * w.halfWidth);

/** Share the places out in proportion when a stock list is larger than the arrays. */
function placesFor(stock: readonly StockEntry[]): number[] {
  const asked = stock.map((e) => Math.max(0, Math.floor(e.count)));
  const total = asked.reduce((a, b) => a + b, 0);
  if (total <= CAPACITY) return asked;
  const scale = (CAPACITY - stock.length) / total;
  return asked.map((n) => (n > 0 ? Math.max(1, Math.floor(n * scale)) : 0));
}

/**
 * Everything alive in the tank. Pure TypeScript: give it a world, a stock list and a clock, and read
 * positions, poses and moods from typed arrays that never move in memory.
 *
 * Conventions for the renderer
 * - `position` is the body axis midpoint for fish and the contact point under the body for everything
 *   with feet, matching the model origins. `forward` and `up` are unit vectors and always at right angles.
 * - `bend` is positive when the head swings to the animal's right (+z in the model frame). At 1 the
 *   head and tail point about 80 degrees apart.
 * - `phase` is the tail beat for fish and the step cycle for walkers. `amplitude` fades to almost 0 in a glide.
 * - `pectoral` is fin sculling for fish, busy claws or feeding arms for shrimp, crabs and crayfish.
 * - `velocity` is the true displacement over the last update, current included.
 */
export class LifeSim {
  onEat?: (food: number, animal: number) => void;
  onSurface?: (x: number, z: number, strength: number) => void;
  /** An animal of this length goes through the surface: let in, or lifted out. */
  onPass?: (x: number, z: number, size: number, comesIn: boolean) => void;
  /** A newcomer that lives on the bottom has reached it. */
  onLand?: (x: number, y: number, z: number, size: number) => void;

  private readonly herd = new Herd();
  private readonly scene: Scene;
  private stock: StockEntry[] = [];
  private places: number[] = [];
  private readonly before = new Float32Array(CAPACITY * 3);
  private readonly probe = new Float32Array(3);
  /** Scratch list of animals, for restocking and for ranking wakes. */
  private readonly order = new Int32Array(CAPACITY);
  private readonly wakeForce = new Float32Array(CAPACITY);
  private readonly pointerAt = new Float32Array(3);
  private pointerStrength = 0;
  private lamp = -1;
  private entrance = 0;

  readonly stockIndex: Uint16Array = this.herd.stockIndex;
  readonly size: Float32Array = this.herd.size;
  readonly position: Float32Array = this.herd.position;
  readonly velocity: Float32Array = this.herd.velocity;
  readonly forward: Float32Array = this.herd.forward;
  readonly up: Float32Array = this.herd.up;
  readonly bend: Float32Array = this.herd.bend;
  readonly phase: Float32Array = this.herd.phase;
  readonly amplitude: Float32Array = this.herd.amplitude;
  readonly pectoral: Float32Array = this.herd.pectoral;
  readonly mood: Uint8Array = this.herd.mood;
  readonly hunger: Float32Array = this.herd.hunger;
  /** Added to the height at which an animal is drawn while it is let in or taken out, m. */
  readonly lift: Float32Array = this.herd.lift;
  /** Above 0 while an animal waits to be let in: not to be drawn yet. */
  readonly wait: Float32Array = this.herd.wait;

  constructor(world: World, seed: number) {
    const field = new Field(world);
    const grid = new NeighbourGrid(CAPACITY);
    grid.fit(field);
    this.scene = {
      herd: this.herd,
      grid,
      rng: new Rng(seed),
      field,
      traits: [],
      shoals: [],
      longest: 0,
      night: 0,
      calm: 0,
      tick: 0,
      food: [],
      claims: new Uint8Array(MAX_FOOD),
      pointer: null,
      pointerSpeed: 0,
      onEat: (food, animal) => this.onEat?.(food, animal),
      onSurface: (x, z, strength) => this.onSurface?.(x, z, strength),
    };
  }

  get count(): number {
    return this.herd.count;
  }

  moodName(i: number): string {
    return moodWord(this.herd.mood[i]);
  }

  /** The tank, its floor, rocks or plants changed. Animals keep their places where those still exist. */
  setWorld(world: World): void {
    const sc = this.scene;
    sc.field = new Field(world);
    sc.grid.fit(sc.field);
    this.refit();
    for (let i = 0; i < this.herd.count; i++) this.settle(i);
  }

  /** Something came down, or moved fast, here. Those nearby dart away and calm down again. Force 0..1. */
  startle(x: number, y: number, z: number, force: number): void {
    alarm(this.scene, x, y, z, Math.min(1, force), false);
  }

  /** Something solid goes through the water here, with its foot at y. */
  makeWay(x: number, y: number, z: number, radius: number, height: number): void {
    makeWay(this.scene, x, y, z, radius, height);
  }

  /**
   * Lifts out the animals that a new stock list leaves out. Give the list to `setStock` once they are gone, after
   * about three quarters of a second. Returns how many there are.
   */
  takeOut(stock: readonly StockEntry[]): number {
    const { herd: h } = this;
    const places = placesFor(stock);
    let at = 0;
    let gone = 0;
    this.stock.forEach((e, n) => {
      const now = stock.findIndex((s) => s.species.id === e.species.id);
      for (let c = now < 0 ? 0 : places[now]; c < this.places[n]; c++) {
        h.going[at + c] = 1;
        gone++;
      }
      at += this.places[n];
    });
    return gone;
  }

  /** New stock list. Individuals of species that stay keep swimming; newcomers are let in at the surface. */
  setStock(stock: StockEntry[], opening = this.herd.count === 0): void {
    const { herd: h, scene: sc } = this;
    const f = sc.field;
    const places = placesFor(stock);
    const slots = new Map<string, { from: number; left: number }>();
    let at = 0;
    this.stock.forEach((e, n) => {
      slots.set(e.species.id, { from: at, left: this.places[n] });
      at += this.places[n];
    });
    const shoals = stock.map((e) => {
      const old = this.stock.findIndex((o) => o.species.id === e.species.id);
      return old >= 0 ? sc.shoals[old] : newShoal();
    });

    let count = 0;
    const owner: number[] = [];
    stock.forEach((e, n) => {
      const kept = slots.get(e.species.id);
      for (let c = 0; c < places[n]; c++) {
        this.order[count] = kept && kept.left > 0 ? kept.from : -1;
        if (kept && kept.left > 0) {
          kept.from++;
          kept.left--;
        }
        owner[count++] = n;
      }
    });
    h.permute(this.order, count);
    this.stock = stock;
    this.places = places;
    sc.shoals = shoals;
    // Indices into the old order mean nothing now.
    h.partner.fill(0);
    for (let i = 0; i < count; i++) {
      h.stockIndex[i] = owner[i];
      if (
        h.mood[i] === Mood.chasing ||
        h.mood[i] === Mood.fleeing ||
        h.mood[i] === Mood.displaying
      ) {
        h.mood[i] = Mood.exploring;
        h.timer[i] = 0;
      }
    }
    for (let i = 0; i < count; i++) if (this.order[i] < 0) h.build[i] = sc.rng.range(0.9, 1.06);
    this.refit();
    this.entrance = sc.rng.sign();
    shoals.forEach((s, n) => {
      if (s.count > 0 || places[n] === 0) return;
      const t = sc.traits[n];
      sc.field.freeSpot(
        sc.rng,
        t.length,
        t.grounded ? 0.02 : t.low,
        t.grounded ? 0.02 : t.high,
        this.probe,
        0,
      );
      s.x = s.gx = this.probe[0];
      s.y = s.gy = this.probe[1];
      s.z = s.gz = this.probe[2];
      s.spread = 0.62 * Math.cbrt(places[n]) * t.spacing * t.length + 0.4 * t.length;
    });
    const newcomers = opening ? 0 : this.order.subarray(0, count).filter((k) => k < 0).length;
    let nth = 0;
    for (let i = 0; i < count; i++) {
      // A change of mind: those already in the net go back.
      if (h.going[i] === 1) {
        h.going[i] = 0;
        h.lift[i] = Math.min(h.lift[i], f.waterY + 0.02 - h.position[i * 3 + 1]);
      }
      if (this.order[i] >= 0) continue;
      this.arrive(i, opening);
      if (opening) continue;
      h.lift[i] = Math.max(0, f.waterY + 0.02 - h.position[i * 3 + 1]);
      // One after another, however many there are.
      h.wait[i] =
        0.05 + (Math.min(1.3, 0.16 * (newcomers - 1)) * nth++) / Math.max(1, newcomers - 1);
    }
  }

  /** Traits and sizes depend on both the stock and the tank. */
  private refit(): void {
    const { herd: h, scene: sc } = this;
    const f = sc.field;
    const longest = longestFor(f.world);
    sc.traits = this.stock.map((e) => deriveTraits(e, longest, 2 * f.halfLength));
    let deepest = 0;
    for (let x = -4; x <= 4; x++)
      for (let z = -2; z <= 2; z++)
        deepest = Math.max(
          deepest,
          f.waterY - f.floor((x / 4) * f.halfLength, (z / 2) * f.halfWidth),
        );
    sc.longest = 0;
    for (let i = 0; i < h.count; i++) {
      const t = sc.traits[h.stockIndex[i]];
      const height = Math.max(t.top + t.belly, t.profile?.height ?? 0);
      h.size[i] = Math.min(t.length * h.build[i], longest, (0.85 * deepest) / height);
      sc.longest = Math.max(sc.longest, h.size[i]);
    }
  }

  /**
   * First appearance of an animal: already at home when the tank opens, otherwise released at the
   * surface. Animals that live on the bottom are set down there by hand, each in its own spot.
   */
  private arrive(i: number, opening: boolean): void {
    const { herd: h, scene: sc } = this;
    const { rng, field: f } = sc;
    const t = sc.traits[h.stockIndex[i]];
    const shoal = sc.shoals[h.stockIndex[i]];
    const k = i * 3;
    const L = h.size[i];
    h.boldness[i] = rng.next();
    h.hunger[i] = rng.range(0.3, 0.75);
    h.phase[i] = rng.range(0, 40);
    h.yaw[i] = rng.range(-Math.PI, Math.PI);
    h.cooldown[i] = rng.range(2, 20);
    h.breath[i] = t.breath ? rng.range(0.15, 1) * t.breath[1] : 0;
    h.partner[i] = 0;
    h.meal[i] = -1;
    h.pace[i] = 1;
    h.mode[i] = Mode.swim;
    h.mood[i] = Mood.exploring;
    h.timer[i] = rng.range(0, 2.5);

    const crawls = t.style === "snail" || t.style === "shrimp" || t.style === "clinger";
    if (opening || t.grounded || crawls) {
      if (t.cohesion > 0.3 && shoal && this.places[h.stockIndex[i]] > 2 && !t.grounded) {
        const s = shoal.spread * 0.6;
        h.position[k] = shoal.x + s * rng.bell();
        h.position[k + 1] = shoal.y + s * 0.5 * rng.bell();
        h.position[k + 2] = shoal.z + s * rng.bell();
      } else
        f.freeSpot(
          rng,
          0.5 * L,
          t.grounded || crawls ? 0 : t.low,
          t.grounded || crawls ? 0 : t.high,
          h.position,
          k,
        );
      if (t.style === "shoaler") h.mood[i] = Mood.schooling;
    } else {
      // Let out of the bag in one back corner, a hand's width apart, facing the open tank.
      const n = rng.next();
      h.position[k] = this.entrance * (f.halfLength * rng.range(0.55, 0.85) - 0.3 * L);
      h.position[k + 2] = -f.halfWidth * rng.range(0.1, 0.7);
      h.position[k + 1] = f.waterY - t.top * L - 0.01 - 0.05 * n;
      h.yaw[i] = Math.atan2(rng.range(-0.1, 0.4), -this.entrance);
      h.timer[i] = rng.range(2, 5);
      h.pace[i] = 0.6;
      f.freeSpot(rng, 0.5 * L, t.grounded ? 0.03 : t.low, t.grounded ? 0.03 : t.high, h.goal, k);
    }
    if (t.grounded || crawls) {
      const x = h.position[k];
      const z = h.position[k + 2];
      h.position[k + 1] = f.floor(x, z) + (t.footed ? 0 : t.belly * L);
      h.mode[i] = crawls ? Mode.cling : Mode.ground;
      h.mood[i] = crawls ? Mood.grazing : Mood.resting;
      h.pace[i] = 0;
    }
    pose(h, i);
    h.wish.set(h.forward.subarray(k, k + 3), k);
    if (!opening)
      h.goal[k + 1] = Math.max(h.goal[k + 1], f.floor(h.goal[k], h.goal[k + 2]) + 0.5 * L);
    this.claimHome(i, t);
    this.settle(i);
  }

  /** Give a territorial animal the most private of a few sheltered spots. */
  private claimHome(i: number, t: Traits): void {
    const { herd: h, scene: sc, probe } = this;
    const k = i * 3;
    let best = -1;
    for (let tries = 0; tries < (t.territory ? 8 : 1); tries++) {
      if (tries % 2 === 0)
        sc.field.shelter(
          sc.rng,
          0.5 * h.size[i],
          h.position[k],
          h.position[k + 1],
          h.position[k + 2],
          probe,
          0,
        );
      else sc.field.freeSpot(sc.rng, 0.5 * h.size[i], t.low, 0.5 * (t.low + t.high), probe, 0);
      let room = Infinity;
      for (let j = 0; j < i; j++) {
        if (!sc.traits[h.stockIndex[j]].territory) continue;
        room = Math.min(room, length2(h.home[j * 3] - probe[0], h.home[j * 3 + 2] - probe[2]));
      }
      if (room <= best) continue;
      best = room;
      h.home.set(probe, k);
    }
  }

  /** Move an animal straight to the nearest place where its body fits. Only for arrivals and rebuilt tanks. */
  private settle(i: number): void {
    const { herd: h, scene: sc } = this;
    const f = sc.field;
    const t = sc.traits[h.stockIndex[i]];
    const k = i * 3;
    const L = h.size[i];
    h.position[k] = Math.min(f.halfLength, Math.max(-f.halfLength, h.position[k]));
    h.position[k + 2] = Math.min(f.halfWidth, Math.max(-f.halfWidth, h.position[k + 2]));
    const floor = f.floor(h.position[k], h.position[k + 2]);
    h.position[k + 1] = Math.min(f.waterY - t.top * L, Math.max(floor, h.position[k + 1]));
    for (let n = 0; n < 40; n++) {
      if (h.mode[i] === Mode.cling) {
        const hit = f.surface(h.position[k], h.position[k + 1], h.position[k + 2], 0.5 * L);
        const step = hit.distance - (t.footed ? 0 : t.belly * L);
        h.position[k] -= hit.nx * step;
        h.position[k + 1] -= hit.ny * step;
        h.position[k + 2] -= hit.nz * step;
      }
      contain(h, i, t, f, 0.1);
    }
    h.speed[i] *= 0.5;
  }

  update(dt: number, env: Environment): void {
    const { herd: h, scene: sc } = this;
    const time = Math.min(dt, 0.25);
    if (!(time > 0) || h.count === 0) return;
    sc.food = env.food;
    sc.calm = Math.min(1, Math.max(0, env.calm));
    this.watchPointer(env, time);
    this.watchLamp(env.light);

    const used = h.count * 3;
    for (let a = 0; a < used; a++) this.before[a] = h.position[a];
    const steps = Math.ceil(time / MAX_STEP - 1e-6);
    for (let n = 0; n < steps; n++) this.step(time / steps, env.light);
    this.carry(time);
    const rate = 1 / time;
    for (let a = 0; a < used; a++) h.velocity[a] = (h.position[a] - this.before[a]) * rate;
  }

  private step(dt: number, light: number): void {
    const { herd: h, scene: sc } = this;
    const { rng, field: f, traits } = sc;
    sc.tick++;
    sc.night += (1 - Math.min(1, light * 1.6) - sc.night) * (1 - Math.exp(-dt / 7));
    sc.grid.fill(h.position, h.count);
    updateShoals(sc, dt);
    if (sc.food.length > 0) {
      sc.claims.fill(0);
      for (let i = 0; i < h.count; i++)
        if (h.wait[i] === 0 && h.mood[i] === Mood.feeding && h.meal[i] >= 0 && h.meal[i] < MAX_FOOD)
          sc.claims[h.meal[i]]++;
    }
    for (let i = 0; i < h.count; i++) {
      // A fish still in the bag (or already lifted out) cannot swim, feed or splash.
      if (h.wait[i] > 0) continue;
      const t = traits[h.stockIndex[i]];
      if ((sc.tick + i) % 4 === 0) this.feelCurrent(i, t, dt * 4);
      const p = perceive(sc, i, t);
      think(sc, i, t, p, dt);
      const urgent = intend(sc, i, t, p, dt);
      const mode = h.mode[i];
      if (mode === Mode.cling) cling(h, i, t, f, rng, urgent, dt);
      else if (mode === Mode.ground) walk(h, i, t, f, rng, urgent, dt);
      else swim(h, i, t, f, rng, urgent, dt);
      const contact = length3(p.contactX, p.contactY, p.contactZ);
      if (contact > 0) {
        // A crowded arrival must not launch a fish across the tank.
        const amount = Math.min(1, (Math.max(0.02, t.burst * 0.8 - h.speed[i]) * dt) / contact);
        h.position[i * 3] += p.contactX * amount;
        h.position[i * 3 + 1] += p.contactY * amount;
        h.position[i * 3 + 2] += p.contactZ * amount;
      }
      contain(h, i, t, f, dt);
      // The hand already makes a single splash when the animal passes through.
      if (h.lift[i] === 0) this.disturbSurface(i, t, dt);
    }
  }

  /** Brings newcomers down from the surface to where they live, and lifts out those that leave. */
  private carry(dt: number): void {
    const { herd: h, scene: sc } = this;
    for (let i = 0; i < h.count; i++) {
      const k = i * 3;
      if (h.going[i] === 1) {
        if (h.wait[i] > 0) continue;
        // A net is slow at first, and not all are at the same place in it.
        h.lift[i] += (0.12 + 0.02 * (i % 4) + 3.6 * h.lift[i]) * dt;
        if (h.lift[i] < sc.field.waterY + h.size[i] - h.position[k + 1]) continue;
        h.wait[i] = 1;
        this.onPass?.(h.position[k], h.position[k + 2], h.size[i], false);
        continue;
      }
      if (h.wait[i] > 0) {
        h.wait[i] -= dt;
        if (h.wait[i] > 0) continue;
        h.wait[i] = 0;
        this.onPass?.(h.position[k], h.position[k + 2], h.size[i], true);
      }
      if (h.lift[i] <= 0) continue;
      const t = sc.traits[h.stockIndex[i]];
      const settles = t.grounded || h.mode[i] === Mode.cling;
      // Swimmers catch themselves at once. What lives on the bottom sinks there, a snail like a pebble.
      const speed = settles ? Math.min(0.22, 0.09 + h.size[i]) : 0.03 + 3.2 * h.lift[i];
      h.lift[i] = Math.max(0, h.lift[i] - speed * dt);
      if (h.lift[i] === 0 && settles)
        this.onLand?.(h.position[k], h.position[k + 1], h.position[k + 2], h.size[i]);
    }
  }

  /** Fish hold their place against most of the current and give way to a little of it. */
  private feelCurrent(i: number, t: Traits, dt: number): void {
    const { herd: h, probe } = this;
    const k = i * 3;
    probe[0] = probe[1] = probe[2] = 0;
    if (h.mode[i] === Mode.swim) {
      this.scene.field.world.flow(h.position[k], h.position[k + 1], h.position[k + 2], probe);
      const flow = length3(probe[0], probe[1], probe[2]);
      const slip = flow > 0 ? Math.min(0.22, (0.4 * t.cruise) / flow) : 0;
      for (let a = 0; a < 3; a++) probe[a] *= slip;
    }
    const settle = 1 - Math.exp(-dt / 0.5);
    for (let a = 0; a < 3; a++) h.current[k + a] += (probe[a] - h.current[k + a]) * settle;
  }

  /** A back or tail that moves fast just under the surface wrinkles it. */
  private disturbSurface(i: number, t: Traits, dt: number): void {
    const { herd: h, scene: sc } = this;
    h.ripple[i] -= dt;
    if (h.ripple[i] > 0 || h.mode[i] !== Mode.swim) return;
    const L = h.size[i];
    const depth = sc.field.waterY - h.position[i * 3 + 1] - t.top * L;
    if (depth > 0.35 * L || h.speed[i] < 2.2 * t.cruise) return;
    h.ripple[i] = 0.25;
    this.onSurface?.(
      h.position[i * 3],
      h.position[i * 3 + 2],
      Math.min(0.5, 2.5 * h.speed[i] * Math.sqrt(L)),
    );
  }

  private watchPointer(env: Environment, dt: number): void {
    const { scene: sc, pointerAt: at } = this;
    const p = env.pointer;
    if (p) {
      const moved = sc.pointer ? length3(p.x - at[0], p.y - at[1], p.z - at[2]) / dt : 0;
      sc.pointerSpeed += (moved - sc.pointerSpeed) * (1 - Math.exp(-dt / 0.12));
      const tap = p.strength - this.pointerStrength;
      if (tap > 0.35) alarm(sc, p.x, p.y, p.z, Math.min(1, tap), false);
      else if (p.strength > 0.15 && sc.pointerSpeed > 0.45 && sc.tick % LAZY === 0) {
        alarm(
          sc,
          p.x,
          p.y,
          p.z,
          Math.min(1, p.strength + 0.2) * Math.min(1, sc.pointerSpeed / 1.2),
          false,
        );
      }
      this.pointerStrength = p.strength;
      at[0] = p.x;
      at[1] = p.y;
      at[2] = p.z;
    } else {
      this.pointerStrength = 0;
      sc.pointerSpeed = 0;
    }
    sc.pointer = p;
  }

  private watchLamp(light: number): void {
    const sc = this.scene;
    // The first reading sets the scene: a tank opened at night starts asleep.
    if (this.lamp < 0) sc.night = 1 - Math.min(1, light * 1.6);
    else if (Math.abs(light - this.lamp) > 0.45) {
      const f = sc.field;
      alarm(sc, 0, f.waterY, 0, 0.55 * Math.abs(light - this.lamp), true);
    }
    this.lamp = light;
  }

  /**
   * The strongest swimmers of the moment as x, y, z, vx, vy, vz, size, for pushing the water around.
   * Returns how many were written, strongest first.
   */
  wake(out: Float32Array, max: number): number {
    const { herd: h, wakeForce: force, order } = this;
    const room = Math.min(max, Math.floor(out.length / 7), CAPACITY);
    let n = 0;
    for (let i = 0; i < h.count; i++) {
      if (h.mode[i] === Mode.cling || h.wait[i] > 0) continue;
      const k = i * 3;
      if (h.position[k + 1] + h.lift[i] > this.scene.field.waterY) continue;
      const v = length3(h.velocity[k], h.velocity[k + 1], h.velocity[k + 2]);
      if (v < 0.01) continue;
      const f = v * h.size[i] * h.size[i];
      if (n === room && (room === 0 || f <= force[n - 1])) continue;
      let slot = n < room ? n++ : n - 1;
      for (; slot > 0 && force[slot - 1] < f; slot--) {
        force[slot] = force[slot - 1];
        order[slot] = order[slot - 1];
      }
      force[slot] = f;
      order[slot] = i;
    }
    for (let s = 0; s < n; s++) {
      const i = order[s];
      for (let a = 0; a < 3; a++) {
        out[s * 7 + a] = h.position[i * 3 + a] + (a === 1 ? h.lift[i] : 0);
        out[s * 7 + 3 + a] = h.velocity[i * 3 + a];
      }
      out[s * 7 + 6] = h.size[i];
    }
    return n;
  }
}
