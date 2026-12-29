import { Matrix4, Vector3 } from "three";
import type { PlacedItem } from "../../domain/types";
import type { Impact } from "../api";
import type { LifeSim } from "../behaviour";
import type { Flow } from "../water/flow";
import type { Bubbles } from "../water/particles";
import type { Silt } from "../water/silt";
import type { Drops } from "../water/spray";
import type { Waves } from "../water/waves";
import { printOf, type Print } from "./dents";
import {
  advance,
  besides,
  bodyOf,
  cascade,
  detourOf,
  grasp,
  isAway,
  letGo,
  release,
  takeOut,
  type Body,
  type Journey,
} from "./falling";
import type { Items } from "./items";
import type { Substrate } from "./substrate";
import type { Dims } from "./tank";

/** The parts of the tank that a hand in it moves. */
export interface Tank {
  readonly dims: Dims;
  readonly items: Items;
  readonly bed: Substrate | null;
  readonly life: LifeSim | null;
  readonly waves: Waves;
  readonly flow: Flow;
  readonly bubbles: Bubbles;
  readonly drops: Drops;
  readonly silt: Silt;
  /** The eye of somebody in the water, and where it looks. Null from outside. */
  readonly eye: { at: Vector3; look: Vector3 } | null;
  /** Tells water, fish and camera where the solid things are. */
  refresh(): void;
  /** Finds the outlets of filters and air stones again. */
  sources(): void;
  hear(impact: Omit<Impact, "pan">, at: Vector3): void;
}

interface Trip {
  item: PlacedItem;
  j: Journey;
  /** 0..1 of the full splash. */
  share: number;
  /** Its place in the design, and what it is right above or below now. */
  at: Vector3;
  now: Vector3;
  /** Stands on the bed rather than on a stone or the glass. */
  grounded: boolean;
  /** Seconds since it went under, or came out. */
  wet: number;
  dry: number;
  /** Bubbles and drips owed. */
  debt: number;
  glug: number;
  /** The hollow it stood in, for what falls back into it. */
  print?: Print;
}

/** A hollow that something has left, filling up. */
interface Hollow {
  print: Print;
  left: number;
  debt: number;
}

export type Standing = { item: PlacedItem; from: Matrix4 }[];

const rnd = (a: number, b: number) => a + (b - a) * Math.random();
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Rounds up as often as the part behind the point says, so that small numbers add up. */
const some = (n: number) => Math.floor(n + Math.random());

/** Most things that push the solved current at once. */
const PUSHERS = 6;
/** Seconds between two messages to fish and water while many things land. */
const REFRESH = 0.22;
/** Seconds that one sound needs to be heard as one. */
const APART = 0.06;

/** Everything that a hand does in the tank: letting go, moving, taking out, and what water, bed and animals make of it. */
export class Handling {
  /** For people who ask for reduced motion: things are simply there, with a faint ring. */
  still = false;
  /** How many of the currents of this frame are taken. */
  pushes = 0;
  private trips = new Map<string, Trip>();
  private hollows: Hollow[] = [];
  private vents: { x: number; y: number; z: number; r: number; left: number; debt: number }[] = [];
  private later: { in: number; run: () => void }[] = [];
  private prints = new Map<string, { key: string; print: Print }>();
  private bed: Substrate | null = null;
  private printed = false;
  private atOnce = true;
  private stale = false;
  private since = 0;
  private quiet = { surface: 0, bed: 0 };
  private held: string | null = null;
  private hand = { id: "", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fright: 0, debt: 0, dust: 0 };
  private m = new Matrix4();
  private v = new Vector3();
  private tank: Tank;

  constructor(tank: Tank) {
    this.tank = tank;
  }

  private body(i: PlacedItem): Body | null {
    const e = this.tank.items.entry(i);
    return e && e.mount?.type !== "hand" ? bodyOf(i, e) : null;
  }

  private place(i: PlacedItem, out = new Vector3()): Vector3 {
    return out.setFromMatrixPosition(this.tank.items.matrixOf(i, this.m));
  }

  private onBed(i: PlacedItem, at: Vector3): boolean {
    const { bed, items } = this.tank,
      mount = items.entry(i)?.mount?.type;
    return !!bed && (!mount || mount === "substrate") && at.y - bed.height(at.x, at.z) < 0.012;
  }

  private trip(item: PlacedItem, j: Journey, at: Vector3, share = 1): Trip {
    const t = {
      item,
      j,
      share,
      at,
      now: at.clone(),
      grounded: this.onBed(item, at),
      wet: 0,
      dry: 0,
      debt: 0,
      glug: 0,
    };
    this.trips.set(item.id, t);
    this.tank.items.journeys.set(item.id, j);
    return t;
  }

  /** Keeps it off the head of a diver. */
  private avoid(t: Trip) {
    const { eye, dims } = this.tank;
    if (eye && !t.j.detour)
      t.j.detour = detourOf(t.j.body, t.at, eye.at, eye.look, [dims.L / 2, dims.W / 2]);
    this.track(t);
  }

