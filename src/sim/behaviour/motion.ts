import type { Field } from "./field.ts";
import type { Herd } from "./herd.ts";
import { Mode } from "./herd.ts";
import { Mood } from "./moods.ts";
import type { Rng } from "./rng.ts";
import type { Traits } from "./traits.ts";
import { ESCAPE_TURN } from "./traits.ts";
import { clamp, ease, length2, length3, wrap } from "./maths.ts";

/**
 * Bodies. The mind says where it would like to go and how fast; the functions here turn that into the
 * motion of a real animal: limited turn rates and turning circles, kicks and glides against drag,
 * banking, feet on the ground, and never through glass, rock, sand or the surface.
 *
 * Angles: yaw is measured from +x towards +z, so a positive turn rate and a positive `bend` both mean
 * the head swings towards the animal's right, which is +z in the model's own frame.
 */

const TAU = Math.PI * 2;

/** Heading under construction for the animal being stepped. */
const want = new Float64Array(3);
/** How open the way ahead is, 0 blocked .. 1 free. Set by avoid(). */
let open = 1;

/** Write forward and up from yaw, pitch and roll. */
export function pose(h: Herd, i: number): void {
  const k = i * 3;
  const cy = Math.cos(h.yaw[i]);
  const sy = Math.sin(h.yaw[i]);
  const cp = Math.cos(h.pitch[i]);
  const sp = Math.sin(h.pitch[i]);
  const cr = Math.cos(h.roll[i]);
  const sr = Math.sin(h.roll[i]);
  h.forward[k] = cp * cy;
  h.forward[k + 1] = sp;
  h.forward[k + 2] = cp * sy;
  h.up[k] = -sp * cy * cr - sy * sr;
  h.up[k + 1] = cp * cr;
  h.up[k + 2] = -sp * sy * cr + cy * sr;
}

/** Let go of a surface: carry the current pose over into free swimming and push off gently. */
export function release(h: Herd, i: number): void {
  const k = i * 3;
  const fx = h.forward[k];
  const fy = h.forward[k + 1];
  const fz = h.forward[k + 2];
  const ux = h.up[k];
  const uy = h.up[k + 1];
  const uz = h.up[k + 2];
  const pitch = Math.asin(clamp(fy, -1, 1));
  // Looking straight up or down leaves yaw undefined; the back then points against the heading.
  const yaw = Math.abs(fy) < 0.995 ? Math.atan2(fz, fx) : Math.atan2(-uz * fy, -ux * fy);
  const level = Math.cos(pitch) * uy - Math.sin(pitch) * (Math.cos(yaw) * ux + Math.sin(yaw) * uz);
  const across = -Math.sin(yaw) * ux + Math.cos(yaw) * uz;
  h.yaw[i] = yaw;
  h.pitch[i] = pitch;
  h.roll[i] = Math.atan2(across, level);
  h.turn[i] = 0;
  h.tilt[i] = 0;
  h.mode[i] = Mode.swim;
  const push = Math.min(0.05, 0.9 * h.size[i]);
  h.drift[k] += ux * push;
  h.drift[k + 1] += uy * push;
  h.drift[k + 2] += uz * push;
}

