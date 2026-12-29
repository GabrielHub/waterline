import { Mode } from "./herd.ts";
import { Mood } from "./moods.ts";
import { release } from "./motion.ts";
import type { Scene } from "./scene.ts";
import { LAZY, lazyTurn } from "./scene.ts";
import type { Percept } from "./senses.ts";
import { senseFood, underBelly } from "./senses.ts";
import type { Traits } from "./traits.ts";
import { clamp, length2, length3 } from "./maths.ts";

/**
 * Minds. think() decides what an animal is doing and for how long; intend() turns that into a heading
 * and a speed every step. Interruptions rank: fright, flight from a rival, food, air, sleep, rivals and
 * play, then the routine of its style.
 */

function setMode(sc: Scene, i: number, mode: number): void {
  const h = sc.herd;
  if (h.mode[i] === mode) return;
  if (h.mode[i] === Mode.cling) release(h, i);
  h.mode[i] = mode;
  h.kick[i] = 0;
}

/** Head for `goal` (set by the caller) for at most `seconds`. */
function travel(sc: Scene, i: number, mood: number, seconds: number, pace: number): void {
  const h = sc.herd;
  h.mood[i] = mood;
  h.timer[i] = seconds;
  h.pace[i] = pace;
  h.hold[i] = 0;
  h.landing[i] = 0;
  h.abed[i] = 0;
}

/** Stop here. */
function stay(sc: Scene, i: number, mood: number, seconds: number): void {
  const h = sc.herd;
  const k = i * 3;
  if (h.hold[i] === 0) {
    // Let the glide run out instead of braking to a point.
    const glide = Math.min(h.size[i], h.speed[i] * 0.35);
    h.goal[k] = h.position[k] + h.forward[k] * glide;
    h.goal[k + 1] = h.position[k + 1] + h.forward[k + 1] * glide;
    h.goal[k + 2] = h.position[k + 2] + h.forward[k + 2] * glide;
  }
  h.mood[i] = mood;
  h.timer[i] = seconds;
  h.pace[i] = 0;
  h.hold[i] = 1;
  h.landing[i] = 0;
  h.abed[i] = 0;
}

function distanceToGoal(sc: Scene, i: number, flat: boolean): number {
  const h = sc.herd;
  const k = i * 3;
  return length3(
    h.goal[k] - h.position[k],
    flat ? 0 : h.goal[k + 1] - h.position[k + 1],
    h.goal[k + 2] - h.position[k + 2],
  );
}

/** A goal on the substrate within a distance band of the animal, or of (x, z) when given. */
function floorGoal(sc: Scene, i: number, near: number, far: number, x?: number, z?: number): void {
  const { herd: h, field: f, rng } = sc;
  const k = i * 3;
  const L = h.size[i];
  const maxX = Math.max(0, f.halfLength - 0.6 * L - 0.01);
  const maxZ = Math.max(0, f.halfWidth - 0.6 * L - 0.01);
  const ox = x ?? h.position[k];
  const oz = z ?? h.position[k + 2];
  // Mostly onward, seldom straight back.
  const course = x === undefined ? h.yaw[i] + 1.1 * rng.bell() : rng.range(0, Math.PI * 2);
  for (let tries = 0; tries < 5; tries++) {
    const a = course + tries * 1.3;
    const r = rng.range(near, far);
    const gx = clamp(ox + Math.cos(a) * r, -maxX, maxX);
    const gz = clamp(oz + Math.sin(a) * r, -maxZ, maxZ);
    const gy = f.floor(gx, gz) + 0.6 * L;
    h.goal[k] = gx;
    h.goal[k + 1] = gy;
    h.goal[k + 2] = gz;
    if (f.clearance(gx, gy, gz, 0.06) > 0.3 * L && length2(gx - ox, gz - oz) > near * 0.6) return;
  }
}

/** Choose where to land next and start flying there. */
function flyToSurface(sc: Scene, i: number, t: Traits, dark: boolean): void {
  const { herd: h, field: f, rng } = sc;
  const k = i * 3;
  const L = h.size[i];
  const off = (t.footed ? 0 : t.belly * L) + 0.15 * L;
  const x = h.position[k];
  const z = h.position[k + 2];
  const spanX = Math.max(0, f.halfLength - 0.7 * L);
  const spanZ = Math.max(0, f.halfWidth - 0.7 * L);
  const small = L < 0.06;
  let pick = rng.next();
  if (dark) pick = 0.5 + 0.5 * pick;
  let landing = 1;
  let done = false;
  if (pick > 0.45 && f.rockCount) {
    for (let tries = 0; tries < 8 && !done; tries++) {
      const o = Math.floor(rng.next() * f.rockCount) * 4;
      const r = f.rocks[o + 3];
      if (r < 0.35 * L) continue;
      const a = rng.range(0, Math.PI * 2);
      const e = rng.range(-0.1, 1.2);
      const nx = Math.cos(a) * Math.cos(e);
      const ny = Math.sin(e);
      const nz = Math.sin(a) * Math.cos(e);
      h.goal[k] = f.rocks[o] + nx * (r + off);
      h.goal[k + 1] = f.rocks[o + 1] + ny * (r + off);
      h.goal[k + 2] = f.rocks[o + 2] + nz * (r + off);
      const inside =
        Math.abs(h.goal[k]) < spanX &&
        Math.abs(h.goal[k + 2]) < spanZ &&
        h.goal[k + 1] < f.waterY - 0.6 * L;
      done =
        inside &&
        h.goal[k + 1] > f.floor(h.goal[k], h.goal[k + 2]) + 0.2 * L &&
        f.clearance(h.goal[k], h.goal[k + 1], h.goal[k + 2], 0.06) > off * 0.7;
    }
  }
  if (!done && pick > 0.33 && small && f.coverCount && !dark) {
    // Settle on a leaf: low and well inside a plant, where there is one to sit on.
    const o = Math.floor(rng.next() * f.coverCount) * 4;
    const r = f.cover[o + 3] * 0.5;
    h.goal[k] = clamp(f.cover[o] + rng.range(-r, r), -spanX, spanX);
    h.goal[k + 2] = clamp(f.cover[o + 2] + rng.range(-r, r), -spanZ, spanZ);
    h.goal[k + 1] = Math.max(
      f.cover[o + 1] + rng.range(-r, r),
      f.floor(h.goal[k], h.goal[k + 2]) + 0.5 * L,
    );
    done = h.goal[k + 1] < f.waterY - L;
    if (done) landing = 0;
  }
  if (!done && pick < 0.8) {
    // A pane, preferring the nearer ones and the back.
    const side = rng.next();
    const gy = (gx: number, gz: number) => f.level(gx, gz, rng.range(0.15, 0.85));
    if (side < 0.4) {
      h.goal[k] = clamp(x + rng.range(-0.3, 0.3), -spanX, spanX);
      h.goal[k + 2] = (z > 0 && side > 0.15 ? 1 : -1) * (f.halfWidth - off);
    } else {
      h.goal[k] = (x > 0 ? 1 : -1) * (f.halfLength - off);
      h.goal[k + 2] = clamp(z + rng.range(-0.2, 0.2), -spanZ, spanZ);
    }
    h.goal[k + 1] = Math.min(gy(h.goal[k], h.goal[k + 2]), f.waterY - L);
    done = true;
  }
  if (!done) floorGoal(sc, i, 2 * L, 0.3);
  const distance = distanceToGoal(sc, i, false);
  setMode(sc, i, Mode.swim);
  const pace = t.style === "shrimp" ? 4 : 1.6;
  travel(sc, i, Mood.swimming, 3 + (2.5 * distance) / (t.cruise * pace), pace);
  h.landing[i] = landing;
}