  private track(t: Trip) {
    const [x, z] = besides(t.j);
    t.now.set(t.at.x + x, t.at.y, t.at.z + z);
  }

  private forget(id: string) {
    this.trips.delete(id);
    this.tank.items.journeys.delete(id);
  }

  // ---------------------------------------------------------------- what the design tells

  /** Everything as it stands now, to be compared with the next design. */
  standing(): Standing {
    const { items } = this.tank;
    return items.real.map((item) => ({ item, from: items.matrixOf(item) }));
  }

  /** The design has changed from elsewhere: a ready-made layout, an undo, or a plant from a list. */
  arrange(before: Standing) {
    const { items } = this.tank,
      now = new Set(items.real.map((i) => i.id)),
      was = new Set(before.map((b) => b.item.id)),
      gone = before.filter((b) => !now.has(b.item.id));
    this.lift(gone);
    this.drop(
      items.real.filter((i) => !was.has(i.id)),
      gone.length > 2 ? 0.3 : 0,
    );
  }

  /** Another tank, or the first look at this one: all is in its place already. */
  settled() {
    for (const id of [...this.trips.keys()]) this.forget(id);
    this.tank.items.leaving = [];
    this.hollows = [];
    this.vents = [];
    this.later = [];
    this.held = null;
    this.atOnce = true;
    this.printed = false;
    this.tank.bed?.grit.clear();
    this.tank.silt.clear();
  }

  /** What stands in the bed, or how, has changed. */
  stands() {
    this.printed = false;
  }

  /** Lets go of things that the design has just got, above the places it has for them. */
  drop(list: readonly PlacedItem[], after = 0) {
    const { dims, items } = this.tank,
      all = list.flatMap((item) => {
        const body = this.body(item);
        return body ? [{ item, body, at: this.place(item) }] : [];
      });
    if (!all.length) return;
    if (this.still) {
      for (const { body, at } of all.slice(0, 3))
        this.tank.waves.splat(at.x, at.z, 0.012 + body.radius * 0.4, -0.05);
      this.sound("surface", all[0].body, 0.4, all[0].at);
      this.atOnce = true;
      return;
    }
    const plan = cascade(all.map((a) => a.body));
    all.forEach(({ item, body, at }, n) => {
      const foot = at.y - dims.water,
        { wait, share } = plan[n],
        turn = Math.abs(Math.sin(item.rotY)),
        [a, b] = body.half,
        room = [
          dims.L / 2 - Math.abs(at.x) - (a * (1 - turn) + b * turn) - 0.004,
          dims.W / 2 - Math.abs(at.z) - (b * (1 - turn) + a * turn) - 0.004,
        ] as const,
        old = this.trips.get(item.id),
        j = letGo(body, foot, item.seed, wait + after, room);
      if (old) {
        // Put back before it was gone.
        items.leaving = items.leaving.filter((l) => l.item.id !== item.id);
        j.y = old.j.y;
        j.v = 0;
        j.wait = 0;
        items.layout(false);
      }
      this.avoid(this.trip(item, j, at, share));
    });
    items.pose();
    this.stale = true;
  }

  /** Takes things out that have just left the design. */
  lift(list: Standing) {
    if (!list.length) return;
    const { items, dims } = this.tank,
      out = list.flatMap(({ item, from }) => {
        const body = this.body(item);
        return body ? [{ item, from, body }] : [];
      });
    this.printed = false;
    this.stale = true;
    for (const { item } of list) if (this.held === item.id) this.held = null;
    if (this.still) {
      for (const { item } of list) this.forget(item.id);
      return;
    }
    const plan = cascade(out.map((o) => o.body));
    out.forEach(({ item, from, body }, n) => {
      const at = new Vector3().setFromMatrixPosition(from),
        old = this.trips.get(item.id);
      // It had not even begun to fall.
      if (old?.j.phase === "wait") {
        this.forget(item.id);
        return;
      }
      const t = this.trip(
        item,
        takeOut(body, at.y - dims.water, item.seed, old?.j),
        at,
        plan[n].share,
      );
      t.print = this.prints.get(item.id)?.print;
      this.avoid(t);
      items.leaving.push({ item, from });
    });
    items.layout(false);
  }

  // ---------------------------------------------------------------- the hand

  /** Says which item the hand has hold of. Null lets go of it. */
  hold(id: string | null) {
    if (id === this.held) return;
    const before = this.held && this.trips.get(this.held);
    if (before) release(before.j);
    this.held = null;
    if (id === null || this.still) return;
    const { items, dims } = this.tank,
      item = items.real.find((i) => i.id === id),
      body = item && this.body(item);
    if (!item || !body) return;
    this.held = id;
    const at = this.place(item),
      t = this.trip(item, grasp(body, at.y - dims.water, item.seed, this.trips.get(id)?.j), at, 1);
    this.printed = false;
    this.stale = true;
    if (t.grounded) this.stir(at, this.prints.get(id)?.print, body, 0.4, 1);
  }