/** Bend the wished heading in `want` around glass, surface, substrate and rocks. */
function avoid(h: Herd, i: number, t: Traits, f: Field, flat: boolean): void {
  const k = i * 3;
  const L = h.size[i];
  const s = h.speed[i];
  const fx = h.forward[k];
  const fy = h.forward[k + 1];
  const fz = h.forward[k + 2];
  const px = h.position[k];
  const py = h.position[k + 1];
  const pz = h.position[k + 2];
  const noseX = px + fx * L * 0.5;
  const noseY = py + fy * L * 0.5;
  const noseZ = pz + fz * L * 0.5;
  const look = 0.55 * L + s * (0.45 + 1.1 * Math.sqrt(L)) + 0.01;
  open = 1;

  const sideX = noseX > 0 ? 1 : -1;
  const gapX = f.halfLength - Math.abs(noseX);
  if (gapX < look) {
    const q = 1 - Math.max(0, gapX) / look;
    const facing = Math.max(0, fx * sideX);
    const into = want[0] * sideX;
    if (into > 0) want[0] -= sideX * into * Math.min(1, 1.7 * q);
    want[0] -= sideX * q * q * (0.25 + 0.75 * facing);
    open = Math.min(open, 1 - 0.8 * q * facing);
  }
  const sideZ = noseZ > 0 ? 1 : -1;
  const gapZ = f.halfWidth - Math.abs(noseZ);
  if (gapZ < look) {
    const q = 1 - Math.max(0, gapZ) / look;
    const facing = Math.max(0, fz * sideZ);
    const into = want[2] * sideZ;
    if (into > 0) want[2] -= sideZ * into * Math.min(1, 1.7 * q);
    want[2] -= sideZ * q * q * (0.25 + 0.75 * facing);
    open = Math.min(open, 1 - 0.8 * q * facing);
  }
  if (!flat) {
    const mood = h.mood[i];
    if (mood !== Mood.breathing && mood !== Mood.feeding) {
      const gap = f.waterY - noseY - t.top * L * 0.5;
      if (gap < look * 0.6) {
        const q = 1 - Math.max(0, gap) / (look * 0.6);
        if (want[1] > 0) want[1] *= 1 - q;
        want[1] -= q * q * 0.5;
      }
    }
    const gap = noseY - f.floor(noseX, noseZ) - t.belly * L;
    if (gap < look * 0.6) {
      const q = 1 - Math.max(0, gap) / (look * 0.6);
      if (want[1] < 0) want[1] *= 1 - q;
      want[1] += q * q * (0.2 + 0.8 * Math.max(0, -fy));
    }
  }

  const reach = look + L * 0.5;
  const n = f.gather(px, py, pz, reach);
  const girth = L * (0.1 + (t.top + t.side) * 0.5);
  for (let j = 0; j < n; j++) {
    const o = f.near[j] * 4;
    const r = f.rocks[o + 3];
    const cx = f.rocks[o] - px;
    const cy = flat ? 0 : f.rocks[o + 1] - py;
    const cz = f.rocks[o + 2] - pz;
    if (flat && Math.abs(f.rocks[o + 1] - py - t.top * L) > r + t.top * L) continue;
    const along = cx * fx + cy * fy + cz * fz;
    if (along < -r * 0.5 || along > reach + r) continue;
    let ax = cx - fx * along;
    let ay = cy - fy * along;
    let az = cz - fz * along;
    const off = Math.sqrt(ax * ax + ay * ay + az * az);
    const clearance = r + girth;
    if (off >= clearance) continue;
    const q = (1 - off / clearance) * (1 - clamp((along - r) / reach, 0, 1));
    if (off < clearance * 0.12) {
      // Dead ahead: pass on the side the body already leans to.
      const s2 = Math.abs(h.turn[i]) > 0.05 ? Math.sign(h.turn[i]) : h.boldness[i] < 0.5 ? -1 : 1;
      ax = fz * s2;
      ay = 0;
      az = -fx * s2;
    } else {
      ax /= off;
      ay /= off;
      az /= off;
    }
    const into = want[0] * ax + want[1] * ay + want[2] * az;
    const shove = q * 1.8 + (into > 0 ? into * Math.min(1, 1.5 * q) : 0);
    want[0] -= ax * shove;
    want[1] -= ay * shove;
    want[2] -= az * shove;
    if (along > 0) open = Math.min(open, 1 - 0.7 * q);
  }
}

