import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import type { CameraMode, View } from "../api";
import { STAND_HEIGHT } from "../world/stand";
import type { Dims } from "../world/tank";

const { clamp, damp, lerp } = MathUtils;
const UP = new Vector3(0, 1, 0);

export interface Subject {
  position: Vector3;
  forward: Vector3;
  size: number;
}
interface Shot {
  inside: boolean;
  from: [number, number, number];
  to: [number, number, number];
  lookFrom: [number, number, number];
  lookTo: [number, number, number];
  fov: number;
}

/** Unit positions: inside shots are fractions of the half length, water height and half width; outside shots add metres in front of the glass. */
const SHOTS: Shot[] = [
  {
    inside: false,
    from: [-0.5, 0.62, 0.95],
    to: [0.35, 0.55, 0.8],
    lookFrom: [-0.1, 0.45, 0],
    lookTo: [0.12, 0.45, 0],
    fov: 30,
  },
  {
    inside: true,
    from: [-0.82, 0.38, 0.62],
    to: [-0.2, 0.5, 0.72],
    lookFrom: [0.2, 0.42, -0.35],
    lookTo: [0.7, 0.45, -0.2],
    fov: 58,
  },
  {
    inside: false,
    from: [0.55, 0.3, 0.34],
    to: [0.1, 0.42, 0.3],
    lookFrom: [0.35, 0.3, -0.1],
    lookTo: [-0.05, 0.36, -0.1],
    fov: 34,
  },
  {
    inside: true,
    from: [0.75, 0.22, 0.6],
    to: [0.1, 0.3, 0.8],
    lookFrom: [0.1, 0.72, -0.2],
    lookTo: [-0.3, 0.6, -0.3],
    fov: 64,
  },
  {
    inside: false,
    from: [-0.7, 1.35, 0.6],
    to: [0.1, 1.5, 0.72],
    lookFrom: [-0.1, 0.6, 0],
    lookTo: [0.05, 0.55, 0],
    fov: 34,
  },
  {
    inside: true,
    from: [0.0, 0.16, 0.78],
    to: [0.45, 0.26, 0.55],
    lookFrom: [-0.3, 0.3, -0.5],
    lookTo: [0.1, 0.42, -0.6],
    fov: 60,
  },
];
const SHOT_SECONDS = 17;
const LOOKOUT_SECONDS = 1;
/** A side that the person turned to is kept for this long. */
const OWN_VIEW_SECONDS = 12;
/** The farthest the eye can stand back, m. The walls are behind it, so a longer tank needs a wider lens. */
const BACK = 3.1;
/** Room for the lamp over the rim, m. One that hangs higher runs out of the picture, so that the tank stays large. */
const LAMP = 0.1;
/** The view starts a little from the side. */
const TURN = 0.16;
/** In the water, a leaf nearer to the eye than this thins out, m. */
const NEAR_LEAF = 0.07;
/** From one view to another, s. */
const TRAVEL = 0.85;
/** Leaves now slowly, arrives slower. */
const ease = (x: number) => 1 - (1 - x * x * (3 - 2 * x)) ** 1.5;

/** Where the eye is around the tank, and which part of the window it has. */
interface Place {
  yaw: number;
  pitch: number;
  dist: number;
  target: Vector3;
  /** Px that something covers at the top, right, bottom and left. */
  edges: [number, number, number, number];
  /** Half the angle of the lens over the free height, as its tangent. */
  lens: number;
}