  /** What is in the hand, or is moved with the keys and handles, drags the water along. */
  private carry(dt: number) {
    const { items, bed, dims, life } = this.tank,
      h = this.hand,
      id = this.held ?? items.selected,
      item = id ? items.real.find((i) => i.id === id) : undefined;
    if (!item || (isAway(items.journeys.get(item.id)) && item.id !== this.held)) {
      h.id = "";
      return;
    }
    const at = this.place(item, this.v);
    if (h.id !== item.id) {
      Object.assign(h, { id: item.id, x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, debt: 0 });
      return;
    }
    const k = Math.min(1, dt * 18),
      speed = (now: number, was: number) => clamp((now - was) / Math.max(dt, 1 / 240), -0.7, 0.7);
    h.vx += (speed(at.x, h.x) - h.vx) * k;
    h.vy += (speed(at.y, h.y) - h.vy) * k;
    h.vz += (speed(at.z, h.z) - h.vz) * k;
    h.x = at.x;
    h.y = at.y;
    h.z = at.z;
    const v = Math.hypot(h.vx, h.vy, h.vz),
      t = this.trips.get(item.id);
    if (t) {
      t.at.copy(at);
      t.j.foot = at.y - dims.water;
      t.grounded = this.onBed(item, at);
      const lean = (w: number) => clamp(w * 0.32, -0.13, 0.13);
      t.j.leanX += (lean(-h.vz) - t.j.leanX) * Math.min(1, dt * 9);
      t.j.leanZ += (lean(h.vx) - t.j.leanZ) * Math.min(1, dt * 9);
      if (items.entry(item)?.ports?.length) this.tank.sources();
    }
    if (v < 0.015 || this.still) return;
    const body = this.body(item);
    if (!body || at.y > dims.water) return;
    life?.makeWay(at.x, at.y, at.z, body.radius, body.height);
    const high = Math.min(dims.water - 0.01, at.y + body.height * 0.4);
    this.push(at.x, high, at.z, Math.max(0.024, body.radius * 0.85), h.vx, h.vy, h.vz);
    if (at.y + body.height > dims.water - 0.02 && body.stuff !== "float")
      this.tank.waves.splat(
        at.x,
        at.z,
        Math.max(0.01, body.radius * 0.6),
        -v * 0.5 * dt * 60 * 0.3,
      );
    if ((h.fright -= dt) < 0 && v > 0.12) {
      h.fright = 0.3;
      life?.startle(at.x, high, at.z, Math.min(0.8, 0.35 + v));
    }
    // It leaves a trail where it only just clears the bed.
    if (!bed || !t?.grounded) return;
    for (h.debt += dt * v * 200 * this.many; h.debt > 1; h.debt--) {
      const a = Math.random() * 6.28,
        r = body.radius * rnd(0.4, 1),
        x = at.x - h.vx * 0.05 + Math.cos(a) * r,
        z = at.z - h.vz * 0.05 + Math.sin(a) * r;
      bed.grit.spawn(
        x,
        bed.seen(x, z) + 0.003,
        z,
        h.vx * rnd(0.2, 0.8),
        rnd(0.03, 0.12),
        h.vz * rnd(0.2, 0.8),
        rnd(0.7, 1.1),
      );
    }
    for (h.dust += dt * v * 170; h.dust > 1; h.dust--) {
      const a = Math.random() * 6.28,
        r = body.radius * rnd(0.3, 0.95);
      this.cloud(
        at.x - h.vx * 0.05 + Math.cos(a) * r,
        at.z - h.vz * 0.05 + Math.sin(a) * r,
        rnd(0.009, 0.017),
        rnd(0.1, 0.4),
        h.vx * rnd(0.1, 0.5) + Math.cos(a) * 0.03,
        h.vz * rnd(0.1, 0.5) + Math.sin(a) * 0.03,
      );
    }
  }

  /** Grains that run down while somebody shapes the bed, and the light cloud after the brush. */
  brush(x: number, z: number, mode: "raise" | "lower" | "smooth", radius: number, dt: number) {
    const { bed, dims } = this.tank;
    if (!bed || this.still) return;
    for (let n = some(dt * 150 * this.many); n > 0; n--) {
      const a = Math.random() * 6.28,
        r = radius * Math.sqrt(Math.random()) * (mode === "raise" ? 0.55 : 0.9),
        px = clamp(x + Math.cos(a) * r, 0.004 - dims.L / 2, dims.L / 2 - 0.004),
        pz = clamp(z + Math.sin(a) * r, 0.004 - dims.W / 2, dims.W / 2 - 0.004),
        out = mode === "raise" ? 0.015 : mode === "lower" ? 0.08 : 0.04;
      bed.grit.spawn(
        px,
        bed.seen(px, pz) + (mode === "raise" ? rnd(0.012, 0.035) : 0.002),
        pz,
        Math.cos(a) * out * rnd(0.4, 1.3),
        mode === "raise" ? -0.05 : rnd(0.03, 0.12),
        Math.sin(a) * out * rnd(0.4, 1.3),
        rnd(0.7, 1.15),
      );
    }
    for (let n = some(dt * 30); n > 0; n--) {
      const a = Math.random() * 6.28,
        r = radius * Math.random();
      this.cloud(
        x + Math.cos(a) * r,
        z + Math.sin(a) * r,
        rnd(0.008, 0.016),
        rnd(0.04, 0.16),
        Math.cos(a) * 0.04,
        Math.sin(a) * 0.04,
      );
    }
  }