/** Turn the body towards a heading error, honouring turn rate, turning circle and momentum. */
function turnBody(h: Herd, i: number, t: Traits, error: number, urgent: boolean, dt: number): void {
  const L = h.size[i];
  const s = h.speed[i];
  let err = error;
  // Facing the wrong way: pick the side with more room once and see the turn through.
  if (h.side[i] !== 0) {
    if (Math.abs(err) < 1) h.side[i] = 0;
    else if (err * h.side[i] < 0) err += h.side[i] * TAU;
  } else if (Math.abs(err) > 2.2) {
    const k = i * 3;
    const toMiddle = wrap(Math.atan2(-h.position[k + 2], -h.position[k]) - h.yaw[i]);
    const pick =
      Math.abs(h.turn[i]) > 0.4 * t.turnCap ? h.turn[i] : Math.abs(toMiddle) > 0.3 ? toMiddle : err;
    h.side[i] = pick < 0 ? -1 : 1;
    if (err * h.side[i] < 0) err += h.side[i] * TAU;
  }
  const hunting = h.mood[i] === Mood.feeding;
  const scale = urgent ? ESCAPE_TURN : hunting ? 1.5 : 1;
  const gliding = t.kicky > 0 && h.kick[i] === 0 && h.hold[i] === 0 && h.mode[i] === Mode.swim;
  // A gliding fish holds its line; it steers with the kick, or when something is in the way.
  const grip = gliding && !urgent && !hunting ? 1 - 0.75 * t.kicky * open : 1;
  const gain = (2 + 0.55 * t.turnCap) * scale;
  const cap = Math.min(t.turnCap * scale, t.pivot * scale + s / (t.turnRadius * L));
  const rate = clamp(err * gain * grip * (h.hold[i] ? 0.45 : 1), -cap, cap);
  h.turn[i] += (rate - h.turn[i]) * ease(dt, 0.4 / gain);
  h.yaw[i] = wrap(h.yaw[i] + h.turn[i] * dt);
}

/** Advance speed along the body: kick and glide, or a steady beat, or braking to a stop. */
function propel(
  h: Herd,
  i: number,
  t: Traits,
  rng: Rng,
  speed: number,
  turning: number,
  urgent: boolean,
  dt: number,
) {
  const L = h.size[i];
  let s = h.speed[i];
  const u = Math.min(speed, t.burst);
  if (h.hold[i] === 1 || u <= 0) {
    h.kick[i] = 0;
    s -= s * Math.min(1, (h.mode[i] === Mode.cling ? 9 : 2.6) * dt);
  } else if (t.kicky > 0 && (h.mode[i] === Mode.swim || !t.footed)) {
    if (h.kick[i] > 0) {
      const time = urgent ? 0.05 : 0.07 + 0.55 * L;
      s += (h.kick[i] * 1.15 - s) * ease(dt, time);
      if (s >= h.kick[i] || h.kick[i] > u * 2.2) h.kick[i] = 0;
    } else {
      s -= ((0.5 * s * s) / L + 0.25 * s + (s > u * 1.7 ? 2.5 * (s - u) : 0)) * dt;
      const slowest = u * (1 - 0.5 * t.kicky);
      if (s < slowest || (urgent && s < u * 0.9) || (Math.abs(turning) > 0.7 && s < u)) {
        h.kick[i] = Math.min(t.burst, u * (1 + t.kicky * rng.range(0.15, 0.6)));
      }
    }
  } else {
    s += (u - s) * ease(dt, s > u ? 0.35 : 0.12 + 0.9 * Math.sqrt(L) * (urgent ? 0.3 : 1));
  }
  h.speed[i] = clamp(s, 0, t.burst);
}