/** What an undisturbed, awake animal does next. */
function routine(sc: Scene, i: number, t: Traits): void {
  const { herd: h, field: f, rng } = sc;
  const k = i * 3;
  const L = h.size[i];
  const mood = h.mood[i];
  const slow = 1 + sc.calm;
  const high = h.position[k + 1] - f.floor(h.position[k], h.position[k + 2]) > 1.1 * L;
  if (t.grounded && !t.footed && h.mode[i] === Mode.swim && high) {
    // Back to the substrate before anything else; these fish do not hang in open water.
    floorGoal(sc, i, L, 0.12 + L);
    travel(sc, i, Mood.foraging, 10, 2);
    return;
  }
  switch (t.style) {
    case "shoaler": {
      const shoal = sc.shoals[h.stockIndex[i]];
      if (shoal.count > 1 && (mood !== Mood.schooling || !rng.chance(0.25 * t.independence))) {
        if (shoal.travelling) travel(sc, i, Mood.schooling, rng.range(3, 8), 1);
        else if (mood === Mood.schooling && h.hold[i] === 0)
          stay(sc, i, Mood.schooling, rng.range(1.2, 6) * slow);
        else {
          // Hanging about: a short dart to another place in the cloud.
          h.goal[k] = shoal.x + shoal.spread * 0.8 * rng.bell();
          h.goal[k + 1] = shoal.y + shoal.spread * 0.4 * rng.bell();
          h.goal[k + 2] = shoal.z + shoal.spread * 0.8 * rng.bell();
          travel(sc, i, Mood.schooling, rng.range(0.5, 1.8), 0.7);
        }
        return;
      }
      f.freeSpot(rng, L * 0.5, t.low, t.high, h.goal, k);
      travel(sc, i, Mood.exploring, rng.range(3, 9), rng.range(0.7, 1.2));
      return;
    }
    case "hoverer": {
      if (mood !== Mood.hovering && rng.chance(0.35 + 0.6 * t.idle)) {
        stay(sc, i, Mood.hovering, rng.range(2, 7.5) * slow);
        return;
      }
      f.freeSpot(rng, L * 0.5, t.low, t.high, h.goal, k);
      // Usually only a few body lengths; now and then right across the tank.
      const share = rng.chance(0.3) ? 1 : rng.range(0.15, 0.5);
      for (let a = 0; a < 3; a++)
        h.goal[k + a] = h.position[k + a] + (h.goal[k + a] - h.position[k + a]) * share;
      if (t.territory && rng.chance(0.4))
        for (let a = 0; a < 3; a++) h.goal[k + a] = 0.5 * (h.goal[k + a] + h.home[k + a]);
      travel(sc, i, t.territory ? Mood.patrolling : Mood.exploring, 14, rng.range(0.7, 1.3));
      return;
    }
    case "patroller": {
      if (mood !== Mood.hovering && rng.chance(0.25 + 0.5 * t.idle)) {
        stay(sc, i, Mood.hovering, rng.range(2, 9) * slow);
        return;
      }
      if (t.territory && rng.chance(0.75)) {
        // Along the edge of its patch, at a point further round.
        const a =
          Math.atan2(h.position[k + 2] - h.home[k + 2], h.position[k] - h.home[k]) +
          rng.sign() * rng.range(0.6, 2);
        const r = t.territory * rng.range(0.5, 1);
        h.goal[k] = clamp(
          h.home[k] + Math.cos(a) * r,
          -f.halfLength + 0.55 * L,
          f.halfLength - 0.55 * L,
        );
        h.goal[k + 2] = clamp(
          h.home[k + 2] + Math.sin(a) * r,
          -f.halfWidth + 0.35 * L,
          f.halfWidth - 0.35 * L,
        );
        h.goal[k + 1] = f.level(h.goal[k], h.goal[k + 2], rng.range(t.low, 0.5 * (t.low + t.high)));
      } else f.freeSpot(rng, L * 0.5, t.low, t.high, h.goal, k);
      travel(sc, i, Mood.patrolling, 14, rng.range(0.7, 1.15));
      return;
    }
    case "cruiser":
    case "turtle": {
      if (mood !== Mood.hovering && rng.chance(0.1 + 0.6 * t.idle)) {
        stay(sc, i, Mood.hovering, rng.range(1.5, 7) * slow);
        return;
      }
      if (t.grazer && f.rockCount && rng.chance(0.3)) {
        // Pick at the film on a rock.
        const o = Math.floor(rng.next() * f.rockCount) * 4;
        const a = rng.range(0, Math.PI * 2);
        const r = f.rocks[o + 3] + 0.5 * L;
        h.goal[k] = clamp(
          f.rocks[o] + Math.cos(a) * r,
          -f.halfLength + 0.6 * L,
          f.halfLength - 0.6 * L,
        );
        h.goal[k + 1] = f.rocks[o + 1] + 0.4 * f.rocks[o + 3];
        h.goal[k + 2] = clamp(
          f.rocks[o + 2] + Math.sin(a) * r,
          -f.halfWidth + 0.6 * L,
          f.halfWidth - 0.6 * L,
        );
        travel(sc, i, Mood.grazing, 12, 0.9);
        return;
      }
      f.freeSpot(rng, L * 0.5, t.low, t.high, h.goal, k);
      const shoal = sc.shoals[h.stockIndex[i]];
      if (shoal.count > 2 && rng.chance(0.4)) {
        h.goal[k] = 0.5 * (h.goal[k] + shoal.x);
        h.goal[k + 2] = 0.5 * (h.goal[k + 2] + shoal.z);
      }
      travel(sc, i, Mood.exploring, 16, rng.range(0.75, 1.35));
      return;
    }
    case "forager": {
      const shoal = sc.shoals[h.stockIndex[i]];
      if (mood === Mood.foraging && h.pace[i] > 0) {
        if (rng.chance(0.18 * t.idle + 0.06)) stay(sc, i, Mood.resting, rng.range(4, 16) * slow);
        else stay(sc, i, Mood.foraging, rng.range(0.8, 4.5) * slow);
        return;
      }
      if (rng.chance(0.05)) {
        // A lap up and down the glass, as they do when the mood takes them.
        f.freeSpot(rng, L * 0.5, 0.15, 0.7, h.goal, k);
        setMode(sc, i, Mode.swim);
        travel(sc, i, Mood.exploring, rng.range(3, 7), 2);
        return;
      }
      if (shoal.count > 1 && rng.chance(0.6))
        floorGoal(sc, i, 0, shoal.spread * 1.6 + 0.03, shoal.gx, shoal.gz);
      else floorGoal(sc, i, L, 5 * L);
      travel(sc, i, Mood.foraging, rng.range(1.2, 4.5), rng.range(0.7, 1.4));
      return;
    }
    case "weaver": {
      const shoal = sc.shoals[h.stockIndex[i]];
      if (mood !== Mood.resting && rng.chance(0.15 + 0.4 * t.idle)) {
        stay(sc, i, Mood.resting, rng.range(4, 20) * slow);
        return;
      }
      if (f.coverCount && rng.chance(0.5))
        f.shelter(rng, L * 0.5, shoal.gx, shoal.gy, shoal.gz, h.goal, k);
      else floorGoal(sc, i, 1.5 * L, 6 * L);
      travel(sc, i, Mood.foraging, rng.range(3, 9), rng.range(0.9, 1.7));
      return;
    }
    case "percher": {
      if (mood !== Mood.resting) {
        stay(sc, i, Mood.resting, rng.range(3, 24) * (0.4 + t.idle) * slow);
        return;
      }
      if (t.territory && rng.chance(0.5))
        floorGoal(sc, i, 0.2 * t.territory, t.territory, h.home[k], h.home[k + 2]);
      else floorGoal(sc, i, L, 5 * L);
      travel(sc, i, Mood.foraging, rng.range(0.6, 2.5), rng.range(1.5, 2.6));
      return;
    }
    case "clinger": {
      if (h.mode[i] !== Mode.cling) {
        if (mood === Mood.resting && rng.chance(0.5)) stay(sc, i, Mood.resting, rng.range(4, 15));
        else flyToSurface(sc, i, t, t.nocturnal && sc.night < 0.5);
        return;
      }
      if (rng.chance(0.05 + 0.12 * (1 - t.idle))) flyToSurface(sc, i, t, false);
      else if (h.pace[i] > 0.5 || rng.chance(0.4)) {
        // Rasping: hardly moving, sliding along by the width of its mouth.
        travel(sc, i, Mood.grazing, rng.range(3, 16) * slow, rng.chance(0.5) ? 0 : 0.08);
      } else {
        // A hop: a new line and one or two quick strokes.
        const a = rng.bell() * 0.9;
        const fx = h.forward[k];
        const fy = h.forward[k + 1];
        const fz = h.forward[k + 2];
        const lx = h.up[k + 1] * fz - h.up[k + 2] * fy;
        const ly = h.up[k + 2] * fx - h.up[k] * fz;
        const lz = h.up[k] * fy - h.up[k + 1] * fx;
        h.goal[k] = fx * Math.cos(a) + lx * Math.sin(a);
        h.goal[k + 1] = fy * Math.cos(a) + ly * Math.sin(a);
        h.goal[k + 2] = fz * Math.cos(a) + lz * Math.sin(a);
        travel(sc, i, Mood.grazing, rng.range(0.35, 1.1), rng.range(1.2, 2.4));
      }
      return;
    }
    case "shrimp": {
      if (h.mode[i] !== Mode.cling) {
        flyToSurface(sc, i, t, false);
        return;
      }
      const roll = rng.next();
      if (roll < 0.03) flyToSurface(sc, i, t, false);
      else if (roll < 0.13) travel(sc, i, Mood.resting, rng.range(2, 9) * slow, 0);
      else if (h.pace[i] > 0.3 || roll < 0.35)
        travel(sc, i, Mood.foraging, rng.range(1.5, 9) * slow, rng.chance(0.4) ? 0.12 : 0);
      else travel(sc, i, Mood.walking, rng.range(0.8, 4.5), rng.range(0.6, 1.6));
      return;
    }
    case "snail": {
      setMode(sc, i, Mode.cling);
      if (t.sessile) travel(sc, i, Mood.resting, 60, 0);
      else if (h.pace[i] > 0 && rng.chance(t.idle))
        travel(sc, i, Mood.resting, rng.range(6, 40), 0);
      else travel(sc, i, Mood.grazing, rng.range(15, 80), rng.range(0.5, 1.2));
      return;
    }
    case "walker":
    case "axolotl":
    case "frog": {
      setMode(sc, i, Mode.ground);
      const still = t.style === "walker" ? rng.range(3, 18) : rng.range(6, 34);
      if (h.pace[i] > 0 && rng.chance(0.3 + 0.6 * t.idle)) {
        stay(
          sc,
          i,
          t.style === "walker" && rng.chance(0.55) ? Mood.foraging : Mood.resting,
          still * slow,
        );
        return;
      }
      if (t.style === "frog" && rng.chance(0.25)) {
        f.freeSpot(rng, L * 0.5, 0.1, 0.7, h.goal, k);
        setMode(sc, i, Mode.swim);
        travel(sc, i, Mood.swimming, rng.range(1.5, 4), 1.8);
        return;
      }
      floorGoal(sc, i, L, 5 * L);
      travel(sc, i, Mood.walking, rng.range(1.5, 8), rng.range(0.7, 1.2));
      return;
    }
  }
}