/** All ways of looking at the tank: around it, swimming in it, following an animal, or drifting on its own. */
export class Rig {
  readonly camera = new PerspectiveCamera(30, 1, 0.03, 60);
  mode: CameraMode = "orbit";
  /** 0 black .. 1 clear, for dips between views. */
  fade = 0;
  focus = 1.2;
  /** Furniture and leaves nearer to the eye than this are in the way, m. Always well short of the tank. */
  clear = 0;
  /** In the water: leaves, wood and stone nearer to the eye than this thin out, m. Short of a followed animal. */
  veil = 0;
  still = false;
  readonly keys = new Set<string>();
  private pending: CameraMode | null = null;
  private dims: Dims = { L: 0.9, W: 0.45, H: 0.45, water: 0.42, glass: 0.01 };
  private yaw = TURN;
  private pitch = 0.1;
  private dist = 1.6;
  private lens = 0.27;
  private edges: Place["edges"] = [0, 0, 0, 0];
  private gYaw = TURN;
  private gPitch = 0.1;
  private gDist = 1.6;
  private gEdges: Place["edges"] = [0, 0, 0, 0];
  private target = new Vector3();
  private gTarget = new Vector3();
  private show: View["show"] = "tank";
  /** Height of the water line in the window, and what is covered at its foot, px. */
  private line = 0;
  private foot = 0;
  /** Where the way to another view began, and how far it is, 0 to 1. */
  private from: Place | null = null;
  private way = 1;
  /** How somebody has turned the tank, for the way back from another view. */
  private own: Pick<Place, "yaw" | "pitch" | "dist" | "target"> | null = null;
  private look = new Vector3();
  private pos = new Vector3(0, 0.2, 0.1);
  private vel = new Vector3();
  private dYaw = 0;
  private dPitch = 0;
  private gdYaw = 0;
  private gdPitch = 0;
  private fYaw = 0.35;
  private fPitch = 0.12;
  private fZoom = 1;
  private gfYaw = 0.35;
  private gfPitch = 0.12;
  private gfZoom = 1;
  /** Seconds until the view of the followed animal is judged again. */
  private lookout = 0;
  private shot = 0;
  private shotTime = 0;
  private size: [number, number] = [1600, 900];
  private a = new Vector3();
  private b = new Vector3();
  private touched = false;
  /** Set while following. */
  subject: (() => Subject | null) | null = null;
  floor: (x: number, z: number) => number = () => 0;
  solids: Float32Array = new Float32Array(0);
  /** Planted volumes (x, y, z, r): nothing to bump into, but they hide what is behind them. */
  leaves: Float32Array = new Float32Array(0);
  /** Where a swimmer is taken because something was put where they are. */
  private wayOut: Vector3 | null = null;

  /** Tells the camera what stands in the tank now. Somebody who swims there does not end up in the middle of a plant. */
  setThings(solids: Float32Array, leaves: Float32Array) {
    this.solids = solids;
    this.leaves = leaves;
    if (this.mode === "dive" && this.covered(this.pos) > 0) {
      this.wayOut = this.open(this.pos);
      if (this.still) this.pos.copy(this.wayOut);
    }
  }

  /** How deep a point is in leaves: 0 in open water. */
  private covered({ x, y, z }: Vector3): number {
    const s = this.leaves;
    let deep = 0;
    for (let i = 0; i < s.length; i += 4) {
      const r = s[i + 3] + 0.02,
        gap = Math.hypot(s[i] - x, s[i + 1] - y, s[i + 2] - z);
      if (gap < r) deep += 1 - gap / r;
    }
    return deep;
  }

  /** The nearest place with the fewest leaves around the eye, as it is or right behind the front glass. */
  private open(from: Vector3): Vector3 {
    const { L, W } = this.dims,
      at = new Vector3(),
      out = from.clone();
    let least = Infinity;
    for (let n = 0; n <= 20; n++)
      for (const z of [from.z, W / 2 - 0.05]) {
        this.keep(at.set((n / 20 - 0.5) * L, from.y, z), 0.03);
        const cost = this.covered(at) * 4 + at.distanceTo(from);
        if (cost >= least) continue;
        least = cost;
        out.copy(at);
      }
    return out;
  }

  setTank(d: Dims) {
    const p = this.dims,
      first = !this.placed;
    if (!first && p.L === d.L && p.W === d.W && p.H === d.H && p.water === d.water) {
      this.dims = d;
      return;
    }
    this.placed = true;
    this.refit(() => {
      this.dims = d;
    });
    if (first || !this.touched) this.home();
    this.gTarget.set(0, this.centre(), 0);
  }
  private placed = false;

  /** Lowest and highest point that has to be seen, m. */
  private reach(): [number, number] {
    const { H, water } = this.dims,
      top = H + LAMP;
    if (this.show === "stand") return [-STAND_HEIGHT - 0.06, top + 0.05];
    if (this.show === "room") return [-STAND_HEIGHT * 0.55, top + 0.3];
    const middle = water * 0.46,
      half = H * 0.5 + 0.08 + LAMP / 2;
    return [middle - half, middle + half];
  }