/** Tail, fins and limbs. */
function animate(h: Herd, i: number, t: Traits, dt: number): void {
  const L = h.size[i];
  const s = h.speed[i];
  const mood = h.mood[i];
  const turning = Math.min(1, Math.abs(h.turn[i]) / t.turnCap);
  const base = Math.pow(0.05 / L, 0.3);
  let amplitude: number;
  let beat: number;
  let pectoral: number;

  if (t.footed && h.mode[i] !== Mode.swim) {
    const strides =
      t.style === "shrimp" ? 4 : t.style === "walker" ? 2.6 : t.style === "snail" ? 1 : 1.4;
    beat = (strides * s) / L + 0.4 * turning;
    amplitude = Math.min(1, s / (t.cruise * 0.6) + turning * 0.5);
    pectoral =
      mood === Mood.foraging || mood === Mood.feeding ? 0.85 : mood === Mood.displaying ? 1 : 0.1;
  } else if (h.hold[i] === 1 || h.wishSpeed[i] <= 0) {
    beat = 0.9 * base;
    amplitude = (mood === Mood.sleeping ? 0.02 : 0.06) + 0.22 * turning;
    pectoral = mood === Mood.sleeping ? 0.25 : 0.5 + 0.4 * t.sculling;
    if (mood === Mood.displaying) {
      beat = 3.2 * base;
      amplitude = 0.4;
      pectoral = 1;
    }
    if (h.mode[i] !== Mode.swim) pectoral *= 0.35;
  } else if (h.kick[i] > 0) {
    beat = 1.8 * base + (1.25 * h.kick[i]) / L;
    amplitude = 0.32 + 0.6 * Math.sqrt(h.kick[i] / t.burst);
    pectoral = 0.05;
  } else if (t.kicky > 0) {
    beat = 1.2 * base;
    amplitude = 0.05 + 0.2 * turning;
    pectoral = open < 0.6 || s > h.wishSpeed[i] * 1.7 ? 0.85 : 0.12 + 0.5 * t.sculling;
  } else {
    beat = 0.9 * base + (1.3 * s) / L;
    amplitude = 0.16 + 0.75 * Math.sqrt(s / t.burst) + 0.2 * turning;
    if (s < 2 * t.cruise) amplitude *= 1 - 0.6 * t.sculling;
    pectoral = Math.max(0.1, t.sculling * (1 - s / (3 * t.cruise)));
  }
  if (t.style === "weaver" && s > 0.2 * t.cruise) amplitude = Math.max(amplitude, 0.55);
  if (t.style === "shrimp" && h.mode[i] === Mode.swim) {
    beat = 6;
    amplitude = 0.85;
  }

  h.beat[i] += (Math.min(9, beat) - h.beat[i]) * ease(dt, 0.12);
  h.phase[i] = (h.phase[i] + h.beat[i] * TAU * dt) % (TAU * 64);
  h.amplitude[i] +=
    (Math.min(1, amplitude) - h.amplitude[i]) * ease(dt, amplitude > h.amplitude[i] ? 0.07 : 0.2);
  h.pectoral[i] += (pectoral - h.pectoral[i]) * ease(dt, 0.18);
  const curve = clamp(h.turn[i] / t.turnCap, -1, 1);
  h.bend[i] += (curve - h.bend[i]) * ease(dt, 0.08);
}

/** Free swimming. */
export function swim(
  h: Herd,
  i: number,
  t: Traits,
  f: Field,
  rng: Rng,
  urgent: boolean,
  dt: number,
): void {
  const k = i * 3;
  const L = h.size[i];
  want[0] = h.wish[k];
  want[1] = h.wish[k + 1];
  want[2] = h.wish[k + 2];
  open = 1;
  const holding = h.hold[i] === 1;
  // On the last stretch of a landing the glass is the destination, not an obstacle.
  const near =
    h.landing[i] === 1 &&
    length3(
      h.goal[k] - h.position[k],
      h.goal[k + 1] - h.position[k + 1],
      h.goal[k + 2] - h.position[k + 2],
    ) <
      1.6 * L + 0.02;
  if (!near) avoid(h, i, t, f, false);

  const across = length2(want[0], want[2]);
  const length = length2(across, want[1]) || 1;
  const error = across > 0.12 * length ? wrap(Math.atan2(want[2], want[0]) - h.yaw[i]) : 0;
  turnBody(h, i, t, error, urgent, dt);

  const mood = h.mood[i];
  let limit = t.pitchLimit;
  if (mood === Mood.breathing) limit = t.style === "hoverer" ? 0.75 : 1.15;
  else if (mood === Mood.feeding || mood === Mood.grazing) limit = Math.max(limit, 0.8);
  else if (urgent) limit = Math.max(limit, 0.7);
  const climb = holding
    ? t.restPitch
    : clamp(Math.atan2(want[1], Math.max(across, 0.2)), -limit, limit);
  const tiltCap = t.turnCap * (urgent ? 0.9 : 0.5);
  const tilt = clamp((climb - h.pitch[i]) * (holding ? 1.6 : 3.4), -tiltCap, tiltCap);
  h.tilt[i] += (tilt - h.tilt[i]) * ease(dt, 0.1);
  h.pitch[i] += h.tilt[i] * dt;
  const bank = t.lean * clamp(h.turn[i] / t.turnCap, -1, 1);
  h.roll[i] += (bank - h.roll[i]) * ease(dt, 0.2);
  pose(h, i);

  propel(
    h,
    i,
    t,
    rng,
    h.wishSpeed[i] * (urgent ? Math.max(0.6, open) : Math.max(0.3, open)),
    error,
    urgent,
    dt,
  );

  // Holding station on the fins, or letting the last push fade.
  let dx = 0;
  let dy = 0;
  let dz = 0;
  if (holding) {
    const reach = 0.35 * t.cruise + 0.12 * L;
    dx = clamp((h.goal[k] - h.position[k]) * 1.1, -reach, reach);
    dy = clamp((h.goal[k + 1] - h.position[k + 1]) * 1.1, -reach, reach);
    dz = clamp((h.goal[k + 2] - h.position[k + 2]) * 1.1, -reach, reach);
  }
  const fade = ease(dt, holding ? 0.45 : 0.25);
  h.drift[k] += (dx - h.drift[k]) * fade;
  h.drift[k + 1] += (dy - h.drift[k + 1]) * fade;
  h.drift[k + 2] += (dz - h.drift[k + 2]) * fade;

  const s = h.speed[i];
  h.position[k] += (h.forward[k] * s + h.drift[k] + h.current[k]) * dt;
  h.position[k + 1] += (h.forward[k + 1] * s + h.drift[k + 1] + h.current[k + 1]) * dt;
  h.position[k + 2] += (h.forward[k + 2] * s + h.drift[k + 2] + h.current[k + 2]) * dt;
  animate(h, i, t, dt);
}