/** Awake or not. Each animal has its own idea of bedtime, with some slack so nobody dithers at dusk. */
function shouldSleep(sc: Scene, i: number, t: Traits, asleep: boolean): boolean {
  if (t.style === "snail" || t.style === "shrimp") return false;
  const active = t.nocturnal ? 0.15 + 0.85 * sc.night : 1 - sc.night;
  const limit = 0.3 + 0.25 * (1 - sc.herd.boldness[i]);
  return active < (asleep ? limit + 0.15 : limit);
}

function goToRest(sc: Scene, i: number, t: Traits): void {
  const { herd: h, field: f, rng } = sc;
  const k = i * 3;
  const L = h.size[i];
  const mood = sc.night > 0.5 ? Mood.sleeping : Mood.resting;
  if (t.style === "clinger") {
    if (h.mode[i] === Mode.cling) {
      travel(sc, i, mood, rng.range(20, 60), 0);
      h.abed[i] = 1;
    } else flyToSurface(sc, i, t, true);
    return;
  }
  const shoal = sc.shoals[h.stockIndex[i]];
  if (t.grounded) {
    // Loaches pile into one den; the others spread around theirs.
    const together = t.cohesion > 0 && shoal.count > 1;
    const ring = t.style === "weaver" ? 0.5 * L : 0.4 * L + shoal.spread * 0.8;
    if (together) floorGoal(sc, i, 0, ring, shoal.den[0], shoal.den[2]);
    else {
      f.shelter(rng, L * 0.5, h.home[k], h.home[k + 1], h.home[k + 2], h.goal, k);
      h.goal[k + 1] = f.floor(h.goal[k], h.goal[k + 2]) + 0.5 * L;
    }
  } else if (t.style === "shoaler" && shoal.count > 1) {
    h.goal[k] = shoal.den[0] + shoal.spread * 1.1 * rng.bell();
    h.goal[k + 1] = shoal.den[1] + shoal.spread * 0.4 * Math.abs(rng.bell());
    h.goal[k + 2] = shoal.den[2] + shoal.spread * 1.1 * rng.bell();
  } else {
    f.shelter(rng, L * 0.5, h.home[k], h.home[k + 1], h.home[k + 2], h.goal, k);
    const low = f.level(h.goal[k], h.goal[k + 2], Math.max(0.04, t.low * 0.8));
    h.goal[k + 1] = clamp(
      h.goal[k + 1],
      low,
      f.level(h.goal[k], h.goal[k + 2], Math.max(0.2, t.high * 0.75)),
    );
  }
  h.goal[k] = clamp(h.goal[k], -f.halfLength + 0.6 * L, f.halfLength - 0.6 * L);
  h.goal[k + 2] = clamp(h.goal[k + 2], -f.halfWidth + 0.4 * L, f.halfWidth - 0.4 * L);
  travel(sc, i, mood, rng.range(12, 25), 0.7);
  h.abed[i] = 1;
}