  /** Height the camera looks at: the middle of the tank and its lamp, or the water line from just under it. */
  private centre() {
    if (this.show === "surface") return this.dims.water - 0.012;
    const [low, high] = this.reach();
    return (low + high) / 2;
  }

  /** Shape of the free part of the window. */
  private get aspect() {
    const [w, h] = this.size,
      [top, right, bottom, left] = this.gEdges;
    return Math.max(80, w - left - right) / Math.max(80, h - top - bottom);
  }

  private get baseFov() {
    // Close by, a long lens keeps the lamp and what hangs on the wall high over the water.
    if (this.show === "surface") return this.size[0] < this.size[1] ? 22 : 30;
    return this.aspect < 0.8 ? 58 : this.aspect < 1.2 ? 38 : 30;
  }

  /** Where the nearest corner of a tank of this length is in the first view: how far to the side, and how much nearer than the middle. */
  private corner(length: number): [side: number, near: number] {
    const x = length / 2,
      z = this.dims.W / 2,
      sin = Math.sin(TURN),
      cos = Math.cos(TURN);
    return [x * cos - z * sin, x * sin + z * cos];
  }

  /** Distance that shows this much of the length, and the whole height, with some room around it. */
  private span(length: number): number {
    const t = Math.tan(MathUtils.degToRad(this.baseFov) / 2),
      [low, high] = this.reach(),
      [side, near] = this.corner(length);
    return Math.max(
      (high - low) / 2 / t + this.dims.W / 2,
      (side + 0.09) / (t * this.aspect) + near,
    );
  }

  /** Distance the view starts from. */
  private fit(): number {
    const { L, W, water } = this.dims,
      [w, h] = this.size;
    if (this.show === "surface") {
      // The water reaches from one side of the window to the other, or at least down to its foot.
      const scale = Math.max(w / (L * 0.97), (h - this.line - this.foot) / water);
      return this.line / (Math.tan(MathUtils.degToRad(this.baseFov) / 2) * scale) + W / 2;
    }
    // On an upright phone the whole length would make the fish tiny, so its ends run out of the picture.
    return Math.max(0.6, this.span(this.aspect < 0.8 ? L * 0.74 : L));
  }

  /** Zoomed out fully, every tank is seen from end to end. */
  private farthest(): number {
    return Math.max(BACK, this.span(this.dims.L));
  }

  /** How many px a metre has in the view of the water line, this far from the middle of the tank to the viewer. */
  perMetre(z: number): number {
    return this.line / (Math.tan(MathUtils.degToRad(this.baseFov) / 2) * (this.fit() - z));
  }

  /** Aims for the first look at what is shown. */
  private aim() {
    const level = this.show === "surface";
    this.gYaw = level ? 0 : TURN;
    this.gPitch = level ? 0 : 0.09;
    this.gDist = this.fit();
    this.gTarget.set(0, this.centre(), 0);
  }

  /** Is where it was going. */
  private arrive() {
    this.from = null;
    this.way = 1;
    this.yaw = this.gYaw;
    this.pitch = this.gPitch;
    this.dist = this.gDist;
    this.lens = this.goalLens();
    this.target.copy(this.gTarget);
    this.edges = [...this.gEdges];
  }

  home() {
    this.aim();
    this.arrive();
    if (!this.still) this.dist = this.gDist * 1.12;
  }

  /** Changes something that the distance depends on, and keeps how near somebody has gone. */
  private refit(change: () => void) {
    const before = this.fit();
    change();
    if (this.touched) this.gDist = clamp((this.gDist * this.fit()) / before, 0, this.farthest());
    else this.gDist = this.fit();
  }

  resize(width: number, height: number) {
    const [w, h] = this.size;
    if (w === width && h === height) return;
    this.refit(() => {
      this.size = [width, height];
      if (this.show === "surface") this.gEdges = this.level();
    });
    if (!this.from) this.arrive();
  }

  /** Puts the height of the eye, which is that of the water, on its line. */
  private level = (line = this.line): Place["edges"] => [0, 0, this.size[1] - line * 2, 0];