/** Walking, resting or skimming along the substrate; sinks there first when it is still above it. */
export function walk(
  h: Herd,
  i: number,
  t: Traits,
  f: Field,
  rng: Rng,
  urgent: boolean,
  dt: number,
): void {
  const k = i * 3;
  const L = h.size[i];
  want[0] = h.wish[k];
  want[1] = 0;
  want[2] = h.wish[k + 2];
  avoid(h, i, t, f, true);
  let speed = h.wishSpeed[i] * Math.max(0.3, open);
  let error = length2(want[0], want[2]) > 0.05 ? wrap(Math.atan2(want[2], want[0]) - h.yaw[i]) : 0;
  let travel = 0;
  if (t.sidles) {
    // Crabs lead with whichever side is nearer to the way they want to go, and stop before swapping.
    const side = error > 0 ? 1 : -1;
    if (h.side[i] === 0) h.side[i] = side;
    if (h.side[i] !== side) {
      if (h.speed[i] < 0.25 * t.cruise) h.side[i] = side;
      else speed = 0;
    }
    travel = (h.side[i] * Math.PI) / 2;
    error = speed > 0 ? clamp(wrap(error - travel), -0.9, 0.9) : 0;
    h.turn[i] += (clamp(error * 2, -t.turnCap, t.turnCap) - h.turn[i]) * ease(dt, 0.15);
    h.yaw[i] = wrap(h.yaw[i] + h.turn[i] * dt);
  } else {
    turnBody(h, i, t, speed > 0 ? error : 0, urgent, dt);
  }
  propel(h, i, t, rng, speed, error, urgent, dt);

  const s = h.speed[i];
  const cos = Math.cos(h.yaw[i]);
  const sin = Math.sin(h.yaw[i]);
  h.drift[k] -= h.drift[k] * ease(dt, 0.25);
  h.drift[k + 2] -= h.drift[k + 2] * ease(dt, 0.25);
  h.position[k] += (Math.cos(h.yaw[i] + travel) * s + h.drift[k]) * dt;
  h.position[k + 2] += (Math.sin(h.yaw[i] + travel) * s + h.drift[k + 2]) * dt;

  const x = h.position[k];
  const z = h.position[k + 2];
  const a = 0.4 * L;
  const b = Math.max(0.01, t.side * L);
  const ahead = f.floor(x + cos * a, z + sin * a);
  const behind = f.floor(x - cos * a, z - sin * a);
  const right = f.floor(x - sin * b, z + cos * b);
  const left = f.floor(x + sin * b, z - cos * b);
  const rest =
    f.floor(x, z) +
    (t.footed ? 0 : t.belly * L) +
    (t.footed ? 0 : 0.1 * L * Math.min(1, s / t.cruise));
  const above = h.position[k + 1] - rest;
  const touch = clamp(1 - above / (0.8 * L), 0, 1);
  const nod =
    h.mood[i] === Mood.foraging && !t.footed
      ? -0.2
      : h.mood[i] === Mood.feeding && !t.footed
        ? -0.35
        : 0;
  const slope = Math.atan2(ahead - behind, 2 * a);
  const camber = Math.atan2(right - left, 2 * b);
  const settle = ease(dt, 0.16);
  const swing = t.turnCap * 0.7 * dt;
  h.pitch[i] += clamp(
    ((slope + nod) * touch - 0.12 * (1 - touch) - h.pitch[i]) * settle,
    -swing,
    swing,
  );
  h.roll[i] += clamp((-camber * touch - h.roll[i]) * settle, -swing, swing);
  h.tilt[i] = 0;
  pose(h, i);

  const sink = Math.max(0.045, 1.3 * t.cruise);
  h.drift[k + 1] +=
    (clamp(-above * 9, -sink, 0.2) - h.drift[k + 1]) * ease(dt, above > 0.3 * L ? 0.3 : 0.05);
  h.position[k + 1] += h.drift[k + 1] * dt;
  animate(h, i, t, dt);
}