/** Whatever comes after the present activity: bed when it is time, the routine otherwise. */
function next(sc: Scene, i: number, t: Traits): void {
  // By day a nocturnal animal that got up stays out for a while.
  if (shouldSleep(sc, i, t, false) && !(t.nocturnal && sc.rng.chance(0.5))) goToRest(sc, i, t);
  else routine(sc, i, t);
}

/** Set off straight away from whatever happened. */
function bolt(sc: Scene, i: number, t: Traits): void {
  const { herd: h, field: f, rng } = sc;
  const k = i * 3;
  const L = h.size[i];
  if (t.style === "snail") {
    travel(sc, i, Mood.resting, rng.range(4, 12), 0);
    return;
  }
  const away = Math.atan2(h.position[k + 2] - h.fright[k + 2], h.position[k] - h.fright[k]);
  const maxX = f.halfLength - 0.5 * L;
  const maxZ = f.halfWidth - 0.5 * L;
  let best = -Infinity;
  for (let tries = 0; tries < 4; tries++) {
    // Roughly away from the fright, but down the clearest lane: nobody bolts into a rock.
    const course = away + rng.bell() * (0.4 + 0.3 * tries);
    const x = clamp(h.position[k] + Math.cos(course) * 0.35, -maxX, maxX);
    const z = clamp(h.position[k + 2] + Math.sin(course) * 0.35, -maxZ, maxZ);
    const dx = x - h.position[k];
    const dz = z - h.position[k + 2];
    const y = h.position[k + 1];
    let room = length2(dx, dz) * 0.3 - 0.02 * tries;
    for (let part = 0.3; part < 1; part += 0.3) {
      room += Math.min(
        0,
        f.clearance(h.position[k] + dx * part, y, h.position[k + 2] + dz * part, 0.08) - 0.4 * L,
      );
    }
    if (room <= best) continue;
    best = room;
    h.goal[k] = x;
    h.goal[k + 1] = y - 0.03;
    h.goal[k + 2] = z;
  }
  if (t.style === "shrimp") {
    // The tail flip: backwards and up, body curled, too quick to follow.
    const nx = h.up[k];
    const ny = h.up[k + 1];
    const nz = h.up[k + 2];
    setMode(sc, i, Mode.swim);
    const v = Math.min(0.4, t.burst * 1.4);
    h.drift[k] = (nx * 0.55 - h.forward[k] * 0.8) * v;
    h.drift[k + 1] = (ny * 0.55 - h.forward[k + 1] * 0.8) * v + 0.02;
    h.drift[k + 2] = (nz * 0.55 - h.forward[k + 2] * 0.8) * v;
    travel(sc, i, Mood.startled, 0.45, 0);
    return;
  }
  if (t.style === "clinger" && rng.chance(0.5)) {
    travel(sc, i, Mood.hiding, rng.range(4, 14), 0);
    return;
  }
  setMode(sc, i, t.grounded && t.footed ? Mode.ground : Mode.swim);
  travel(sc, i, Mood.startled, rng.range(0.16, 0.42), 1);
}

function hide(sc: Scene, i: number, t: Traits): void {
  const { herd: h, field: f, rng } = sc;
  const k = i * 3;
  f.shelter(rng, 0.5 * h.size[i], h.position[k], h.position[k + 1], h.position[k + 2], h.goal, k);
  if (t.grounded) h.goal[k + 1] = f.floor(h.goal[k], h.goal[k + 2]) + 0.5 * h.size[i];
  travel(sc, i, Mood.hiding, 5 + 45 * t.shy * rng.range(0.4, 1.1) * (1 - 0.6 * h.habit[i]), 2.2);
}

/** Start a short chase of j. Nobody gets hurt: the chaser stops short of contact and gives up quickly. */
function chase(sc: Scene, i: number, j: number, seconds: number): void {
  const { herd: h, rng } = sc;
  const other = sc.traits[h.stockIndex[j]];
  h.partner[i] = j;
  travel(sc, i, Mood.chasing, seconds, 1);
  h.cooldown[i] = rng.range(10, 40);
  if (h.mode[j] === Mode.cling || h.mood[j] === Mood.startled) return;
  h.partner[j] = i;
  if (h.mode[j] === Mode.ground && !other.footed) setMode(sc, j, Mode.swim);
  travel(sc, j, Mood.fleeing, seconds + rng.range(0.2, 0.7), 1);
  h.cooldown[j] = rng.range(6, 20);
}