  // ---------------------------------------------------------------- what follows

  /** 0..1: how many small things this machine can show. */
  private get many(): number {
    return clamp(this.tank.drops.limit / 240, 0.25, 1);
  }

  private sound(where: Impact["where"], body: Body, strength: number, at: Vector3) {
    if (this.quiet[where] > 0) return;
    this.quiet[where] = APART;
    const size = clamp((body.radius / 0.1) ** 0.8 * strength, 0, 1);
    if (size > 0.03) this.tank.hear({ where, size, hard: body.hard, air: body.air }, at);
  }

  private push(
    x: number,
    y: number,
    z: number,
    radius: number,
    vx: number,
    vy: number,
    vz: number,
  ) {
    if (this.pushes >= PUSHERS) return;
    this.pushes++;
    this.tank.flow.stir();
    this.tank.flow.push({ x, y, z, radius, vx, vy, vz, grip: 0.55 });
  }

  /** Points spread along the outline of a thing as seen from above, for what rises or falls around it. */
  private around(
    t: { item: PlacedItem; now: Vector3 },
    b: Body,
    a: number,
  ): [number, number, number, number] {
    const c = Math.cos(a),
      s = Math.sin(a),
      x = b.half[0] * 0.8 * c,
      z = b.half[1] * 0.8 * s,
      cos = Math.cos(t.item.rotY),
      sin = Math.sin(t.item.rotY);
    return [
      t.now.x + x * cos + z * sin,
      t.now.z + z * cos - x * sin,
      c * cos + s * sin,
      s * cos - c * sin,
    ];
  }

  /** The surface gives way, throws up a crown and closes again. */
  private splash(t: Trip, speed: number) {
    const { waves, drops, dims, bubbles, life } = this.tank,
      { body: b } = t.j,
      { x: x0, z: z0 } = t.now,
      long = Math.max(...b.half),
      short = Math.max(0.006, Math.min(...b.half)),
      parts = clamp(Math.round(long / short), 1, 4),
      floats = b.stuff === "float",
      // What floats lies down on the water. A steep ring under leaves would only look like a fault.
      wide = floats ? clamp(long * 0.6, 0.02, 0.05) : clamp(short * 0.8, 0.009, 0.05),
      // A slim or slow thing slips in.
      force =
        Math.min(1.25, speed) * t.share ** 0.5 * (floats ? 0.3 : b.stuff === "plant" ? 0.5 : 1),
      along = b.half[0] >= b.half[1],
      line = t.item.rotY + (along ? 0 : Math.PI / 2),
      ring = (strength: number, size: number) => {
        for (let n = 0; n < parts; n++) {
          const s = parts > 1 ? ((n / (parts - 1)) * 2 - 1) * (long - short) * 0.7 : 0;
          waves.splat(
            x0 + Math.cos(line) * s,
            z0 - Math.sin(line) * s,
            wide * size,
            strength / Math.sqrt(parts),
          );
        }
      },
      hit = -0.5 * force * Math.sqrt(clamp(wide / 0.035, 0.25, 1.2));
    ring(hit, 1);
    if (force > 0.12) {
      // The hole closes and the water in the middle shoots up.
      this.later.push({ in: 0.07 + wide * 1.6, run: () => ring(-hit * 0.75, 0.75) });
      this.later.push({ in: 0.17 + wide * 2.6, run: () => ring(hit * 0.35, 0.6) });
    }
    const size = clamp(b.radius / 0.075, 0.12, 1.3),
      wet = b.stuff === "plant" ? 0.25 : b.stuff === "leaf" ? 0.12 : b.stuff === "float" ? 0.1 : 1,
      n = some(drops.limit * 0.5 * size * Math.min(1.1, force) * wet * t.share ** 0.5),
      high = (0.55 + 0.75 * size) * Math.min(1.1, 0.45 + force * 0.6),
      // The rim of the crown tears into fingers. Each of them breaks up into drops that fly the same way.
      fingers = Array.from({ length: Math.round(7 + 7 * size) }, () => ({
        turn: rnd(-0.22, 0.22),
        up: rnd(0.6, 1),
        out: rnd(0.12, 0.3),
      }));
    for (let k = 0; k < n; k++) {
      const f = fingers[k % fingers.length],
        a = ((k % fingers.length) / fingers.length) * 6.2832 + f.turn + rnd(-0.09, 0.09),
        [x, z, nx, nz] = this.around(t, b, a),
        // Nearly all of it is fine spray. The tip of a finger is a large drop and goes furthest.
        tip = k < fingers.length,
        fast = tip ? 1 : rnd(0.3, 0.98) * (Math.random() < 0.07 * size ? 1.3 : 1),
        out = f.out * fast * (0.5 + 0.5 * size);
      drops.spawn(
        x,
        dims.water + 0.002,
        z,
        nx * out + rnd(-0.03, 0.03),
        f.up * fast * high,
        nz * out + rnd(-0.03, 0.03),
        tip
          ? rnd(0.0014, 0.0016 + 0.0016 * size)
          : 0.0005 + (0.0007 + 0.0011 * size) * Math.random() ** 2.2,
      );
    }
    // Where the hole closes, a heavy thing leaves a thin jet that breaks into a few drops.
    if (size > 0.7 && force > 0.6 && wet === 1)
      this.later.push({
        in: 0.09 + wide * 2,
        run: () => {
          for (let i = some(5 * size * t.share * this.many); i > 0; i--)
            drops.spawn(
              x0 + rnd(-0.006, 0.006),
              dims.water + 0.003,
              z0 + rnd(-0.006, 0.006),
              rnd(-0.04, 0.04),
              high * rnd(0.55, 1.12),
              rnd(-0.04, 0.04),
              rnd(0.0009, 0.0027),
            );
        },
      });
    for (
      let k = some(90 * b.air * size * t.share * this.many * Math.min(1, force + 0.2));
      k > 0;
      k--
    ) {
      const [x, z] = this.around(t, b, Math.random() * 6.28);
      bubbles.spawn(x, dims.water - rnd(0.01, 0.09), z, 0.0005 + 0.0023 * Math.random() ** 1.6);
    }
    if (force > 0.1) {
      life?.startle(x0, dims.water - 0.05, z0, clamp(0.25 + size * force * 0.8, 0, 1));
      this.sound("surface", b, Math.min(1.15, 0.3 + force * 0.8) * t.share ** 0.35, t.now);
    }
  }