/** Crawling on anything solid, any way up. */
export function cling(
  h: Herd,
  i: number,
  t: Traits,
  f: Field,
  rng: Rng,
  urgent: boolean,
  dt: number,
): void {
  const k = i * 3;
  const L = h.size[i];
  let fx = h.forward[k];
  let fy = h.forward[k + 1];
  let fz = h.forward[k + 2];
  let ux = h.up[k];
  let uy = h.up[k + 1];
  let uz = h.up[k + 2];

  let wx = h.wish[k];
  let wy = h.wish[k + 1];
  let wz = h.wish[k + 2];
  const gap = f.waterY - h.position[k + 1] - 0.62 * L;
  if (gap < 0.7 * L)
    wy -= (1 - Math.max(0, gap) / (0.7 * L)) * (h.mood[i] === Mood.breathing ? 0 : 1.6);
  const lift = wx * ux + wy * uy + wz * uz;
  wx -= ux * lift;
  wy -= uy * lift;
  wz -= uz * lift;
  const facing = fx * wx + fy * wy + fz * wz;
  // Positive when the wish lies to the right, the same sense as yaw.
  const rightward = -(
    (fy * wz - fz * wy) * ux +
    (fz * wx - fx * wz) * uy +
    (fx * wy - fy * wx) * uz
  );
  const aimed = facing * facing + rightward * rightward > 0.0025;
  const error = aimed && h.wishSpeed[i] > 0 ? Math.atan2(rightward, facing) : 0;
  const cap =
    Math.min(t.turnCap, t.turnCap * 0.25 + h.speed[i] / (0.35 * L)) * (urgent ? ESCAPE_TURN : 1);
  h.turn[i] += (clamp(error * 2.5, -cap, cap) - h.turn[i]) * ease(dt, 0.14);
  const angle = -h.turn[i] * dt;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const lx = uy * fz - uz * fy;
  const ly = uz * fx - ux * fz;
  const lz = ux * fy - uy * fx;
  fx = fx * cos + lx * sin;
  fy = fy * cos + ly * sin;
  fz = fz * cos + lz * sin;

  open = 1;
  propel(h, i, t, rng, h.wishSpeed[i], 0, urgent, dt);
  const s = h.speed[i];
  let x = h.position[k] + fx * s * dt;
  let y = h.position[k + 1] + fy * s * dt;
  let z = h.position[k + 2] + fz * s * dt;
  const hit = f.surface(x, y, z, 0.5 * L);
  const close = (0.4 * t.cruise + 0.3 * L + s + 0.01) * dt;
  const step = clamp(hit.distance - (t.footed ? 0 : t.belly * L), -close, close);
  x -= hit.nx * step;
  y -= hit.ny * step;
  z -= hit.nz * step;
  h.position[k] = x;
  h.position[k + 1] = y;
  h.position[k + 2] = z;

  const settle = ease(dt, t.style === "snail" ? 0.35 : 0.16);
  ux += (hit.nx - ux) * settle;
  uy += (hit.ny - uy) * settle;
  uz += (hit.nz - uz) * settle;
  let len = Math.sqrt(ux * ux + uy * uy + uz * uz);
  if (len < 0.05) {
    // Exactly upside down: tip over sideways instead of dividing by nothing.
    ux = lx;
    uy = ly;
    uz = lz;
    len = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
  }
  ux /= len;
  uy /= len;
  uz /= len;
  const slip = fx * ux + fy * uy + fz * uz;
  fx -= ux * slip;
  fy -= uy * slip;
  fz -= uz * slip;
  len = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
  h.forward[k] = fx / len;
  h.forward[k + 1] = fy / len;
  h.forward[k + 2] = fz / len;
  h.up[k] = ux;
  h.up[k + 1] = uy;
  h.up[k + 2] = uz;
  h.drift[k] = h.drift[k + 1] = h.drift[k + 2] = 0;
  animate(h, i, t, dt);
}