/** Look for a rival inside the patch and square up to it. */
function guard(sc: Scene, i: number, t: Traits): boolean {
  const { herd: h, rng } = sc;
  const k = i * 3;
  for (let j = 0; j < h.count; j++) {
    if (j === i || h.wait[j] > 0 || h.mode[j] === Mode.cling) continue;
    const other = sc.traits[h.stockIndex[j]];
    if (h.stockIndex[j] !== h.stockIndex[i] && (!other.territory || other.style !== t.style))
      continue;
    const ratio = h.size[j] / h.size[i];
    const mood = h.mood[j];
    const busy = mood >= Mood.hiding && mood <= Mood.sleeping;
    if (busy || ratio > 1.6 || ratio < 0.4) continue;
    const o = j * 3;
    const toHome = length2(h.position[o] - h.home[k], h.position[o + 2] - h.home[k + 2]);
    const toMe = length3(
      h.position[o] - h.position[k],
      h.position[o + 1] - h.position[k + 1],
      h.position[o + 2] - h.position[k + 2],
    );
    if (toHome > 0.8 * t.territory || toMe > Math.min(1.3 * t.territory, 6 * h.size[i])) continue;
    const seconds = rng.range(1.8, 4);
    h.partner[i] = j;
    travel(sc, i, Mood.displaying, seconds, 1.4);
    if (h.cooldown[j] <= 0 && rng.chance(0.5)) {
      h.partner[j] = i;
      travel(sc, j, Mood.displaying, seconds, 0.8);
      h.cooldown[j] = rng.range(10, 30);
    }
    return true;
  }
  return false;
}

/** Take a bite if the mouth has arrived. */
function eat(sc: Scene, i: number, t: Traits): void {
  const { herd: h, rng } = sc;
  const j = h.meal[i];
  const it = j >= 0 ? sc.food[j] : undefined;
  if (!it?.alive) {
    h.meal[i] = -1;
    if (h.hunger[i] > 0.05) {
      senseFood(sc, i, t, 0, 0);
      if (h.meal[i] >= 0) return;
    }
    h.noticed[i] *= 0.5;
    if (h.timer[i] > 0.6) h.timer[i] = rng.range(0.1, 0.6);
    return;
  }
  if (h.chew[i] > 0) return;
  const k = i * 3;
  const L = h.size[i];
  const reach = t.footed ? 0.2 * L : 0.46 * L;
  const d = length3(
    it.x - h.position[k] - h.forward[k] * reach,
    it.y - h.position[k + 1] - h.forward[k + 1] * reach,
    it.z - h.position[k + 2] - h.forward[k + 2] * reach,
  );
  if (d > (t.footed ? 0.35 : 0.14) * L + 0.5 * it.size + 0.003) return;
  const gape = 0.09 * L;
  const whole = it.size <= gape * 1.5;
  const bite = whole ? it.size : gape * 1.2;
  if (whole) it.alive = false;
  else it.size = Math.cbrt(Math.max(0, it.size ** 3 - bite ** 3));
  h.hunger[i] = Math.max(0, h.hunger[i] - clamp((1.1 * bite) / L, 0.03, 0.4));
  h.chew[i] = t.footed ? rng.range(0.8, 2.5) : rng.range(0.15, 0.5);
  if (sc.field.waterY - it.y < 0.01) sc.onSurface?.(it.x, it.z, clamp(4 * L, 0.05, 0.6));
  if (whole) {
    h.meal[i] = -1;
    sc.onEat?.(j, i);
  }
  if (h.hunger[i] < 0.04) h.timer[i] = 0;
}

/** At the surface: gulp, wait a moment, and go back down. */
function breathe(sc: Scene, i: number, t: Traits, breath: readonly [number, number]): void {
  const { herd: h, field: f, rng } = sc;
  const k = i * 3;
  const L = h.size[i];
  const clinging = h.mode[i] === Mode.cling;
  const highest = clinging
    ? h.position[k + 1] + 0.62 * L
    : h.position[k + 1] +
      Math.max(0, h.forward[k + 1]) * 0.5 * L +
      (t.footed ? 2 * t.top : 0.45 * t.top) * L;
  const arrived = highest > f.waterY - 0.006 - 0.04 * L;
  if (arrived && h.hold[i] === 0) {
    sc.onSurface?.(
      h.position[k] + h.forward[k] * 0.45 * L,
      h.position[k + 2] + h.forward[k + 2] * 0.45 * L,
      clamp(6 * L, 0.08, 0.8),
    );
    h.breath[i] = rng.range(breath[0], breath[1]);
    const pause = clinging
      ? rng.range(6, 18)
      : t.style === "frog"
        ? rng.range(1.2, 5)
        : t.style === "forager"
          ? 0.05
          : rng.range(0.2, 1);
    if (clinging) {
      travel(sc, i, Mood.breathing, pause, 0);
      h.hold[i] = 1;
    } else stay(sc, i, Mood.breathing, pause);
    return;
  }
  if (h.timer[i] > 0) return;
  if (h.hold[i] === 0) h.breath[i] = rng.range(5, 15);
  h.hold[i] = 0;
  if (t.style === "forager" || t.style === "weaver") {
    // Down again as fast as it came.
    floorGoal(sc, i, 0, 0.08);
    travel(sc, i, Mood.foraging, 4, 3.5);
  } else routine(sc, i, t);
}