  setView({ show, covered = {}, line = 0 }: View) {
    const { top = 0, right = 0, bottom = 0, left = 0 } = covered,
      edges =
        show === "surface" ? this.level(line) : ([top, right, bottom, left] as Place["edges"]),
      foot = show === "surface" ? bottom : 0,
      same = show === this.show;
    if (
      same &&
      line === this.line &&
      foot === this.foot &&
      edges.every((px, i) => px === this.gEdges[i])
    )
      return;
    const { yaw, pitch, dist, lens } = this;
    this.from = { yaw, pitch, dist, lens, target: this.target.clone(), edges: [...this.edges] };
    this.way = 0;
    const apply = () => {
      this.show = show;
      this.line = line;
      this.foot = foot;
      this.gEdges = edges;
    };
    if (same) this.refit(apply);
    else {
      if (this.show === "tank" && this.touched)
        this.own = {
          yaw: this.gYaw,
          pitch: this.gPitch,
          dist: this.gDist / this.fit(),
          target: this.gTarget.clone(),
        };
      apply();
      this.aim();
      this.touched = show === "tank" && this.own !== null;
      if (show === "tank" && this.own) {
        this.gYaw = this.own.yaw;
        this.gPitch = this.own.pitch;
        this.gDist = clamp(this.own.dist * this.fit(), 0, this.farthest());
        this.gTarget.copy(this.own.target);
        this.own = null;
      }
    }
    if (this.still || !this.placed) this.arrive();
  }

  /** Beyond the wall the lens opens instead, until the nearest corner is as small as it would be from there. */
  private goalLens(): number {
    const t = Math.tan(MathUtils.degToRad(this.baseFov) / 2);
    if (this.gDist <= BACK) return t;
    const [, nearest] = this.corner(this.dims.L);
    return (t * (this.gDist - nearest)) / (BACK - nearest);
  }

  set(mode: CameraMode) {
    if (mode === this.mode && !this.pending) return;
    if (this.still) {
      this.enter(mode);
      this.fade = 1;
    } else this.pending = mode;
  }

  private enter(mode: CameraMode) {
    const d = this.dims,
      was = this.mode;
    this.mode = mode;
    this.pending = null;
    if (mode === "dive") {
      this.pos.copy(this.open(this.pos.set(0, d.water * 0.42, d.W / 2 - 0.05)));
      this.wayOut = null;
      this.vel.set(0, 0, -0.02);
      this.dYaw = this.gdYaw = 0;
      this.dPitch = this.gdPitch = 0.02;
      if (was === "follow") {
        this.pos.copy(this.camera.position);
        this.keep(this.pos, 0.03);
      }
    }
    if (mode === "drift") {
      this.shot = 0;
      this.shotTime = 0;
    }
    if (mode === "follow") {
      const s = this.subject?.();
      if (s) {
        this.look.copy(s.position);
        this.followGoal(s, this.pos);
      }
    }
  }

  drag(dx: number, dy: number, pan: boolean) {
    this.touched = true;
    if (this.mode === "orbit") {
      if (pan) {
        const k = this.dist * 0.0009,
          r = this.a.setFromMatrixColumn(this.camera.matrixWorld, 0);
        this.gTarget.addScaledVector(r, -dx * k);
        this.gTarget.y += dy * k;
        const { L, W, H } = this.dims;
        this.gTarget.set(
          clamp(this.gTarget.x, -L / 2, L / 2),
          clamp(this.gTarget.y, 0, H),
          clamp(this.gTarget.z, -W / 2, W / 2),
        );
      } else {
        this.gYaw = clamp(this.gYaw - dx * 0.0042, -1.2, 1.2);
        this.gPitch = clamp(this.gPitch + dy * 0.0036, -0.2, 1.12);
      }
    } else if (this.mode === "dive") {
      this.gdYaw += dx * 0.0034;
      this.gdPitch = clamp(this.gdPitch + dy * 0.003, -1.35, 1.35);
    } else if (this.mode === "follow") {
      this.gfYaw -= dx * 0.005;
      this.gfPitch = clamp(this.gfPitch + dy * 0.004, -0.6, 0.9);
      this.lookout = OWN_VIEW_SECONDS;
    }
  }