/**
 * The hard guarantee behind the soft steering: the whole body, treated as an ellipsoid with its real
 * proportions, stays inside the glass, above the substrate, below the surface and out of the rocks.
 * Corrections follow the smooth change of the pose, so they read as brushing past, not as jumps.
 */
export function contain(h: Herd, i: number, t: Traits, f: Field, dt: number): void {
  const k = i * 3;
  const L = h.size[i];
  const fx = h.forward[k];
  const fy = h.forward[k + 1];
  const fz = h.forward[k + 2];
  const ux = h.up[k];
  const uy = h.up[k + 1];
  const uz = h.up[k + 2];
  const rx = fy * uz - fz * uy;
  const ry = fz * ux - fx * uz;
  const rz = fx * uy - fy * ux;
  const a = 0.5 * L;
  const top = t.top * L;
  const belly = t.belly * L;
  const c = t.side * L;
  const offset = t.footed ? top : 0;
  const clinging = h.mode[i] === Mode.cling;
  let x = h.position[k];
  let y = h.position[k + 1];
  let z = h.position[k + 2];

  if (!clinging && f.rockCount) {
    const n = f.gather(x, y, z, a + 0.01);
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (let j = 0; j < n; j++) {
      const o = f.near[j] * 4;
      const r = f.rocks[o + 3];
      let worst = 0;
      let wx = 0;
      let wy = 0;
      let wz = 0;
      for (let part = -1; part <= 1; part++) {
        const at = part * 0.4 * L;
        const dx = x + ux * offset + fx * at - f.rocks[o];
        const dy = y + uy * offset + fy * at - f.rocks[o + 1];
        const dz = z + uz * offset + fz * at - f.rocks[o + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
        if (d > r + top + c) continue;
        const across = (dx * rx + dy * ry + dz * rz) / d;
        const along = (dx * ux + dy * uy + dz * uz) / d;
        // Resting on a rock the belly faces it; passing under one, the back does.
        const tall = along > 0 ? belly : top;
        // The outer probes sit 40% of a length from the centre. Include the
        // last 10% when meeting a rock head-on, where both other projections vanish.
        const end = Math.min(0, (dx * fx + dy * fy + dz * fz) * part) * ((0.1 * L) / d);
        const thick = Math.sqrt(
          (across * across * c * c + along * along * tall * tall) * (part ? 0.36 : 1) + end * end,
        );
        const deep = r + thick - d;
        if (deep > worst) {
          worst = deep;
          wx = dx / d;
          wy = dy / d;
          wz = dz / d;
        }
      }
      mx += wx * worst;
      my += wy * worst;
      mz += wz * worst;
    }
    const pushed = Math.sqrt(mx * mx + my * my + mz * mz);
    if (pushed > 0) {
      if (h.mode[i] === Mode.ground && my < 0) {
        // The floor blocks a downward correction. Slide sideways under an
        // overhang, but let bottom dwellers rise to pass over a low rock.
        const level = length2(mx, mz);
        mx = level > 1e-6 ? (mx / level) * pushed : rx * pushed;
        mz = level > 1e-6 ? (mz / level) * pushed : rz * pushed;
        my = 0;
      }
      const moving = h.speed[i] + length3(h.drift[k], h.drift[k + 1], h.drift[k + 2]);
      // A brush is eased out gently; anything deeper is not allowed to last. Animals taking off from
      // or landing on the rock are meant to touch it.
      const firm = h.mood[i] === Mood.swimming ? 0 : Math.min(1, pushed / (0.5 * (c + belly)));
      const scale = Math.min(
        ease(dt, 0.045 - 0.035 * firm),
        ((0.12 + 0.3 * firm + 1.3 * moving) * dt) / pushed,
      );
      x += mx * scale;
      y += my * scale;
      z += mz * scale;
      if (mx * fx + my * fy + mz * fz < 0) h.speed[i] *= 1 - ease(dt, 0.08);
    }
  }

  const skin = clinging ? 0.0002 : 0.002;
  const spanX = a * a * fx * fx + c * c * rx * rx;
  const spanZ = a * a * fz * fz + c * c * rz * rz;
  const eastX = (ux > 0 ? top : belly) * ux;
  const westX = (ux > 0 ? belly : top) * ux;
  const nearZ = (uz > 0 ? top : belly) * uz;
  const farZ = (uz > 0 ? belly : top) * uz;
  const overEast = x + ux * offset + Math.sqrt(spanX + eastX * eastX) - (f.halfLength - skin);
  const overWest = -(x + ux * offset) + Math.sqrt(spanX + westX * westX) - (f.halfLength - skin);
  if (overEast > 0 && overWest > 0) x = -ux * offset;
  else if (overEast > 0) x -= overEast;
  else if (overWest > 0) x += overWest;
  const overNear = z + uz * offset + Math.sqrt(spanZ + nearZ * nearZ) - (f.halfWidth - skin);
  const overFar = -(z + uz * offset) + Math.sqrt(spanZ + farZ * farZ) - (f.halfWidth - skin);
  if (overNear > 0 && overFar > 0) z = -uz * offset;
  else if (overNear > 0) z -= overNear;
  else if (overFar > 0) z += overFar;
  if (
    (overEast > 0 && fx > 0.3) ||
    (overWest > 0 && fx < -0.3) ||
    (overNear > 0 && fz > 0.3) ||
    (overFar > 0 && fz < -0.3)
  ) {
    h.speed[i] *= 1 - ease(dt, 0.2);
  }

  const cx = x + ux * offset;
  const cy = y + uy * offset;
  const cz = z + uz * offset;
  const under = Math.sqrt(belly * belly * uy * uy + c * c * ry * ry);
  let lift = f.floor(cx, cz) + under - cy;
  lift = Math.max(
    lift,
    f.floor(cx + fx * 0.85 * a, cz + fz * 0.85 * a) + under * 0.4 - (cy + fy * 0.85 * a),
  );
  lift = Math.max(
    lift,
    f.floor(cx - fx * 0.85 * a, cz - fz * 0.85 * a) + under * 0.4 - (cy - fy * 0.85 * a),
  );
  if (lift > 0) y += Math.min(lift, (0.6 + h.speed[i]) * dt);

  const over = Math.sqrt(a * a * fy * fy + top * top * uy * uy + c * c * ry * ry);
  const breach = y + uy * offset + over - (f.waterY - 0.001);
  if (breach > 0) {
    y -= breach;
    if (lift > -breach) {
      // Too shallow here for this body: slide towards deeper water.
      const gx = f.floor(cx + 0.02, cz) - f.floor(cx - 0.02, cz);
      const gz = f.floor(cx, cz + 0.02) - f.floor(cx, cz - 0.02);
      const g = length2(gx, gz) || 1;
      x -= (gx / g) * 0.05 * dt;
      z -= (gz / g) * 0.05 * dt;
    }
  }
  h.position[k] = x;
  h.position[k + 1] = y;
  h.position[k + 2] = z;
}