export function think(sc: Scene, i: number, t: Traits, p: Percept, dt: number): void {
  const { herd: h, rng, field: f } = sc;
  const k = i * 3;
  const L = h.size[i];
  h.timer[i] -= dt;
  h.cooldown[i] -= dt;
  h.chew[i] -= dt;
  h.habit[i] -= h.habit[i] * (dt / 200);
  h.hunger[i] = Math.min(1, h.hunger[i] + dt / 1100);
  const mood = h.mood[i];

  if (h.react[i] > 0) {
    h.react[i] -= dt;
    if (h.react[i] <= 0) {
      h.react[i] = 0;
      bolt(sc, i, t);
      return;
    }
  } else if (
    p.alarmed >= 0 &&
    mood !== Mood.startled &&
    mood !== Mood.hiding &&
    // Already on its way to safety, or shrimp would keep setting each other off.
    mood !== Mood.swimming &&
    rng.chance(9 * dt * (1 - h.habit[i]) ** 4 * (0.3 + t.shy))
  ) {
    // Panic is catching: it runs through a school as a wave, until the school has learnt better.
    h.react[i] = rng.range(0.03, 0.12);
    for (let a = 0; a < 3; a++) h.fright[k + a] = h.position[p.alarmed * 3 + a];
  }
  if (mood === Mood.startled) {
    if (h.timer[i] > 0) return;
    if (t.style === "shrimp" || t.style === "clinger") flyToSurface(sc, i, t, true);
    else if (rng.chance(1.35 * t.shy)) hide(sc, i, t);
    else {
      h.mood[i] = Mood.exploring;
      routine(sc, i, t);
    }
    return;
  }

  // Bottom dwellers settle once they are close to the substrate.
  if (t.grounded && h.mode[i] === Mode.swim) {
    const onFoot =
      mood === Mood.foraging ||
      mood === Mood.walking ||
      mood === Mood.resting ||
      mood === Mood.sleeping ||
      mood === Mood.feeding ||
      mood === Mood.hiding;
    const above = h.position[k + 1] - f.floor(h.position[k], h.position[k + 2]);
    if (onFoot && (t.footed || above < 1.1 * L)) setMode(sc, i, Mode.ground);
  }
  if (h.landing[i] === 1) {
    const hit = f.surface(h.position[k], h.position[k + 1], h.position[k + 2], 0.25 * L);
    if (
      hit.distance < 0.3 * L + (t.footed ? 0 : t.belly * L) &&
      distanceToGoal(sc, i, false) < 1.2 * L + 0.01
    ) {
      h.mode[i] = Mode.cling;
      h.landing[i] = 0;
      h.kick[i] = 0;
      const asleep = shouldSleep(sc, i, t, true);
      travel(
        sc,
        i,
        asleep ? (sc.night > 0.5 ? Mood.sleeping : Mood.resting) : Mood.grazing,
        rng.range(1, 6),
        0,
      );
      h.abed[i] = asleep ? 1 : 0;
      return;
    }
  }

  const lazy = lazyTurn(sc, i);
  if (mood === Mood.feeding) {
    eat(sc, i, t);
    if (h.timer[i] <= 0 || h.hunger[i] < 0.04) {
      h.meal[i] = -1;
      h.mood[i] = Mood.exploring;
      routine(sc, i, t);
    } else if (lazy) senseFood(sc, i, t, dt, p.eaters);
    return;
  }
  const settled = mood !== Mood.fleeing && mood !== Mood.breathing && mood !== Mood.swimming;
  if (
    lazy &&
    sc.food.length > 0 &&
    settled &&
    !t.sessile &&
    h.hunger[i] > (mood === Mood.sleeping ? 0.6 : 0.12)
  ) {
    // Out of cover only the hungry come, and not at once.
    senseFood(sc, i, t, mood === Mood.hiding ? 0.4 * dt : dt, p.eaters);
    if (h.meal[i] >= 0) {
      if (t.grounded) setMode(sc, i, Mode.ground);
      travel(sc, i, Mood.feeding, t.footed ? 60 : 20, 1);
      return;
    }
  }

  if (t.breath) {
    h.breath[i] -= dt * (mood === Mood.sleeping ? 0.4 : 1);
    if (mood === Mood.breathing) {
      breathe(sc, i, t, t.breath);
      return;
    }
    if (h.breath[i] <= 0 && settled) {
      if (h.mode[i] !== Mode.cling) setMode(sc, i, Mode.swim);
      h.goal[k] = clamp(
        h.position[k] + rng.range(-0.06, 0.06),
        -f.halfLength + 0.6 * L,
        f.halfLength - 0.6 * L,
      );
      h.goal[k + 1] = f.waterY + 0.3 * L;
      h.goal[k + 2] = clamp(
        h.position[k + 2] + rng.range(-0.05, 0.05),
        -f.halfWidth + 0.6 * L,
        f.halfWidth - 0.6 * L,
      );
      const pace =
        t.style === "forager" || t.style === "weaver" ? 4.5 : t.style === "axolotl" ? 3 : 1.6;
      travel(
        sc,
        i,
        Mood.breathing,
        h.mode[i] === Mode.cling ? 400 : 4 + (3 * f.waterY) / (t.cruise * pace),
        pace,
      );
      return;
    }
  }

  if (h.abed[i] === 1) {
    if (!lazy) return;
    if (!shouldSleep(sc, i, t, true)) {
      // Stretch first, then get going.
      travel(sc, i, Mood.resting, rng.range(0.5, 6), 0);
      return;
    }
    const there = distanceToGoal(sc, i, h.mode[i] === Mode.ground) < 0.5 * L + 0.008;
    if (h.hold[i] === 0 && t.style !== "clinger" && (h.timer[i] <= 0 || there)) {
      stay(sc, i, mood, rng.range(20, 90));
      h.abed[i] = 1;
    } else if (h.timer[i] <= 0) {
      // Nocturnal animals stir a little by day; sleepers only shift.
      if (t.nocturnal && rng.chance(0.4)) routine(sc, i, t);
      else h.timer[i] = rng.range(20, 90);
    }
    return;
  }

  if (mood === Mood.displaying && h.timer[i] <= 0) {
    const j = h.partner[i];
    if (j < h.count && h.cooldown[i] <= 0 && rng.chance(0.75 - 0.6 * sc.calm))
      chase(sc, i, j, rng.range(0.7, 2));
    else {
      h.cooldown[i] = rng.range(12, 45);
      routine(sc, i, t);
    }
    return;
  }
  const free = mood <= Mood.grazing || mood === Mood.walking;
  if (lazy && free && h.cooldown[i] <= 0) {
    if (t.territory && guard(sc, i, t)) return;
    const j = p.nearest;
    if (
      t.chase &&
      j >= 0 &&
      h.mood[j] <= Mood.grazing &&
      rng.chance(t.chase * (1 - 0.9 * sc.calm) * dt * LAZY)
    ) {
      chase(sc, i, j, rng.range(0.6, 1.8));
      return;
    }
  }
  const pointer = sc.pointer;
  if (
    lazy &&
    free &&
    pointer &&
    pointer.strength < 0.6 &&
    sc.pointerSpeed < 0.12 &&
    h.mode[i] === Mode.swim
  ) {
    const d = length3(
      pointer.x - h.position[k],
      pointer.y - h.position[k + 1],
      pointer.z - h.position[k + 2],
    );
    if (
      d < 0.45 &&
      rng.chance((0.03 + 0.05 * h.hunger[i]) * Math.max(0, 0.55 - t.shy) * (1 + h.habit[i]))
    ) {
      travel(sc, i, Mood.curious, rng.range(3, 8), 1);
      return;
    }
  }

  if (mood === Mood.hiding) {
    if (
      h.hold[i] === 0 &&
      h.mode[i] !== Mode.cling &&
      distanceToGoal(sc, i, h.mode[i] === Mode.ground) < 0.6 * L + 0.012
    )
      stay(sc, i, mood, h.timer[i]);
    if (h.timer[i] <= 0) next(sc, i, t);
    return;
  }
  if (mood === Mood.schooling && t.style === "shoaler") {
    // The whole group sets off or stops, each member a moment after its neighbours.
    const shoal = sc.shoals[h.stockIndex[i]];
    if (shoal.travelling && h.hold[i] === 1 && rng.chance(1.5 * dt))
      travel(sc, i, mood, rng.range(3, 8), 1);
  }
  // A big fish in a small tank still has to swim to where it is going.
  const arrival = Math.min(0.55 * L + 0.008, 0.16 * f.halfLength + 0.01);
  const travelling =
    h.hold[i] === 0 && mood !== Mood.schooling && h.mode[i] !== Mode.cling && h.pace[i] > 0;
  if (h.timer[i] <= 0) next(sc, i, t);
  else if (
    travelling &&
    mood !== Mood.displaying &&
    mood !== Mood.chasing &&
    mood !== Mood.fleeing &&
    mood !== Mood.curious
  ) {
    if (distanceToGoal(sc, i, h.mode[i] === Mode.ground) < arrival) {
      if (mood === Mood.grazing) stay(sc, i, mood, rng.range(2, 8));
      else if (mood !== Mood.swimming || h.landing[i] === 0) {
        if (mood === Mood.swimming && t.style === "clinger")
          stay(sc, i, Mood.resting, rng.range(8, 30));
        else next(sc, i, t);
      }
    }
  }
}