  /** Fine stuff that leaves the bed at one spot and runs out over it. */
  private cloud(
    x: number,
    z: number,
    radius: number,
    mass: number,
    vx: number,
    vz: number,
    high = 0.009,
    after = 0,
  ) {
    const { bed, silt } = this.tank;
    if (!bed || bed.height(x, z) < 0.005) return;
    silt.puff({ x, z, radius, mass: mass * bed.stirred.amount, vx, vz, high, after });
  }

  /** Grains hop away and dust rises around a foot. */
  private stir(at: Vector3, print: Print | undefined, b: Body, strength: number, share: number) {
    const { bed } = this.tank;
    if (!bed || bed.height(at.x, at.z) < 0.005) return;
    const reach = print?.reach ?? b.radius,
      size = clamp(reach / 0.08, 0.2, 1.3),
      edge = (a: number) => {
        if (!print) return reach;
        const { outline: o } = print;
        return o[Math.floor(((a / 6.2832 + 1) % 1) * o.length) % o.length];
      },
      force = Math.min(1.2, strength) * share ** 0.6;
    for (let n = some(170 * this.many * size * force); n > 0; n--) {
      const a = Math.random() * 6.2832,
        r = edge(a) * rnd(0.85, 1.06) + 0.002,
        x = at.x + Math.cos(a) * r,
        z = at.z + Math.sin(a) * r,
        out = rnd(0.05, 0.24) * (0.5 + strength * 0.6);
      bed.grit.spawn(
        x,
        bed.seen(x, z) + 0.002,
        z,
        Math.cos(a) * out,
        rnd(0.08, 0.44) * (0.4 + strength * 0.6),
        Math.sin(a) * out,
        rnd(0.65, 1.15),
      );
    }
    // Water is squeezed out from under the foot and takes the fine stuff with it, in tongues rather than evenly.
    const n = Math.round(clamp(20 + 34 * size, 14, 56)),
      [p1, p2, p3] = [rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)],
      gap = (reach * 6.28) / n;
    for (let k = 0; k < n; k++) {
      const a = ((k + rnd(-0.4, 0.4)) / n) * 6.2832,
        tongue = clamp(
          0.55 +
            0.28 * Math.sin(3 * a + p1) +
            0.25 * Math.sin(5 * a + p2) +
            0.22 * Math.sin(11 * a + p3) +
            rnd(-0.2, 0.2),
          0.08,
          1.25,
        ),
        r = edge(a) * rnd(0.9, 1.02),
        out = (0.045 + 0.165 * tongue) * (0.35 + 0.75 * force) * (0.6 + 0.4 * size);
      this.cloud(
        at.x + Math.cos(a) * r,
        at.z + Math.sin(a) * r,
        clamp(gap * 0.8, 0.006, 0.016),
        (0.3 + 0.7 * tongue) * force * 1.7,
        Math.cos(a) * out,
        Math.sin(a) * out,
        0.007 + 0.009 * size,
        rnd(0, 0.09),
      );
      // What rises after it hangs about near the foot.
      if (k % 2) continue;
      const near = edge(a) * rnd(0.92, 1.12);
      this.cloud(
        at.x + Math.cos(a) * near,
        at.z + Math.sin(a) * near,
        clamp(gap * 1.5, 0.009, 0.024),
        (0.2 + 0.5 * tongue) * force,
        Math.cos(a) * out * 0.22,
        Math.sin(a) * out * 0.22,
        0.01 + 0.012 * size,
        rnd(0.08, 0.4),
      );
    }
  }

  private land(t: Trip, speed: number) {
    const { body: b } = t.j,
      strength = clamp((speed / 0.55) ** 0.65, 0.15, 1.15) * (b.stuff === "leaf" ? 0.25 : 1);
    this.stale = true;
    if (b.stuff === "float") return;
    if (t.grounded) {
      this.printed = false;
      this.print();
      const print = this.prints.get(t.item.id)?.print;
      this.stir(t.at, print, b, strength * (b.stuff === "plant" ? 0.75 : 1), t.share);
      this.tank.life?.startle(t.at.x, t.at.y + 0.03, t.at.z, 0.35 + strength * 0.4);
    }
    if (b.stuff !== "plant" && b.stuff !== "leaf")
      this.sound("bed", b, (0.25 + 0.75 * strength) * t.share ** 0.35, t.at);
    // Hollow things and wood go on giving up air for a while.
    if (b.air > 0.5 && t.wet > 0.1)
      this.vents.push({
        x: t.at.x,
        y: t.at.y + b.height * 0.6,
        z: t.at.z,
        r: b.radius * 0.5,
        left: 1.2 + 2 * b.air,
        debt: 0,
      });
  }

  /** The bed lets go of it, and grains fall back into the hole. */
  private free(t: Trip) {
    if (!t.grounded) return;
    const { body: b } = t.j;
    this.stir(t.at, t.print, b, 0.55, t.share);
    this.sound("bed", b, 0.3 * t.share ** 0.35, t.at);
  }

  /** It has come out of the water, streaming. */
  private surface(t: Trip) {
    const { waves } = this.tank,
      { body: b } = t.j,
      wide = clamp(b.radius * 0.7, 0.008, 0.045),
      force = clamp(b.radius / 0.06, 0.25, 1.1) * t.share ** 0.5;
    const { x, z } = t.now;
    waves.splat(x, z, wide, 0.3 * force);
    this.later.push({
      in: 0.08 + wide * 1.5,
      run: () => waves.splat(x, z, wide * 0.8, -0.26 * force),
    });
    this.sound("surface", b, 0.35 * t.share ** 0.35, t.now);
  }

  /** A wet finger leaves the water and drips. */
  drip(x: number, z: number) {
    if (this.still) return;
    const { drops, dims } = this.tank;
    for (const [when, r] of [
      [0.12, 0.0024],
      [0.4, 0.002],
      [0.95, 0.0016],
    ])
      this.later.push({
        in: when,
        run: () =>
          drops.spawn(
            x + rnd(-0.004, 0.004),
            dims.water + 0.05,
            z + rnd(-0.004, 0.004),
            0,
            0,
            0,
            r,
          ),
      });
  }

  /** An animal of this length goes through the surface. */
  pass(x: number, z: number, size: number, comesIn: boolean) {
    const { waves, drops, bubbles, dims } = this.tank;
    waves.splat(
      x,
      z,
      clamp(size * 0.25, 0.005, 0.03),
      (comesIn ? -1 : 0.7) * clamp(0.08 + size * 1.6, 0.08, 0.32),
    );
    if (this.still) return;
    for (let n = some(clamp(2 + size * 60, 2, 9) * this.many); n > 0; n--) {
      const a = Math.random() * 6.28;
      drops.spawn(
        x,
        dims.water + 0.002,
        z,
        Math.cos(a) * rnd(0.04, 0.16),
        rnd(0.25, 0.55 + size),
        Math.sin(a) * rnd(0.04, 0.16),
        rnd(0.0006, 0.0011 + size * 0.006),
      );
    }
    if (comesIn)
      for (let n = some(2 + size * 40); n > 0; n--)
        bubbles.spawn(
          x + rnd(-1, 1) * size * 0.3,
          dims.water - rnd(0.01, 0.03),
          z + rnd(-1, 1) * size * 0.2,
          rnd(0.0004, 0.0011),
        );
    if (this.quiet.surface > 0) return;
    this.quiet.surface = APART;
    this.tank.hear(
      { where: "surface", size: clamp(size * 1.6, 0.06, 0.4), hard: 0, air: 0.4 },
      this.v.set(x, dims.water, z),
    );
  }

  /** A newcomer that lives on the bottom has got there. */
  settle(x: number, z: number, size: number) {
    if (this.still) return;
    for (let n = some(clamp(size * 60, 1, 5)); n > 0; n--) {
      const a = Math.random() * 6.28;
      this.cloud(
        x + Math.cos(a) * size * 0.3,
        z + Math.sin(a) * size * 0.3,
        rnd(0.006, 0.011),
        rnd(0.06, 0.16),
        Math.cos(a) * 0.05,
        Math.sin(a) * 0.05,
      );
    }
  }

  // ---------------------------------------------------------------- frame

  /** Works out what presses on the bed. */
  private print() {
    const { bed, items } = this.tank;
    if (!bed || (this.printed && this.bed === bed)) return;
    if (this.bed !== bed) {
      this.bed = bed;
      this.prints.clear();
      this.atOnce = true;
    }
    this.printed = true;
    const now = new Set<string>();
    for (const i of items.real) {
      const body = this.body(i),
        j = items.journeys.get(i.id);
      if (!body || body.stuff === "float" || body.stuff === "leaf") continue;
      if (isAway(j) && !j?.touched) continue;
      const at = this.place(i, this.v);
      if (!this.onBed(i, at)) continue;
      now.add(i.id);
      const key = [at.x, at.z, i.rotY, i.scale].map((n) => n.toFixed(4)).join();
      if (this.prints.get(i.id)?.key === key) continue;
      const print = printOf(
        body,
        { x: at.x, z: at.z, rotY: i.rotY, scale: i.scale },
        items.footOf(i),
        bed.ground,
        bed.cell,
      );
      this.prints.set(i.id, { key, print });
    }
    for (const [id, { print }] of this.prints)
      if (!now.has(id)) {
        this.prints.delete(id);
        if (!this.atOnce && !this.still && print.depth > 0 && this.hollows.length < 12)
          this.hollows.push({ print, left: 2.2, debt: 0 });
      }
    bed.press(new Set([...this.prints.values()].map((p) => p.print)), this.atOnce || this.still);
    this.atOnce = false;
  }

  /** Grains roll over the edge into what somebody has left behind. */
  private refill(dt: number) {
    const { bed } = this.tank;
    if (!bed) return;
    for (const h of this.hollows) {
      h.left -= dt;
      const { outline: o, x, z, wide, depth } = h.print;
      for (
        h.debt += dt * 34 * this.many * Math.min(1, depth / 0.004) * (h.left / 2.2);
        h.debt > 1;
        h.debt--
      ) {
        const k = Math.floor(Math.random() * o.length),
          a = (k / o.length) * 6.2832 + rnd(-0.1, 0.1),
          r = o[k] + wide * rnd(0.2, 1),
          px = x + Math.cos(a) * r,
          pz = z + Math.sin(a) * r,
          v = rnd(0.05, 0.13);
        bed.grit.spawn(
          px,
          bed.seen(px, pz) + 0.001,
          pz,
          -Math.cos(a) * v,
          0.02,
          -Math.sin(a) * v,
          rnd(0.7, 1.1),
        );
      }
    }
    this.hollows = this.hollows.filter((h) => h.left > 0);
  }

  private travel(t: Trip, dt: number) {
    const { dims, bubbles, drops, items } = this.tank,
      { j } = t,
      b = j.body;
    this.track(t);
    advance(j, dt, {
      enter: (speed) => this.splash(t, speed),
      touch: (speed) => this.land(t, speed),
      free: () => this.free(t),
      leave: () => this.surface(t),
    });
    const y = t.at.y + j.y,
      under = y < dims.water;
    if (j.phase === "water" || (j.phase === "leaving" && under)) {
      t.wet += dt;
      // However used to people a fish is, it does not wait for something that is about to touch it.
      if (b.stuff !== "float" && b.stuff !== "leaf")
        this.tank.life?.makeWay(t.now.x, y, t.now.z, b.radius, b.height);
      // Soil that hung on to the roots trickles back, most of it just above the hole.
      if (b.stuff === "plant" && t.grounded && j.phase === "leaving" && j.v > 0.02)
        for (let n = some(dt * 260 * this.many * t.share * (1 - j.y / 0.15)); n > 0; n--) {
          const a = Math.random() * 6.28,
            r = 0.016 * Math.sqrt(Math.random());
          this.tank.bed?.grit.spawn(
            t.now.x + Math.cos(a) * r,
            y + rnd(0, 0.012),
            t.now.z + Math.sin(a) * r,
            Math.cos(a) * rnd(0, 0.07),
            j.v * rnd(0, 0.35),
            Math.sin(a) * rnd(0, 0.07),
            rnd(0.6, 1.1),
          );
        }
      if (b.stuff !== "gear" || Math.abs(j.v) > 0.05)
        this.push(
          t.now.x,
          Math.min(dims.water - 0.012, y + b.height * 0.35),
          t.now.z,
          Math.max(0.02, b.radius * 0.85),
          0,
          clamp(j.v * 0.9, -0.55, 0.55),
          0,
        );
      // Air that was caught in pores and hollows tears off on the way.
      t.debt +=
        dt *
        260 *
        b.air *
        clamp(b.radius / 0.06, 0.2, 1.4) *
        Math.exp(-t.wet * (1.7 - b.air)) *
        t.share *
        this.many;
      for (; t.debt > 1; t.debt--) {
        const [x, z] = this.around(t, b, Math.random() * 6.28);
        bubbles.spawn(
          t.now.x + (x - t.now.x) * Math.random(),
          Math.min(dims.water - 0.005, y + b.height * rnd(0.5, 1.05)),
          t.now.z + (z - t.now.z) * Math.random(),
          0.0005 + 0.002 * Math.random() ** 1.5,
        );
      }
      // Hollow things take water in gulps.
      if (b.stuff === "hollow" && j.phase === "water" && (t.glug -= dt) < 0) {
        t.glug = rnd(0.09, 0.26);
        for (let n = some(5 * t.share + 1); n > 0; n--)
          bubbles.spawn(
            t.now.x + rnd(-0.013, 0.013),
            Math.min(dims.water - 0.006, y + b.height * 0.8 + rnd(0, 0.022)),
            t.now.z + rnd(-0.013, 0.013),
            rnd(0.0016, 0.0042),
          );
      }
    } else if (j.phase === "leaving") {
      t.dry += dt;
      for (
        t.debt += dt * 150 * clamp(b.radius / 0.06, 0.2, 1.2) * t.share * this.many;
        t.debt > 1;
        t.debt--
      ) {
        const [x, z] = this.around(t, b, Math.random() * 6.28);
        drops.spawn(
          x,
          y + 0.004,
          z,
          rnd(-0.04, 0.04),
          j.v * rnd(0.05, 0.45),
          rnd(-0.04, 0.04),
          rnd(0.0008, 0.0019),
        );
      }
    }
    if (j.phase !== "done") return;
    // The last picture of it is its place in the design, to the last digit.
    items.pose();
    this.forget(t.item.id);
    if (items.leaving.some((l) => l.item === t.item)) {
      items.leaving = items.leaving.filter((l) => l.item !== t.item);
      items.layout(false);
    }
  }

  /** Things may be moved, turned or resized in the design while they are still on their way. */
  private follow() {
    const { items, dims } = this.tank,
      now = new Map(items.real.map((i) => [i.id, i]));
    for (const [id, t] of this.trips) {
      if (t.j.phase === "leaving") continue;
      const item = now.get(id),
        body = item && this.body(item);
      if (item === t.item) continue;
      if (!item || !body) {
        this.forget(id);
        continue;
      }
      const was = t.at.y;
      t.item = item;
      this.place(item, t.at);
      t.grounded = this.onBed(item, t.at);
      t.j.body = body;
      t.j.foot = t.at.y - dims.water;
      // It stays where the eye has it now, and only its goal is new.
      t.j.y = Math.max(0, t.j.y + was - t.at.y);
    }
  }

  step(dt: number) {
    const { bed, dims, drops, waves, bubbles, items } = this.tank;
    this.pushes = 0;
    this.quiet.surface -= dt;
    this.quiet.bed -= dt;
    this.since += dt;
    const due = this.later.filter((l) => (l.in -= dt) <= 0);
    if (due.length) {
      this.later = this.later.filter((l) => l.in > 0);
      for (const l of due) l.run();
    }
    if (this.trips.size) this.follow();
    this.carry(dt);
    if (this.trips.size) {
      // The largest and fastest push the water, if there are too many for all of them.
      for (const t of [...this.trips.values()].sort(
        (a, b) => b.j.body.radius * Math.abs(b.j.v) - a.j.body.radius * Math.abs(a.j.v),
      ))
        this.travel(t, dt);
      items.pose();
    }
    this.print();
    if (this.hollows.length) this.refill(dt);
    for (const v of this.vents) {
      v.left -= dt;
      for (v.debt += dt * 9 * Math.min(1, v.left); v.debt > 1; v.debt--)
        bubbles.spawn(v.x + rnd(-v.r, v.r), v.y, v.z + rnd(-v.r, v.r), rnd(0.0005, 0.0017));
    }
    if (this.vents.length) this.vents = this.vents.filter((v) => v.left > 0);
    if (this.stale) {
      const busy = [...items.journeys.values()].some(
        (j) => isAway(j) && j.phase !== "leaving" && j.phase !== "held",
      );
      if (!busy || this.since > REFRESH) {
        this.stale = false;
        this.since = 0;
        this.tank.refresh();
      }
    }
    bed?.settle(dt);
    bed?.grit.update(dt, bed.seen, dims.L / 2, dims.W / 2);
    drops.update(dt, dims.water, dims.H, dims.L / 2, dims.W / 2, waves);
  }
}