  zoom(f: number) {
    this.touched = true;
    if (this.mode === "orbit")
      this.gDist = clamp(this.gDist * f, this.dims.W / 2 + 0.12, this.farthest());
    else if (this.mode === "follow") this.gfZoom = clamp(this.gfZoom * f, 0.45, 2.6);
    else if (this.mode === "dive")
      this.vel.addScaledVector(
        this.a.copy(this.look).normalize(),
        clamp((1 - f) * 0.9, -0.25, 0.25),
      );
  }

  /** The eye is in the water. */
  get wet(): boolean {
    const { L, W, water } = this.dims,
      { x, y, z } = this.camera.position;
    return Math.abs(x) < L / 2 && Math.abs(z) < W / 2 && y < water;
  }

  /** Keeps a point in the water, off the glass, the bed and the rocks. */
  private keep(p: Vector3, m: number) {
    const { L, W, water } = this.dims;
    p.x = clamp(p.x, -L / 2 + m, L / 2 - m);
    p.z = clamp(p.z, -W / 2 + m, W / 2 - m);
    const s = this.solids;
    for (let i = 0; i < s.length; i += 4) {
      const dx = p.x - s[i],
        dy = p.y - s[i + 1],
        dz = p.z - s[i + 2],
        r = s[i + 3] + m * 0.7,
        q = dx * dx + dy * dy + dz * dz;
      if (q < r * r && q > 1e-8) {
        const k = r / Math.sqrt(q);
        p.set(s[i] + dx * k, s[i + 1] + dy * k, s[i + 2] + dz * k);
      }
    }
    p.x = clamp(p.x, -L / 2 + m, L / 2 - m);
    p.z = clamp(p.z, -W / 2 + m, W / 2 - m);
    p.y = clamp(p.y, this.floor(p.x, p.z) + m * 0.8, water - m * 0.6);
  }

  /** How much stands between the lens and the followed animal from this side. The front of the tank is best when free. */
  private hiddenFrom({ position, size }: Subject, yaw: number, pitch: number): number {
    const { x, y, z } = position,
      far = (0.07 + size * 3.4) * this.gfZoom,
      eye = this.b
        .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
        .multiplyScalar(far)
        .add(position);
    this.keep(eye, 0.028);
    const dx = eye.x - x,
      dy = eye.y - y,
      dz = eye.z - z,
      len = Math.hypot(dx, dy, dz) || 1;
    let hidden = Math.abs(yaw) * 0.08 + Math.abs(pitch) * 0.12 + Math.max(0, 0.1 - len) * 6;
    for (const [set, weight] of [
      [this.solids, 1.5],
      [this.leaves, 1],
    ] as const)
      for (let i = 0; i < set.length; i += 4) {
        const ox = set[i] - x,
          oy = set[i + 1] - y,
          oz = set[i + 2] - z,
          t = clamp((ox * dx + oy * dy + oz * dz) / (len * len), 0.12, 1),
          gap = Math.hypot(ox - dx * t, oy - dy * t, oz - dz * t);
        if (gap < set[i + 3]) hidden += weight * (1 - gap / set[i + 3]);
      }
    return hidden;
  }

  /** The side from which an animal is seen best, and how much is in the way even then. */
  bestSide(s: Subject): { yaw: number; pitch: number; hidden: number } {
    let best = { yaw: 0, pitch: 0, hidden: Infinity };
    for (const yaw of [0.35, -0.35, 0.8, -0.8, 1.3, -1.3])
      for (const pitch of [0.12, 0.42]) {
        const hidden = this.hiddenFrom(s, yaw, pitch);
        if (hidden < best.hidden) best = { yaw, pitch, hidden };
      }
    return best;
  }

  /** Turns to the best side of the followed animal, if that is better by `gain`. */
  seek(gain = 0) {
    const s = this.subject?.();
    if (!s) return;
    const { yaw, pitch, hidden } = this.bestSide(s);
    if (this.mode !== "follow" || hidden < this.hiddenFrom(s, this.gfYaw, this.gfPitch) - gain) {
      this.gfYaw = yaw;
      this.gfPitch = pitch;
    }
    if (this.mode !== "follow") {
      this.fYaw = this.gfYaw;
      this.fPitch = this.gfPitch;
    }
  }