/** Heading and speed for this step, written to wish and wishSpeed. Returns true for an all-out dash. */
export function intend(sc: Scene, i: number, t: Traits, p: Percept, dt: number): boolean {
  const { herd: h, rng } = sc;
  const k = i * 3;
  const L = h.size[i];
  const mood = h.mood[i];
  const still = h.hold[i] === 1 || h.wishSpeed[i] < 0.3 * t.cruise;
  if (rng.chance(dt * (still ? 0.45 : 1.1))) {
    // Resting animals mostly keep their pose and now and then look somewhere else.
    h.gustA[i] = still && rng.chance(0.65) ? 0 : rng.bell();
    h.gustB[i] = rng.bell();
  }
  const drift = 1 - Math.exp(-dt / 0.45);
  h.noiseA[i] += (h.gustA[i] - h.noiseA[i]) * drift;
  h.noiseB[i] += (h.gustB[i] - h.noiseB[i]) * drift;

  const px = h.position[k];
  const py = h.position[k + 1];
  const pz = h.position[k + 2];
  const fx = h.forward[k];
  const fy = h.forward[k + 1];
  const fz = h.forward[k + 2];
  // Unit vector to the right along the horizon.
  const level = length2(fx, fz) || 1;
  const qx = -fz / level;
  const qz = fx / level;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  let speed = t.cruise * h.pace[i] * (1 - 0.35 * sc.calm);
  let urgent = false;
  let wander = 0.18;
  let push = 1;

  if (h.mode[i] === Mode.cling) {
    if (mood === Mood.feeding && h.meal[i] >= 0) {
      const it = sc.food[h.meal[i]];
      vx = it.x - px;
      vy = it.y - py;
      vz = it.z - pz;
      speed *= length3(vx, vy, vz) < 0.25 * L ? 0 : 1.7;
    } else if (mood === Mood.breathing) {
      vy = 1;
    } else if (t.style === "clinger" && speed > 0) {
      vx = h.goal[k];
      vy = h.goal[k + 1];
      vz = h.goal[k + 2];
    } else {
      // Wander across the surface: turn about the surface normal, not the vertical.
      const turn = h.noiseA[i] * (t.style === "snail" ? 0.5 : still ? 0.2 : 0.55);
      const ux = h.up[k];
      const uy = h.up[k + 1];
      const uz = h.up[k + 2];
      vx = fx + (fy * uz - fz * uy) * turn;
      vy = fy + (fz * ux - fx * uz) * turn;
      vz = fz + (fx * uy - fy * ux) * turn;
    }
    const n = length3(vx, vy, vz) || 1;
    vx /= n;
    vy /= n;
    vz /= n;
    if (t.style !== "snail") {
      vx += 0.5 * p.sx;
      vy += 0.5 * p.sy;
      vz += 0.5 * p.sz;
    }
    wander = 0;
    push = 0;
  } else if (h.hold[i] === 1) {
    // Look about slowly, turn into the current, keep off the neighbours.
    vx = fx + 0.35 * p.ax;
    vz = fz + 0.35 * p.az;
    if (h.mode[i] === Mode.swim) {
      const flow = length2(h.current[k], h.current[k + 2]);
      const face = Math.min(1.2, flow * 90) * (0.7 + 0.5 * Math.max(0, t.currentTaste));
      vx -= (face * h.current[k]) / (flow || 1);
      vz -= (face * h.current[k + 2]) / (flow || 1);
      const give = Math.min(0.5, dt * 2) * 0.25 * L;
      h.goal[k] += p.sx * give;
      h.goal[k + 1] += p.sy * give * 0.6;
      h.goal[k + 2] += p.sz * give;
    }
    wander = mood === Mood.sleeping || mood === Mood.resting ? 0.03 : 0.13;
    push = 0;
    speed = 0;
    if (mood === Mood.grazing) {
      vy = -0.4;
      wander = 0.5;
    }
  } else if (mood === Mood.schooling) {
    const s = sc.shoals[h.stockIndex[i]];
    const ox = s.x - px;
    const oy = s.y - py;
    const oz = s.z - pz;
    const away = length3(ox, oy, oz) || 1e-4;
    const stray = clamp(away / s.spread - 1, 0, 1.6);
    if (s.travelling) {
      // Everyone steers by the group's course; the bold ones lead and the rest follow their neighbours.
      const gx = s.gx - s.x;
      const gy = s.gy - s.y;
      const gz = s.gz - s.z;
      const g = length3(gx, gy, gz) || 1;
      const lead = 0.25 + 0.8 * h.boldness[i] * h.boldness[i];
      vx = (gx / g) * lead + p.ax * (0.2 + 1.3 * t.cohesion);
      vy = (gy / g) * lead + p.ay * (0.2 + 0.9 * t.cohesion);
      vz = (gz / g) * lead + p.az * (0.2 + 1.3 * t.cohesion);
      const behind = clamp((ox * s.hx + oy * s.hy + oz * s.hz) / s.spread, -1, 1);
      speed = t.cruise * s.pace * (1 - 0.35 * sc.calm) * (1 + 0.4 * behind + 0.5 * stray);
      // Nobody keeps a fixed slot: fish edge forward, fall back and trade places all the time.
      speed *= 1 + 0.2 * h.noiseB[i];
      wander = 0.3 + 1.1 * (1 - t.cohesion);
    } else {
      const d = distanceToGoal(sc, i, false) || 1;
      vx = (h.goal[k] - px) / d;
      vy = (h.goal[k + 1] - py) / d;
      vz = (h.goal[k + 2] - pz) / d;
      speed = 0.75 * t.cruise * (1 - 0.35 * sc.calm) * (1 + stray);
      wander = 0.35;
    }
    const near = 1 / (2 * L * t.spacing);
    const gather = 0.25 + 0.4 * t.cohesion;
    vx += p.cx * near * gather + (ox / away) * stray * 0.9;
    vy += p.cy * near * gather * 1.3 + (oy / away) * stray * 0.7;
    vz += p.cz * near * gather + (oz / away) * stray * 0.9;
    push = 1.25;
  } else {
    let tx = h.goal[k];
    let ty = h.goal[k + 1];
    let tz = h.goal[k + 2];
    let near = 1.4 * L;
    if (mood === Mood.feeding) {
      const it = h.meal[i] >= 0 ? sc.food[h.meal[i]] : undefined;
      const rush =
        Math.min(0.55 * t.burst, 3.6 * t.cruise) * (0.45 + 0.6 * h.hunger[i]) * (1 - 0.4 * sc.calm);
      const gap = it ? length3(it.x - px, it.y - py, it.z - pz) : 0;
      if (it && (t.footed || !underBelly(sc, i, it, gap))) {
        const lead = Math.min(0.5, gap / Math.max(rush, 0.01));
        tx = it.x + it.vx * lead;
        ty = it.y + it.vy * lead;
        tz = it.z + it.vz * lead;
      } else {
        tx = px + fx;
        ty = py;
        tz = pz + fz;
      }
      // Aim before lunging: a mouth this small misses anything it swims past in a curve.
      const reach = length3(tx - px, ty - py, tz - pz) || 1;
      const ahead = ((tx - px) * fx + (ty - py) * fy + (tz - pz) * fz) / reach;
      speed =
        rush * (h.chew[i] > 0 ? 0.3 : reach < 3 * L ? 0.25 + 0.75 * Math.max(0, ahead) ** 2 : 1);
      near = 1.5 * L;
      push = 0.7;
    } else if (mood === Mood.startled) {
      speed = t.burst * (0.65 + 0.35 * h.boldness[i]) * h.pace[i];
      urgent = true;
      near = 0;
      push = 0.4;
    } else if (mood === Mood.hiding) {
      wander = 0.1;
    } else if (mood === Mood.chasing || mood === Mood.fleeing || mood === Mood.displaying) {
      const j = Math.min(h.partner[i], h.count - 1) * 3;
      const jx = h.position[j];
      const jy = h.position[j + 1];
      const jz = h.position[j + 2];
      const d = length3(jx - px, jy - py, jz - pz) || 1e-4;
      const contact = 0.6 * (L + h.size[j / 3]);
      wander = 0.25;
      if (mood === Mood.fleeing) {
        // Away from the chaser, but never into a corner: the middle always pulls a little.
        tx = px + (px - jx) / d - (px / sc.field.halfLength) * 0.7;
        ty = py + (0.4 * (py - jy)) / d;
        tz = pz + (pz - jz) / d - (pz / sc.field.halfWidth) * 0.7;
        speed = Math.min(0.75 * t.burst, 3.3 * t.cruise);
        near = 0;
      } else if (mood === Mood.chasing) {
        tx = jx;
        ty = jy;
        tz = jz;
        speed = Math.min(0.7 * t.burst, 3 * t.cruise) * clamp((d - contact) / contact, 0, 1);
        near = 0;
      } else {
        // Side on, fins spread, at a respectful distance.
        const close = clamp((d - contact) / contact, 0, 1);
        const flank = h.boldness[i] < 0.5 ? -1 : 1;
        const sx = (-(jz - pz) / d) * flank;
        const sz = ((jx - px) / d) * flank;
        tx = px + (jx - px) * close + sx * (1 - close) * d;
        ty = jy;
        tz = pz + (jz - pz) * close + sz * (1 - close) * d;
        speed *= close;
        near = 0;
      }
    } else if (mood === Mood.curious && sc.pointer) {
      const it = sc.pointer;
      tx = it.x;
      ty = it.y;
      tz = it.z;
      const d = length3(tx - px, ty - py, tz - pz);
      speed = 1.3 * t.cruise * clamp((d - 0.8 * L) / (2 * L), 0, 1);
    } else if (mood === Mood.breathing) {
      near = 0;
      speed = Math.min(speed, 0.7 * t.burst);
    } else if (mood === Mood.swimming && t.style === "shrimp") {
      near = 2 * L;
    }
    vx = tx - px;
    vy = h.mode[i] === Mode.ground ? 0 : ty - py;
    vz = tz - pz;
    const d = length3(vx, vy, vz) || 1e-4;
    vx /= d;
    vy /= d;
    vz /= d;
    if (near > 0) speed *= clamp(d / near, 0.3, 1);
    if (t.style === "weaver" && h.mode[i] === Mode.ground) {
      const sway = Math.sin(h.phase[i] * 0.25) * 0.75;
      vx += qx * sway;
      vz += qz * sway;
    }
    if (t.style === "weaver" && mood !== Mood.foraging) push = 0.15;
  }

  const a = h.noiseA[i] * wander;
  vx += qx * a + p.sx * push;
  vy += h.noiseB[i] * wander * 0.55 + p.sy * push * 0.8;
  vz += qz * a + p.sz * push;
  const n = length3(vx, vy, vz);
  if (n > 1e-5) {
    const settle = 1 - Math.exp(-dt / (urgent ? 0.02 : mood === Mood.feeding ? 0.06 : 0.11));
    h.wish[k] += (vx / n - h.wish[k]) * settle;
    h.wish[k + 1] += (vy / n - h.wish[k + 1]) * settle;
    h.wish[k + 2] += (vz / n - h.wish[k + 2]) * settle;
  }
  h.wishSpeed[i] = speed;
  return urgent;
}