  private followGoal(s: Subject, out: Vector3) {
    const far = (0.07 + s.size * 3.4) * this.fZoom,
      c = Math.cos(this.fPitch);
    out.set(
      s.position.x + Math.sin(this.fYaw) * c * far,
      s.position.y + Math.sin(this.fPitch) * far,
      s.position.z + Math.cos(this.fYaw) * c * far,
    );
    this.keep(out, 0.028);
  }

  update(dt: number, flow: (x: number, y: number, z: number, out: Float32Array) => void) {
    const cam = this.camera,
      { L, W, water } = this.dims;
    if (this.pending) {
      this.fade = Math.max(0, this.fade - dt * 4.5);
      if (this.fade === 0) this.enter(this.pending);
    } else this.fade = Math.min(1, this.fade + dt * (this.mode === "drift" ? 0.9 : 2.2));
    let fov = 30,
      near = 0.03;
    this.clear = this.veil = 0;

    if (this.mode === "orbit") {
      const lens = this.goalLens(),
        from = this.from;
      if (from) {
        this.way = Math.min(1, this.way + dt / TRAVEL);
        const k = ease(this.way);
        this.yaw = lerp(from.yaw, this.gYaw, k);
        this.pitch = lerp(from.pitch, this.gPitch, k);
        this.dist = lerp(from.dist, this.gDist, k);
        this.lens = lerp(from.lens, lens, k);
        this.target.lerpVectors(from.target, this.gTarget, k);
        this.edges.forEach((_, i) => {
          this.edges[i] = lerp(from.edges[i], this.gEdges[i], k);
        });
        if (this.way === 1) this.from = null;
      } else {
        this.yaw = damp(this.yaw, this.gYaw, 7, dt);
        this.pitch = damp(this.pitch, this.gPitch, 7, dt);
        this.dist = damp(this.dist, this.gDist, 4.5, dt);
        this.lens = damp(this.lens, lens, 4.5, dt);
        this.target.set(
          damp(this.target.x, this.gTarget.x, 7, dt),
          damp(this.target.y, this.gTarget.y, 7, dt),
          damp(this.target.z, this.gTarget.z, 7, dt),
        );
      }
      const c = Math.cos(this.pitch),
        eye = Math.min(this.dist, BACK);
      fov = MathUtils.radToDeg(Math.atan(this.lens)) * 2;
      cam.position.set(
        this.target.x + Math.sin(this.yaw) * c * eye,
        this.target.y + Math.sin(this.pitch) * eye,
        this.target.z + Math.cos(this.yaw) * c * eye,
      );
      // Never let the lens touch the glass from outside.
      if (Math.abs(cam.position.x) < L / 2 + 0.05) {
        const above = MathUtils.smoothstep(cam.position.y, this.dims.H + 0.02, this.dims.H + 0.14);
        cam.position.z = Math.max(cam.position.z, lerp(W / 2 + 0.05, cam.position.z, above));
      }
      cam.lookAt(this.target);
      this.focus = Math.max(0.12, eye - W * 0.12);
      const { x, y, z } = cam.position;
      this.clear =
        0.7 *
        Math.hypot(
          Math.max(0, Math.abs(x) - L / 2),
          Math.max(0, y - this.dims.H),
          Math.max(0, Math.abs(z) - W / 2),
        );
    } else if (this.mode === "dive") {
      this.dYaw = damp(this.dYaw, this.gdYaw, 9, dt);
      this.dPitch = damp(this.dPitch, this.gdPitch, 9, dt);
      const c = Math.cos(this.dPitch);
      this.look.set(Math.sin(this.dYaw) * c, Math.sin(this.dPitch), -Math.cos(this.dYaw) * c);
      const side = this.a.crossVectors(this.look, UP).normalize(),
        g = this.b.set(0, 0, 0),
        key = (...n: string[]) => (n.some((x) => this.keys.has(x)) ? 1 : 0);
      g.addScaledVector(
        this.look,
        key("KeyW", "ArrowUp") - key("KeyS", "ArrowDown"),
      ).addScaledVector(side, key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft"));
      g.y += key("KeyE", "Space") - key("KeyQ", "KeyC");
      this.vel
        .addScaledVector(g, dt * 0.5 * (key("ShiftLeft", "ShiftRight") ? 2 : 1))
        .multiplyScalar(Math.exp(-dt * 2.6));
      flow(this.pos.x, this.pos.y, this.pos.z, this.f);
      this.pos.addScaledVector(this.vel, dt);
      this.pos.x += this.f[0] * dt * 0.12;
      this.pos.y += this.f[1] * dt * 0.12;
      this.pos.z += this.f[2] * dt * 0.12;
      if (this.wayOut) {
        this.pos.lerp(this.wayOut, 1 - Math.exp(-dt * 3));
        if (this.keys.size > 0 || this.pos.distanceTo(this.wayOut) < 0.005) this.wayOut = null;
      }
      this.keep(this.pos, 0.03);
      this.veil = NEAR_LEAF;
      cam.position.copy(this.pos);
      cam.lookAt(this.a.copy(this.pos).add(this.look));
      fov = 62;
      near = 0.006;
      this.focus = damp(this.focus, 0.26, 3, dt);
    } else if (this.mode === "follow") {
      const s = this.subject?.();
      // The animal swims behind plants and wood, so now and then another side shows it better.
      if ((this.lookout -= dt) <= 0) {
        this.lookout = LOOKOUT_SECONDS;
        this.seek(0.35);
      }
      this.fYaw = damp(this.fYaw, this.gfYaw, 6, dt);
      this.fPitch = damp(this.fPitch, this.gfPitch, 6, dt);
      this.fZoom = damp(this.fZoom, this.gfZoom, 5, dt);
      if (s) {
        this.followGoal(s, this.a);
        this.pos.set(
          damp(this.pos.x, this.a.x, 1.7, dt),
          damp(this.pos.y, this.a.y, 1.7, dt),
          damp(this.pos.z, this.a.z, 1.7, dt),
        );
        this.keep(this.pos, 0.022);
        this.look.set(
          damp(this.look.x, s.position.x, 5, dt),
          damp(this.look.y, s.position.y, 5, dt),
          damp(this.look.z, s.position.z, 5, dt),
        );
        cam.position.copy(this.pos);
        cam.lookAt(this.look);
        const away = this.pos.distanceTo(s.position);
        this.focus = damp(this.focus, away, 6, dt);
        this.veil = Math.max(0, away - s.size * 0.6);
      }
      fov = 46;
      near = 0.006;
    } else {
      this.shotTime += dt;
      if (this.shotTime > SHOT_SECONDS) {
        this.shotTime = 0;
        this.shot = (this.shot + 1) % SHOTS.length;
        this.fade = 0;
      }
      const left = SHOT_SECONDS - this.shotTime;
      if (left < 1.1) this.fade = Math.min(this.fade, left / 1.1);
      const s = SHOTS[this.shot],
        x = this.shotTime / SHOT_SECONDS,
        t = x * x * (3 - 2 * x) * 0.6 + x * 0.4;
      const at = (
        from: [number, number, number],
        to: [number, number, number],
        out: Vector3,
        eye: boolean,
      ) =>
        out.set(
          lerp(from[0], to[0], t) * (L / 2),
          lerp(from[1], to[1], t) * water,
          eye && !s.inside
            ? W / 2 +
                lerp(from[2], to[2], t) * Math.max(0.7, L) * (this.size[0] < this.size[1] ? 1.5 : 1)
            : lerp(from[2], to[2], t) * (W / 2),
        );
      at(s.from, s.to, this.pos, true);
      at(s.lookFrom, s.lookTo, this.look, false);
      if (s.inside) {
        this.keep(this.pos, 0.03);
        this.veil = NEAR_LEAF;
      }
      cam.position.copy(this.pos);
      cam.lookAt(this.look);
      fov = s.fov;
      near = s.inside ? 0.006 : 0.03;
      this.focus = s.inside ? 0.3 : this.pos.distanceTo(this.look);
    }
    cam.fov = fov;
    cam.near = near;
    this.project(this.mode === "orbit" ? this.edges : [0, 0, 0, 0]);
    cam.updateMatrixWorld(true);
  }
  private f = new Float32Array(3);

  /** The lens looks at the middle of the free part of the window, and the picture goes on under what covers the rest. */
  project([top, right, bottom, left]: Place["edges"]) {
    const [w, h] = this.size;
    this.camera.setViewOffset(w - left - right, h - top - bottom, -left, -top, w, h);
  }
}
