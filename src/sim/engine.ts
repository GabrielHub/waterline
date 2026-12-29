import {
  Color,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  NoToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  Object3D,
  Scene,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  LinearSRGBColorSpace,
  UnsignedByteType,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import type { Species } from "../data/schema";
import type { PlacedItem, TankDesign } from "../domain/types";
import { bodyFor } from "../ui/speciesModel";
import { FIRST_PICTURE } from "./api";
import type { CameraMode, Quality, SimController, SimEvents, Tool, View, WaterLook } from "./api";
import { LifeSim, type Locomotion, type StockEntry } from "./behaviour";
import { Environment } from "./gl/env";
import { aquaMaterial } from "./gl/material";
import { target } from "./gl/quad";
import { createShared, type Uniforms } from "./gl/shared";
import { diffuser, placeLamp, prepareLamp } from "./gl/lamp";
import { Animals, type Shoal } from "./life/fish";
import { Rig, type Subject } from "./view/camera";
import { Sight, type Ray } from "./view/interact";
import { Pipeline, type Stage } from "./view/pipeline";
import { guessTier, ORDER, TIERS, type Tier } from "./view/quality";
import { Warm } from "./view/warm";
import { Caustics } from "./water/caustics";
import { Flow } from "./water/flow";
import { Bubbles, Dust, FoodCloud } from "./water/particles";
import { Silt } from "./water/silt";
import { Drops } from "./water/spray";
import { Waves } from "./water/waves";
import { Handling, type Tank } from "./world/handling";
import { Items } from "./world/items";
import { Library } from "./world/library";
import { Room } from "./world/room";
import { buildLamp, buildStand } from "./world/stand";
import { Substrate } from "./world/substrate";
import { dimsOf, TankShell, type Dims } from "./world/tank";
import { BEHIND_GLASS, Words } from "./world/words";

type Handlers = { [K in keyof SimEvents]: Set<(data: SimEvents[K]) => void> };
const LOCOMOTION: Partial<Record<Species["kind"], Locomotion>> = {
  shrimp: "shrimp",
  crayfish: "crab",
  crab: "crab",
  snail: "snail",
  clam: "snail",
  turtle: "turtle",
};
/** Limbs that row, as shares of the body length. The legs of the others only tap along. */
const STROKE: Partial<Record<Locomotion, number>> = { turtle: 0.085, frog: 0.05, axolotl: 0.045 };
/** Stands in for a model that is missing on the server: one of the same kind, "x-tetra" for "y-tetra". */
const relative = (asset: string, index: ReadonlyMap<string, unknown>): string | undefined => {
  const kind = asset.split("-").at(-1)!;
  return [...index.keys()].find((k) => k.endsWith(kind));
};

const locomotionOf = (s: Species): Locomotion =>
  s.kind === "amphibian"
    ? /axolotl|newt|salamander/i.test(`${s.id} ${s.name}`)
      ? "axolotl"
      : "frog"
    : (LOCOMOTION[s.kind] ?? "fish");

/** Colour of a lamp from its colour temperature, brightest channel 1 (Planck fit by Tanner Helland). */
function kelvinColour(k: number, out: Color): Color {
  const t = Math.max(10, k / 100),
    c = (v: number) => Math.min(1, Math.max(0, v / 255));
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332,
    g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755,
    b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  out.setRGB(c(r), c(g), c(b)).convertSRGBToLinear();
  // A camera would balance for the tank, so pull the cast halfway back.
  return out.lerp(new Color(1, 1, 1), 0.45);
}

/** The glow maps are baked with light that came through water. Most of the spill on a wall comes straight from the lamp. */
const SPILL = new Color(1.18, 0.98, 1.02);
/** How long the light in a room takes to go down, ms. */
const DUSK = 280;
/** How light the room is beside the tank. */
const ROOM: Record<View["show"], number> = { tank: 0.62, surface: 0.3, room: 1, stand: 1 };

/** White balance: takes most of the colour out of the room's light, as a camera and the eye do. Brightness stays. */
function balance(mean: Color, out: Color, strength: number) {
  const luma = Math.max(1e-4, mean.r * 0.2126 + mean.g * 0.7152 + mean.b * 0.0722),
    gain = (v: number) => (luma / Math.max(v, luma * 0.05)) ** strength;
  out.setRGB(gain(mean.r), gain(mean.g), gain(mean.b));
  out.multiplyScalar(
    luma / (mean.r * out.r * 0.2126 + mean.g * out.g * 0.7152 + mean.b * out.b * 0.0722),
  );
}

/** Right and towards the viewer. */
/** Half the width of a fingertip on the glass of a phone. */
const FINGER_PX = 12;
/** For so long a drop of ink lets go of its colour, s. */
const INK_S = 1.5;
const ARROWS: Record<string, readonly [number, number] | undefined> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

class Engine {
  private r: WebGLRenderer;
  private warm: Warm;
  private lib = new Library();
  private shared = createShared();
  private env: Environment;
  private envUniforms: Uniforms;
  private lampRect = new Vector4(1, 0.4, 0.06, 1);
  private lampTint = { value: new Color(1, 1, 1) };
  private tier: Tier;
  private auto = true;
  private pipe!: Pipeline;
  private waves!: Waves;
  private caustics!: Caustics;
  private flow: Flow;
  private bubbles!: Bubbles;
  private dust!: Dust;
  private drops!: Drops;
  private silt!: Silt;
  private food!: FoodCloud;
  private items: Items;
  private animals: Animals;
  private words: Words;
  private bed: Substrate | null = null;
  private room: Room;
  private stand: Group | null = null;
  private lamp: Group | null = null;
  private emission = new Color();
  private emitter = diffuser(this.lampRect, this.emission, this.shared);
  private shell: TankShell | null = null;
  private backdrop: Mesh | null = null;
  private life: LifeSim | null = null;
  private stock: StockEntry[] = [];
  private rig = new Rig();
  private sight = new Sight();
  private roomScene = new Scene();
  private water = new Scene();
  private panels = new Group();
  private root = new Group();
  private hands: Handling;
  /** The tank that is built now. Only changes to that one are shown as they happen. */
  private tankId = "";
  /** The last picture stays while another tank is being built. */
  private holds = false;
  private dims: Dims = { L: 0.9, W: 0.45, H: 0.45, water: 0.42, glass: 0.01 };
  private design: TankDesign | null = null;
  private species: (id: string) => Species | undefined = () => undefined;
  private keys = new Map<string, string>();
  private job = Promise.resolve();
  private on_: Handlers = {
    progress: new Set(),
    ready: new Set(),
    select: new Set(),
    items: new Set(),
    sculpt: new Set(),
    fish: new Set(),
    follow: new Set(),
    stats: new Set(),
    missing: new Set(),
    ambience: new Set(),
    impact: new Set(),
    touch: new Set(),
  };
  private tool: Tool = { type: "none" };
  private look: WaterLook = { tannins: 0, cloudiness: 0, greenWater: 0, algae: 0 };
  private lampOn = true;
  private paused = false;
  private ready = false;
  private disposed = false;
  private frame = 0;
  private last = 0;
  private time = 0;
  private motion = 1;
  /** Smoothed scene state. */
  private now = {
    day: 0,
    evening: 1,
    lamp: 0,
    exposure: 1,
    tannins: 0,
    cloud: 0,
    green: 0,
    algae: 0,
    room: 1,
    face: 1,
  };
  private view: View = { show: "tank" };
  private roomLight = new Color(0.2, 0.2, 0.2);
  private roomLuma = 0.2;
  private envKey = "";
  private envAge = 1;
  private dayMean = new Color(0.2, 0.2, 0.2);
  private eveningMean = new Color(0.2, 0.2, 0.2);
  private dayWhite = new Color(1, 1, 1);
  private eveningWhite = new Color(1, 1, 1);
  private float: boolean;
  private guess: Tier["id"];
  private sized = false;
  private seenDpr = 0;
  /** False while another design is still being built, so edits cannot end up in the wrong tank. */
  private live = true;
  private stroke = false;
  private flowDt = 0;
  private odd = false;
  private calm = 0;
  private pointer = {
    x: 0,
    y: 0,
    down: false,
    moved: 0,
    id: -1,
    button: 0,
    inside: false,
    ray: null as Ray | null,
    at: new Vector3(),
    prev: new Vector3(),
    speed: 0,
    tap: 0,
    /** Pressed on open water with the arrange tool. */
    empty: false,
    touch: false,
    since: 0,
  };
  private touches = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private dragging: { item: PlacedItem; off: { x: number; z: number } | null } | null = null;
  private shadow: PlacedItem | null = null;
  /** The piece in the hand that shows where it would go. */
  private get ghost(): PlacedItem | null {
    return this.shadow;
  }
  private set ghost(i: PlacedItem | null) {
    this.shadow = i;
    this.items.ghost = i?.id ?? null;
  }
  private inks: { p: Vector3; colour: Color; left: number }[] = [];
  private followed = -1;
  private hovered = -1;
  private slow = {
    t: 0,
    n: 0,
    bad: 0,
    good: 0,
    scale: 1,
    /** Good windows needed before trying a higher step again. */
    wait: 10,
    raised: false,
    /** Frames left of a short rest that shows how fast the browser itself runs. */
    rest: 0,
    restSum: 0,
    ms: 0,
    until: 0,
  };
  private emitAt = 0;
  private wakeOut = new Float32Array(7 * 12);
  private lampBase = new Color(1, 1, 1);
  private observer: ResizeObserver;
  private canvas: HTMLCanvasElement;
  private cleanup: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.r = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      depth: false,
      powerPreference: "high-performance",
    });
    this.r.outputColorSpace = LinearSRGBColorSpace;
    this.r.toneMapping = NoToneMapping;
    this.r.info.autoReset = false;
    this.warm = new Warm(this.r);
    // Each question about a program takes a way to the graphics process and back.
    this.r.debug.checkShaderErrors = import.meta.env.DEV;
    this.r.shadowMap.enabled = false;
    this.lib.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy());
    this.lib.onProgress = (loaded, total, label) => this.emit("progress", { loaded, total, label });
    this.lib.onLost = (count) => this.emit("missing", count);
    this.guess = guessTier(this.r.getContext() as WebGL2RenderingContext);
    this.tier = TIERS[this.guess];
    this.lib.maxTexture = this.tier.maxTexture;
    this.float = this.r.extensions.has("EXT_color_buffer_float");
    this.flow = new Flow(this.float);
    this.env = new Environment(this.r);
    this.envUniforms = {
      uEnv: { value: this.env.map.texture },
      uLampRect: { value: this.lampRect },
      uBulbs: this.shared.uBulbs,
      uLampTint: this.lampTint,
    };
    this.items = new Items(this.lib, this.shared);
    this.words = new Words(this.shared);
    this.items.group.add(this.words.mesh);
    this.animals = new Animals(this.lib, this.shared);
    this.room = new Room(this.lib, this.shared);
    this.root.matrixAutoUpdate = false;
    this.panels.visible = false;
    this.water.add(this.root, this.panels);
    this.water.matrixWorldAutoUpdate = false;
    this.water.environmentIntensity = 0.5;
    this.roomScene.add(this.room.group);
    this.root.add(this.items.group, this.animals.group);
    this.items.onChange = () => this.refreshWorld();
    this.hands = new Handling(this.tank());
    this.food = new FoodCloud(this.shared);
    this.food.mesh.name = "food";
    this.items.group.add(this.food.mesh);
    this.setTier(this.tier);
    this.rig.subject = () => this.subject();
    // Resizing clears the canvas, so it waits for the frame that draws it again.
    this.observer = new ResizeObserver(() => {
      this.sized = true;
      this.wake();
    });
    this.observer.observe(canvas);
    this.listen();
  }

  // ---------------------------------------------------------------- events

  on<K extends keyof SimEvents>(event: K, fn: (data: SimEvents[K]) => void): () => void {
    const set = this.on_[event] as Set<(data: SimEvents[K]) => void>;
    set.add(fn);
    // Whoever comes later is told how things stand.
    if (event === "ready" && this.ready) fn(undefined as SimEvents[K]);
    if (event === "missing" && this.lib.missing) fn(this.lib.missing as SimEvents[K]);
    return () => set.delete(fn);
  }
  private emit<K extends keyof SimEvents>(event: K, data: SimEvents[K]) {
    if (this.disposed) return;
    for (const fn of this.on_[event] as Set<(d: SimEvents[K]) => void>) fn(data);
  }

  // ---------------------------------------------------------------- quality and size

  private setTier(t: Tier) {
    this.tier = t;
    const first = !this.pipe;
    if (!first) {
      this.pipe.dispose();
      this.waves.dispose();
      this.caustics.dispose();
      this.silt.dispose();
      for (const o of [this.bubbles.mesh, this.dust.points, this.drops.mesh]) {
        o.removeFromParent();
        o.geometry.dispose();
        (o.material as Material).dispose();
      }
      this.bubbles.mesh.dispose();
      this.drops.mesh.dispose();
    }
    this.silt = new Silt(this.shared, t.silt);
    this.pipe = new Pipeline(this.r, this.shared, t, this.silt.view);
    this.waves = new Waves(t.waves[0], t.waves[1], this.float);
    this.caustics = new Caustics(this.shared, t.waves, t.causticTile, t.dispersion);
    this.shared.uShadowTaps.value = t.shadowTaps;
    this.shared.uWaves.value = this.waves.field.texture;
    this.shared.uCaustic.value = this.caustics.map.texture;
    this.flow.iterations = t.jacobi;
    this.bubbles = new Bubbles(this.shared, this.envUniforms, t.id === "low" ? 260 : 900);
    this.dust = new Dust(this.shared, t.dust);
    this.drops = new Drops(this.shared, this.envUniforms, t.drops);
    this.root.add(this.bubbles.mesh, this.dust.points, this.drops.mesh);
    this.items.lowDetail = this.animals.lowDetail = t.lowModels;
    this.setFar(false);
    this.pipe.post.dofOn = t.dof;
    this.silt.warm(this.r);
    if (first) this.flow.warm(this.r);
    else {
      this.r.compile(this.drops.mesh, this.rig.camera, this.water);
      this.applyDims();
      this.keys.delete("tank");
      this.keys.delete("bed");
      this.bedKey = "";
      if (this.design) this.queue();
      this.resize();
    }
  }

  private setFar(on: boolean) {
    this.items.setFar(on);
    this.animals.setFar(on);
    this.words.setFar(on);
  }

  setQuality(q: Quality) {
    this.auto = q === "auto";
    Object.assign(this.slow, { scale: 1, bad: 0, good: 0, wait: 10, raised: false, rest: 0 });
    const next = TIERS[q === "auto" ? this.guess : q];
    if (next !== this.tier) this.setTier(next);
    else this.resize();
  }

  private resize() {
    const w = Math.max(2, this.canvas.clientWidth),
      h = Math.max(2, this.canvas.clientHeight);
    this.seenDpr = window.devicePixelRatio;
    let dpr = Math.min(window.devicePixelRatio || 1, this.tier.dpr);
    dpr *= Math.min(1, Math.sqrt(this.tier.pixels / (w * h * dpr * dpr))) * this.slow.scale;
    this.r.setPixelRatio(dpr);
    this.r.setSize(w, h, false);
    const s = this.r.getDrawingBufferSize(new Vector2());
    this.pipe.resize(s.x, s.y);
    this.rig.resize(w, h);
    this.write();
  }

  /**
   * Lowers resolution, then features, when frames take too long, and raises them again after a calm while.
   * Browsers may cap the frame rate to save power. A short rest without drawing tells that apart from a slow machine.
   * Returns true during such a rest.
   */
  private adapt(dt: number): boolean {
    const s = this.slow;
    if (!this.auto || document.hidden || this.time < 4) {
      s.t = s.n = s.rest = 0;
      return false;
    }
    if (s.rest > 0) {
      s.rest--;
      if (s.rest < 5) s.restSum += dt * 1000;
      if (s.rest === 0) {
        if (s.restSum / 5 > s.ms * 0.8) s.until = this.time + 30;
        else this.lower();
        s.t = s.n = 0;
      }
      return true;
    }
    s.t += dt;
    s.n++;
    if (s.t < 1.5) return false;
    const ms = (s.t / s.n) * 1000;
    s.t = s.n = 0;
    s.good = ms < 17.5 ? s.good + 1 : 0;
    s.bad = ms > 21 ? s.bad + 1 : 0;
    if (s.bad >= 2 && this.time > s.until) {
      s.bad = 0;
      s.ms = ms;
      s.rest = 8;
      s.restSum = 0;
    } else if (s.good >= s.wait) {
      s.good = 0;
      this.raise();
    }
    return false;
  }

  private lower() {
    const s = this.slow,
      i = ORDER.indexOf(this.tier.id);
    if (s.raised) s.wait = Math.min(320, s.wait * 2);
    s.raised = false;
    if (s.scale > 0.72) {
      s.scale -= 0.14;
      this.resize();
    } else if (i > 0) {
      s.scale = 1;
      this.setTier(TIERS[ORDER[i - 1]]);
    }
  }

  private raise() {
    const s = this.slow,
      i = ORDER.indexOf(this.tier.id);
    if (s.scale < 0.99) {
      s.scale = Math.min(1, s.scale + 0.14);
      this.resize();
    } else if (i < ORDER.indexOf(this.guess)) {
      s.scale = 0.72;
      this.setTier(TIERS[ORDER[i + 1]]);
    } else return;
    s.raised = true;
  }

  // ---------------------------------------------------------------- design

  setDesign(design: TankDesign, species: (id: string) => Species | undefined) {
    const was = this.design;
    if (
      design.id !== was?.id ||
      this.keys.get("items") !== JSON.stringify(design.scene.items) ||
      JSON.stringify([design.tank, design.scene.substrate]) !==
        JSON.stringify([was.tank, was.scene.substrate])
    ) {
      this.live = false;
      this.dragging = null;
      this.stroke = false;
    }
    this.design = design;
    this.species = species;
    this.queue();
  }

  private queue() {
    this.job = this.job
      .then(() => (this.disposed ? undefined : this.sync()))
      .catch((e: unknown) => {
        // Forget what was half done, so the next change builds it again.
        this.keys.clear();
        this.tankId = "";
        this.holds = this.dusk = false;
        console.error("Aquarium scene:", e);
      });
  }

  private changed(part: string, value: unknown): boolean {
    const v = JSON.stringify(value);
    if (this.keys.get(part) === v) return false;
    this.keys.set(part, v);
    return true;
  }

  private async sync() {
    const d = this.design;
    try {
      if (d) await this.build(d);
    } finally {
      if (d === this.design) this.live = true;
    }
  }

  /** Asks for everything the design needs at once, so nothing waits for an earlier step. */
  private fetch(d: TankDesign) {
    void Promise.all([this.lib.index("fish"), this.lib.index("critters")]).then(([f, c]) => {
      for (const l of d.livestock) {
        const s = l.count > 0 ? this.species(l.speciesId) : undefined,
          m = s && bodyFor(s, l.variety);
        if (m && (m.folder === "fish" ? f : c).has(m.asset)) void this.lib.model(m.folder, m.asset);
      }
    });
    for (const i of d.scene.items) void this.items.prepare(`${i.kind}/${i.asset}`);
  }

  private async build(d: TankDesign) {
    this.fetch(d);
    const area = this.tier.id === "high" || this.tier.id === "ultra";
    if (area) await prepareLamp();
    if (this.disposed) return;
    this.panels.visible = area;
    const other = this.tankId !== d.id;
    this.tankId = d.id;
    if (other) this.holds = true;
    const sc = d.scene,
      tank = this.changed("tank", [d.tank, sc.background]);
    this.look.tannins = sc.tannins;
    if (tank) {
      this.dims = dimsOf(d.tank);
      this.applyDims();
      const frame =
        d.tank.frame === "rimless"
          ? null
          : await this.lib.surface(
              d.tank.frame === "brass"
                ? "aged-brass"
                : d.tank.frame === "oak"
                  ? "oak"
                  : "blackened-steel",
              [6, 1],
            );
      if (this.disposed) return;
      // A tank frame is handled and polished, unlike the old brass of door furniture.
      if (frame && d.tank.frame === "brass") {
        frame.color.setRGB(1.9, 1.62, 1.18);
        frame.roughness = 0.72;
        frame.envMapIntensity = 1.8;
      }
      const grid: [number, number] = this.tier.id === "low" ? [96, 48] : this.tier.waves;
      const next = new TankShell(
        d.tank,
        this.shared,
        this.envUniforms,
        {
          tColor: this.pipe.color,
          tDepth: this.pipe.depth,
          tMirror: this.pipe.mirror,
          uRes: this.pipe.res,
        },
        frame,
        grid,
      );
      await this.replace(
        [next.solid, next.glassLayer, next.surfaceTop, next.surfaceUnder, next.inside],
        [],
        this.roomScene,
      );
      if (this.disposed) {
        next.dispose();
        return;
      }
      const old = this.shell;
      this.shell = next;
      if (old) {
        this.roomScene.remove(old.solid);
        this.root.remove(old.surfaceUnder, old.inside);
        old.dispose();
      }
      this.roomScene.add(this.shell.solid);
      this.root.add(this.shell.surfaceUnder, this.shell.inside);
      await this.setBackdrop(d);
      if (this.disposed) return;
      this.rig.setTank(this.dims);
    }
    if (this.changed("room", sc.roomId)) {
      await this.room.load(sc.roomId, async (things, pictures) => {
        await this.replace(things, pictures, this.roomScene);
        if (this.holds || !this.ready || this.motion === 0 || this.paused) return;
        this.dusk = true;
        await new Promise((done) => setTimeout(done, DUSK));
      });
      this.dusk = false;
      const { envDay, envEvening } = this.room;
      await this.env.meter(this.r, envDay, envEvening, this.dayMean, this.eveningMean);
      if (this.disposed) return;
      balance(this.dayMean, this.dayWhite, 0.75);
      // Lamplight should still look like lamplight.
      balance(this.eveningMean, this.eveningWhite, 0.25);
      this.relight();
    }
    if (this.changed("stand", [sc.stand, d.tank.lengthCm, d.tank.widthCm, d.tank.heightCm])) {
      const next = await buildStand(sc.stand, this.dims, this.lib, -(this.dims.glass + 0.006));
      await this.replace([next], [], this.roomScene);
      if (this.disposed) return;
      if (this.stand) this.drop(this.stand);
      this.stand = next;
      this.room.setStand(sc.stand.style);
      this.roomScene.add(next);
      this.room.group.position.set(
        0,
        -(this.dims.glass + 0.006),
        Math.min(0.12, 0.54 - this.dims.W / 2 - this.dims.glass),
      );
    }
    if (
      this.changed("lamp", [
        sc.lamp.style,
        d.tank.lengthCm,
        d.tank.widthCm,
        d.tank.heightCm,
        this.dims.water,
      ])
    ) {
      const next = await buildLamp(sc.lamp, this.dims, this.lib, this.emitter);
      await this.replace([next.group], [], this.roomScene);
      if (this.disposed) return;
      if (this.lamp) this.drop(this.lamp);
      this.lamp = next.group;
      this.roomScene.add(next.group);
      this.lampRect.set(next.y, next.halfL, next.halfW, 1);
      placeLamp(this.panels, this.shared.uLampPath.value, this.dims.water, next);
      this.shared.uBulbs.value = next.bulbs;
      this.shared.uLampShape.value.set(next.halfL, Math.max(0.1, next.halfW + 0.06), 0.35, 0.01);
    }
    const sub = [
      sc.substrate.asset,
      sc.substrate.frontCm,
      sc.substrate.backCm,
      sc.substrate.sculpt,
      d.tank.lengthCm,
      d.tank.widthCm,
      d.tank.heightCm,
      d.tank.waterGapCm,
    ];
    if (this.changed("bed", sub)) {
      const same =
        this.bed &&
        JSON.stringify(this.bed.values) === JSON.stringify(sc.substrate.sculpt) &&
        this.bedKey === JSON.stringify([...sub.slice(0, 3), ...sub.slice(4)]);
      if (!same) {
        const next = await Substrate.create(
          this.dims,
          sc.substrate,
          this.lib,
          this.shared,
          this.tier.grains,
          this.tier.grit,
        );
        const substrate = (await this.lib.materials()).get(sc.substrate.asset);
        await this.replace(
          next.parts.map(({ mesh }) => mesh),
          [],
          this.water,
        );
        if (this.disposed) {
          next.dispose();
          return;
        }
        if (this.bed) {
          for (const p of this.bed.parts) this.root.remove(p.mesh);
          this.bed.dispose();
        }
        this.bed = next;
        this.shared.uBounce.value.set(substrate?.swatch ?? "#756658");
        for (const p of next.parts) this.root.add(p.mesh);
        this.bedKey = JSON.stringify([...sub.slice(0, 3), ...sub.slice(4)]);
        this.items.floor = next.height;
        this.rig.floor = next.height;
        this.keys.delete("items");
      }
    }
    // The first look at a tank shows it as it is. Later changes to the same one happen before the eyes.
    const shown = this.ready && !other;
    if (!shown) this.hands.settled();
    if (this.changed("items", sc.items)) {
      const kept = this.items.selected;
      const before = this.hands.standing();
      await this.items.set(sc.items, () => {
        if (shown) this.hands.arrange(before);
        else this.hands.settled();
      });
      if (this.disposed) return;
      if (kept && !this.items.items.some((i) => i.id === kept)) this.select(null);
    }
    if (tank) this.refreshWorld();
    const stock = d.livestock.filter((l) => l.count > 0 && this.species(l.speciesId));
    if (this.changed("stock", stock)) await this.setStock(stock, shown);
    if (!this.holds || !this.shell || !this.life || this.disposed) return;
    this.resize();
    // Drawn out of sight until nothing is missing any more, with the lamp on for the light it brings.
    const { lamp } = this.now;
    const unseen = target(2, 2);
    // Another look from above and aside takes in the panes and the surface that the first picture does not show.
    const { L, H, W } = this.dims,
      aside = new PerspectiveCamera(70, 1, 0.02, 30);
    aside.position.set(L * 0.9, H * 2, W * 2.4);
    aside.lookAt(0, H * 0.5, 0);
    aside.updateMatrixWorld();
    const draw = () => {
      this.now.lamp = 1;
      this.relight();
      this.step(1 / 60);
      for (const eye of [this.rig.camera, aside])
        this.pipe.render(this.stage(), eye, this.time, unseen);
    };
    await this.warm.all(draw, (share) => {
      if (!this.ready) this.emit("progress", { loaded: share, total: 1, label: FIRST_PICTURE });
      return !this.disposed;
    });
    unseen.dispose();
    if (this.disposed) return;
    this.relight();
    this.now.lamp = lamp;
    this.holds = false;
    if (this.ready) return;
    this.ready = true;
    this.wake();
    this.emit("ready", undefined);
  }

  /** Waits until things can be drawn that take the place of others. While the tank is not shown there is no need to. */
  private async replace(things: Object3D[], pictures: Texture[], scene: Scene) {
    if (this.holds || !this.ready) return;
    const all: Mesh[] = [];
    for (const t of things) t.traverse((o) => o instanceof Mesh && all.push(o));
    await this.warm.prepare(all, pictures, this.rig.camera, scene);
  }

  /** Takes a replaced stand or lamp out of the room and frees what it used. */
  private drop(g: Group) {
    this.roomScene.remove(g);
    g.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      (o.geometry as BufferGeometry).dispose();
      for (const m of [o.material].flat() as MeshPhysicalMaterial[]) {
        if ((m as Material) === this.emitter) continue;
        for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) t?.dispose();
        m.dispose();
      }
    });
  }
  private bedKey = "";

  /** With `shown`, newcomers are let in at the surface and those that go are lifted out. */
  private async setStock(stock: TankDesign["livestock"], shown: boolean) {
    const [fishIndex, critterIndex] = await Promise.all([
      this.lib.index("fish"),
      this.lib.index("critters"),
    ]);
    const entries: StockEntry[] = [],
      shoals: Shoal[] = [];
    let room = 480;
    for (const l of stock) {
      const s = this.species(l.speciesId)!,
        m = bodyFor(s, l.variety),
        count = Math.min(l.count, room);
      // Without anything that resembles it, the stock list shows an animal and the water does not.
      if (count <= 0 || !m) continue;
      const folder = m.folder,
        index = folder === "fish" ? fishIndex : critterIndex;
      const asset = index.has(m.asset) ? m.asset : relative(m.asset, index);
      if (!asset) continue;
      room -= count;
      const loc = locomotionOf(s);
      entries.push({ species: s, count, model: asset, locomotion: loc });
      shoals.push({
        asset,
        folder,
        count,
        tint: m.exact ? null : s.look.primary,
        longFins: s.look.fins === "long" || s.look.fins === "flowing",
        // A ray swims like a fish, but its model stands on the ground as those of the other critters do.
        crawls: folder === "critters",
        stroke: STROKE[loc] ?? 0.035,
        drop: folder === "critters" && loc === "fish" ? 0.05 : 0,
      });
    }
    const alive = shown && this.motion === 1 && !this.paused && !document.hidden;
    if (alive && this.life?.takeOut(entries)) await this.wait(780);
    const profiles = await this.animals.set(shoals);
    for (let i = 0; i < entries.length; i++) entries[i].profile = profiles[i];
    if (this.disposed) return;
    // Whoever the camera follows keeps its place in its group, so it can be found again in the new list.
    const l = this.life,
      row = l && this.followed >= 0 ? l.stockIndex[this.followed] : -1,
      id = this.stock[row]?.species.id;
    let nth = 0;
    if (l) for (let k = 0; k < this.followed; k++) if (l.stockIndex[k] === row) nth++;
    this.stock = entries;
    l?.setStock(entries, !alive);
    if (id && l) {
      const now = entries.findIndex((e) => e.species.id === id),
        mine: number[] = [];
      for (let k = 0; k < l.count; k++) if (l.stockIndex[k] === now) mine.push(k);
      if (now >= 0 && mine.length) this.followed = mine[Math.min(nth, mine.length - 1)];
      else this.setCamera("orbit");
    }
    if (this.hovered >= 0) this.emit("fish", null);
    this.hovered = -1;
  }

  /** Gives what is on its way out the time to leave, unless something newer is waiting. */
  private async wait(ms: number) {
    const { design } = this;
    for (let left = ms; left > 0 && this.design === design && !this.disposed; left -= 40)
      await new Promise((r) => setTimeout(r, 40));
  }

  /** What the hand in the tank can reach. */
  private tank(): Tank {
    const at = (): this => this;
    return {
      items: this.items,
      flow: this.flow,
      get dims() {
        return at().dims;
      },
      get bed() {
        return at().bed;
      },
      get life() {
        return at().life;
      },
      get waves() {
        return at().waves;
      },
      get bubbles() {
        return at().bubbles;
      },
      get drops() {
        return at().drops;
      },
      get silt() {
        return at().silt;
      },
      get eye() {
        const e = at();
        return e.rig.wet
          ? { at: e.rig.camera.position, look: e.rig.camera.getWorldDirection(e.sf) }
          : null;
      },
      refresh: () => this.refreshWorld(),
      sources: () => this.sources(),
      hear: (impact, p) => {
        const x = this.screenOf(p)[0] / Math.max(1, this.canvas.clientWidth);
        this.emit("impact", { ...impact, pan: Math.max(-0.8, Math.min(0.8, x * 1.4 - 0.7)) });
      },
    };
  }

  private async setBackdrop(d: TankDesign) {
    if (this.backdrop) {
      this.root.remove(this.backdrop);
      this.backdrop.geometry.dispose();
      (this.backdrop.material as Material).dispose();
      this.backdrop = null;
    }
    const b = d.scene.background;
    if (b.type === "clear") {
      this.shell!.backWindow();
      return;
    }
    let m: MeshPhysicalMaterial,
      surface = "";
    if (b.type === "material") {
      m = await this.lib.surface(b.material ?? "slate", [1, 1], true);
      m.metalness = 0;
      m.metalnessMap = null;
    } else {
      m = new MeshPhysicalMaterial({
        color:
          b.type === "black"
            ? 0x0b0c0d
            : b.type === "white"
              ? 0xd9dcda
              : b.type === "frosted"
                ? 0xaebfc4
                : 0x1d5f8c,
        roughness: 0.55,
        specularIntensity: 0.4,
      });
      if (b.type === "blue-gradient")
        surface =
          "diffuseColor.rgb = mix(vec3(.002,.018,.055), vec3(.16,.56,.82), pow(clamp(vTank.y / uTank.y, 0., 1.), 1.7));";
      if (b.type === "frosted")
        surface =
          "totalEmissiveRadiance += uAmbTop * (.5 + 1.1 * smoothstep(0., 1., vTank.y / uTank.y)) * exp(-dot(vTank.xy - vec2(0., .3), vTank.xy - vec2(0., .3)) * 2.);";
    }
    aquaMaterial(m, this.shared, {
      key: `backdrop:${b.type}`,
      surface,
      shadowTaps: 6,
      pane: true,
    });
    // The apparent position through a pane and the water path are both solved per vertex.
    const g = new PlaneGeometry(this.dims.L, this.dims.water, 32, 16),
      uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, uv.getX(i) * this.dims.L, uv.getY(i) * this.dims.water);
    this.backdrop = new Mesh(g, m);
    this.backdrop.position.set(0, this.dims.water / 2, -this.dims.W / 2 + 0.0004);
    this.backdrop.frustumCulled = false;
    this.root.add(this.backdrop);
  }

  private applyDims() {
    const d = this.dims;
    this.shared.uTank.value.set(d.L / 2, d.water, d.W / 2, d.H);
    this.flow.setTank(d.L, d.water, d.W);
    this.waves.setTank(d.L, d.W, d.water);
    this.write();
    this.caustics.setDepth(d.water);
    this.shared.uCausticDepths.value.copy(this.caustics.depths);
    this.dust.scale(d.L, d.water, d.W);
  }

  /** Tells water, fish and camera where the solid things are. */
  private refreshWorld() {
    if (!this.bed) return;
    this.hands.stands();
    const v = this.items.volumes(),
      d = this.dims,
      floor = this.bed.height;
    this.flow.setSolids(v.solid, v.plants, floor);
    this.rig.setThings(v.solid, v.plants);
    const world = {
      halfLength: d.L / 2,
      halfWidth: d.W / 2,
      waterY: d.water,
      floor,
      colliders: v.solid,
      flow: this.flow.sample,
      cover: v.plants,
    };
    if (this.life) this.life.setWorld(world);
    else {
      this.life = new LifeSim(world, 7);
      this.life.onSurface = (x, z, s) => this.waves.splat(x, z, 0.006, -0.05 * s);
      this.life.onPass = (x, z, size, comesIn) => this.hands.pass(x, z, size, comesIn);
      this.life.onLand = (x, _y, z, size) => this.hands.settle(x, z, size);
      if (this.stock.length) this.life.setStock(this.stock);
    }
    this.sources();
  }

  private jets: { p: Vector3; v: Vector3; r: number }[] = [];

  /** Filter outflow, air stones, diffusers and pearling plants. */
  private sources() {
    const d = this.design,
      { L, W, water } = this.dims;
    if (!d) return;
    const litres = L * W * water * 1000,
      speed = Math.min(0.5, 0.1 + d.equipment.turnover * 0.035);
    this.jets = this.items.ports(/^(outflow|jet|return)/i).map((p) => ({
      p: p.position,
      v: p.direction.multiplyScalar(speed),
      r: Math.max(0.016, Math.min(0.035, Math.cbrt(litres) * 0.0045)),
    }));
    if (!this.jets.length && d.equipment.filterType !== "none")
      this.jets = [
        {
          p: new Vector3(L / 2 - 0.03, water - 0.035, -W * 0.3),
          v: new Vector3(-speed, 0, speed * 0.25),
          r: 0.022,
        },
      ];
    for (const j of this.jets) j.p.y = Math.min(j.p.y, water - 0.02);
    const air = this.items.ports(/^bubbles$/i).map((p) => ({
      x: p.position.x,
      y: Math.min(p.position.y, water - 0.03),
      z: p.position.z,
      rate: 55,
      size: 0.0011,
      spread: 0.009,
    }));
    const co2 =
      d.equipment.co2 === "injected"
        ? this.items.ports(/^co2-out/i).map((p) => ({
            x: p.position.x,
            y: p.position.y,
            z: p.position.z,
            rate: 70,
            size: 0.00028,
            spread: 0.008,
          }))
        : [];
    const plants =
      d.plantLevel === "moderate" || d.plantLevel === "heavy"
        ? this.items.items.filter((i) => i.kind === "plant").slice(0, 10)
        : [];
    const pearls = plants.map((i) => ({
      x: i.x,
      y: Math.min(
        water - 0.05,
        (this.bed?.height(i.x, i.z) ?? 0) +
          i.y +
          (this.items.entry(i)?.height ?? 0.1) * i.scale * 0.6,
      ),
      z: i.z,
      rate: d.equipment.co2 === "injected" ? 0.7 : 0.16,
      size: 0.0004,
      spread: 0.02,
    }));
    this.bubbles.emitters = [...air, ...co2, ...pearls].filter(
      (e) => Math.abs(e.x) < L / 2 && Math.abs(e.z) < W / 2,
    );
  }

  // ---------------------------------------------------------------- controls

  retry() {
    this.lib.retry();
    this.keys.clear();
    this.bedKey = "";
    if (this.design) this.queue();
  }

  setView(view: View) {
    this.view = view;
    this.rig.setView(view);
    this.write();
  }

  /** Puts the words where the view wants them. */
  private write() {
    const { words = null } = this.view,
      z = this.dims.W / 2 - BEHIND_GLASS;
    this.words.set(
      words,
      this.rig.perMetre(z),
      this.canvas.clientWidth / 2,
      z,
      this.dims.water,
      this.motion < 1,
    );
  }

  setCamera(mode: CameraMode, t?: { speciesId?: string; instance?: number }) {
    if (mode === "follow") {
      const i = t?.instance ?? this.inSight(t?.speciesId);
      if (i < 0) return;
      this.followed = i;
      this.rig.seek();
      this.emit("follow", { speciesId: this.stock[this.life!.stockIndex[i]]?.species.id ?? "" });
    } else if (this.followed >= 0) {
      this.followed = -1;
      this.emit("follow", null);
    }
    this.rig.set(mode);
  }

  /** One animal to follow, of a species or of any: the best to see of a few taken at random. */
  private inSight(speciesId?: string): number {
    const l = this.life;
    if (!l) return -1;
    const all = Array.from({ length: l.count }, (_, k) => k),
      kin = all.filter((k) => this.stock[l.stockIndex[k]]?.species.id === speciesId);
    let best = -1,
      least = Infinity;
    for (let n = 0, from = kin.length ? kin : all; n < 8 && from.length; n++) {
      const [k] = from.splice(Math.floor(Math.random() * from.length), 1),
        { hidden } = this.rig.bestSide(this.subject(k)!);
      if (hidden >= least) continue;
      least = hidden;
      best = k;
    }
    return best;
  }

  private subject(i = this.followed): Subject | null {
    const l = this.life;
    if (!l || i < 0 || i >= l.count) return null;
    const o = i * 3;
    return {
      position: this.sp.set(l.position[o], l.position[o + 1], l.position[o + 2]),
      forward: this.sf.set(l.forward[o], l.forward[o + 1], l.forward[o + 2]),
      size: l.size[i],
    };
  }
  private sp = new Vector3();
  private sf = new Vector3();

  setTool(tool: Tool) {
    // Keep what the hand was doing when the tool changes under it.
    this.endStroke();
    if (this.dragging && this.pointer.moved > 3) this.commit();
    this.dragging = null;
    this.tool = tool;
    this.dropGhost();
    if (tool.type === "place") void this.items.prepare(`${tool.kind}/${tool.asset}`);
    if (tool.type !== "arrange" && this.items.selected) this.select(null);
    this.canvas.style.cursor =
      tool.type === "none" ? "grab" : tool.type === "arrange" ? "default" : "crosshair";
  }

  private dropGhost() {
    if (!this.ghost) return;
    const id = this.ghost.id;
    this.ghost = null;
    this.items.items = this.items.items.filter((i) => i.id !== id);
    this.items.selected = null;
    this.items.layout(false);
  }

  select(id: string | null) {
    this.items.selected = id;
    this.items.layout(false);
    this.announce();
  }

  private screenOf(p: Vector3): [number, number] {
    const cam = this.rig.camera,
      q = (this.shell ? Sight.apparent(p, cam, this.shell) : p.clone()).project(cam);
    return [((q.x + 1) / 2) * this.canvas.clientWidth, ((1 - q.y) / 2) * this.canvas.clientHeight];
  }

  /** The item that somebody has taken in hand before it has landed. */
  private wanted: string | null = null;
  /** What has just been let go of shows its handles when it has landed, unless somebody wants it earlier. */
  private waits(id: string | null): boolean {
    return id !== null && id !== this.wanted && this.items.isSettling(id);
  }

  hurry() {
    if (!this.waits(this.items.selected)) return;
    this.wanted = this.items.selected;
    this.announce();
  }

  private choose(id: string | null) {
    this.wanted = id;
    this.select(id);
  }

  private lit: string | null = null;
  /** Lets the rim of light around the selected item come in once it has landed. */
  private rim(dt: number) {
    const { selected, glow } = this.items,
      to = this.waits(selected) ? 0 : 1;
    if (selected !== this.lit) {
      this.lit = selected;
      if (glow !== to) this.items.light(to);
    } else if (selected && glow !== to) this.items.light(to ? Math.min(1, glow + dt / 0.2) : 0);
  }

  private announced = "";
  private announce() {
    const i = this.items.items.find((x) => x.id === this.items.selected);
    if (!i || this.ghost || this.waits(i.id)) {
      if (this.announced) this.emit("select", null);
      this.announced = "";
      return;
    }
    const p = new Vector3().setFromMatrixPosition(this.items.matrixOf(i));
    p.y += (this.items.entry(i)?.height ?? this.items.entry(i)?.size?.[1] ?? 0.1) * i.scale * 0.5;
    const screen = this.screenOf(p),
      held = this.pointer.down && this.pointer.moved > 3 && this.dragging?.item.id === i.id,
      key = `${JSON.stringify(i)}${Math.round(screen[0])},${Math.round(screen[1])}${held}`;
    if (key === this.announced) return;
    this.announced = key;
    this.emit("select", { item: i, screen, fixed: this.items.fixed(i), held });
  }

  private commit() {
    if (!this.live) return;
    const items = this.items.items.filter((i) => i.id !== this.ghost?.id);
    this.keys.set("items", JSON.stringify(items));
    this.emit("items", items);
  }

  /** Where an item is drawn, which is inside the glass even when its saved place is not. */
  private drawn(i: PlacedItem): { x: number; z: number } {
    const m = this.items.matrixOf(i).elements;
    return { x: m[12], z: m[14] };
  }

  private patch(id: string, p: Partial<PlacedItem>, save = true) {
    if (!this.live) return;
    this.wanted = id;
    this.items.items = this.items.items.map((i) => {
      if (i.id !== id) return i;
      const next = { ...i, ...p };
      return p.x === undefined && p.z === undefined ? next : { ...next, ...this.drawn(next) };
    });
    this.items.layout(save);
    if (save) {
      this.commit();
      this.announce();
    }
  }

  transformSelected(pose: Partial<Pick<PlacedItem, "rotY" | "scale" | "y" | "tiltX" | "tiltZ">>) {
    const i = this.items.items.find((x) => x.id === this.items.selected);
    if (!i || !this.live) return;
    const p = { ...pose };
    for (const key of this.items.fixed(i)) delete p[key];
    if (!Object.keys(p).length) return;
    const kind = this.items.entry(i)?.kind;
    if (p.y !== undefined && (kind === "epiphyte" || kind === "moss")) {
      // Climbing plants hold on to something, so save the height they really end up at.
      this.patch(i.id, p, false);
      const m = this.items.matrixOf({ ...i, ...p }).elements,
        y = Math.max(0, m[13] - this.items.floor(m[12], m[14]));
      if (Math.abs(y - i.y) < 5e-4 && Object.keys(p).length === 1) {
        this.patch(i.id, { y: i.y }, false);
        return;
      }
      this.patch(i.id, { y });
      return;
    }
    this.patch(i.id, p);
  }

  duplicateSelected() {
    const i = this.items.items.find((x) => x.id === this.items.selected);
    if (!i || !this.live) return;
    const from = this.drawn(i),
      copy = {
        ...i,
        ...from,
        id: crypto.randomUUID(),
        seed: i.seed + 1,
        rotY: i.rotY + 0.9,
      };
    // Step aside towards the side with more room, half a width at least, so the copy never lands in the original.
    const entry = this.items.entry(i),
      width = (entry?.size?.[0] ?? entry?.spread ?? 0) * i.scale;
    for (const [axis, step] of [
      ["x", Math.max(0.05, width / 2)],
      ["z", 0.02],
    ] as const) {
      const at = (d: number) => this.drawn({ ...copy, [axis]: from[axis] + d })[axis],
        a = at(step),
        b = at(-step);
      copy[axis] = Math.abs(a - from[axis]) >= Math.abs(b - from[axis]) ? a : b;
    }
    this.items.items = [...this.items.items, copy];
    this.items.selected = copy.id;
    this.items.layout(false);
    this.hands.drop([copy]);
    this.refreshWorld();
    this.commit();
    this.announce();
  }

  deleteSelected() {
    const id = this.items.selected;
    if (!id || !this.live) return;
    this.dragging = null;
    this.pointer.down = false;
    const taken = this.hands.standing().filter((s) => s.item.id === id);
    this.items.items = this.items.items.filter((i) => i.id !== id);
    this.items.selected = null;
    this.items.layout(false);
    this.hands.lift(taken);
    this.refreshWorld();
    this.commit();
    this.announce();
  }

  setWater(l: Partial<WaterLook>) {
    Object.assign(this.look, l);
  }
  setLamp(on: boolean) {
    this.lampOn = on;
  }
  setPaused(p: boolean) {
    this.paused = p;
    if (!p) this.wake();
    // The last picture goes on under the next page, whose title stands where these words were.
    else if (this.words.sink() && this.shell) {
      this.shell.rim.value = 1;
      this.pipe.render(this.stage(), this.rig.camera, this.time, null);
    }
  }
  setReducedMotion(on: boolean) {
    this.motion = on ? 0.35 : 1;
    this.rig.still = on;
    this.hands.still = on;
  }

  // ---------------------------------------------------------------- pointer

  private listen() {
    const c = this.canvas,
      add = <K extends keyof HTMLElementEventMap>(
        t: K,
        f: (e: HTMLElementEventMap[K]) => void,
        o?: AddEventListenerOptions,
      ) => {
        c.addEventListener(t, f, o);
        this.cleanup.push(() => c.removeEventListener(t, f, o));
      };
    c.style.touchAction = "none";
    add("pointerdown", (e) => this.down(e));
    add("pointermove", (e) => this.move(e));
    add("pointerup", (e) => this.up(e));
    add("pointercancel", (e) => this.up(e));
    // With the keyboard the piece to place waits in the middle of the tank.
    add("focus", () => {
      if (!this.ghost && c.matches(":focus-visible")) this.moveGhost({ x: 0, z: 0 });
    });
    add("blur", () => this.dropGhost());
    add("pointerleave", () => {
      this.pointer.inside = false;
      this.pointer.ray = null;
      this.dropGhost();
    });
    const back = () => {
      this.relight();
      this.flow.restored();
      // The loss may have stopped the building halfway.
      if (this.design && !this.tankId) this.queue();
    };
    c.addEventListener("webglcontextrestored", back);
    this.cleanup.push(() => c.removeEventListener("webglcontextrestored", back));
    add("contextmenu", (e) => e.preventDefault());
    add(
      "wheel",
      (e) => {
        e.preventDefault();
        if (this.ghost) {
          this.ghostTurn += Math.max(-100, Math.min(100, e.deltaY)) * 0.0015;
          this.moveGhost();
          return;
        }
        this.rig.zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0012));
      },
      { passive: false },
    );
    const typing = () => {
      const a = document.activeElement;
      return (
        a instanceof HTMLInputElement ||
        a instanceof HTMLTextAreaElement ||
        a instanceof HTMLSelectElement ||
        (a instanceof HTMLElement && a.isContentEditable)
      );
    };
    const kd = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typing() || e.ctrlKey || e.metaKey || e.altKey) return;
      delete c.dataset.pointed;
      const at = document.activeElement,
        // Nothing in particular has the focus, or the page around the picture, as after following a link to it.
        here = !!at?.contains(c);
      if (this.rig.mode === "dive" && /^(Key[WASDEQC]|Arrow|Space|Shift)/.test(e.code)) {
        // The button that starts the dive keeps the focus, so swimming works from there too. Space still presses it.
        if (!here && (e.code === "Space" || at?.closest("dialog, [popover]"))) return;
        this.rig.keys.add(e.code);
        e.preventDefault();
      } else if (here && this.key(e)) e.preventDefault();
    };
    const ku = (e: KeyboardEvent) => this.rig.keys.delete(e.code);
    const blur = () => this.rig.keys.clear();
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    this.cleanup.push(() => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
    });
  }

  /** One step in the tank per key: for the item in hand, or else for the view. False when the key means nothing here. */
  private key(e: KeyboardEvent): boolean {
    const placing = this.tool.type === "place",
      item = this.ghost ?? this.items.items.find((x) => x.id === this.items.selected),
      arrow = ARROWS[e.code],
      turn = e.code === "BracketLeft" ? -0.13 : e.code === "BracketRight" ? 0.13 : 0;
    if (e.code === "Enter" || e.code === "Space") return e.repeat || this.act(e.shiftKey);
    if (arrow && (item || placing)) {
      const at = item ? this.drawn(item) : { x: 0, z: 0 },
        step = item ? (e.shiftKey ? 0.02 : 0.005) : 0,
        to = this.within(at.x + arrow[0] * step, at.z + arrow[1] * step);
      if (placing) this.moveGhost(to);
      else if (item) this.patch(item.id, to);
    } else if (turn && item) {
      if (placing) {
        this.ghostTurn += turn;
        this.moveGhost(this.pointer.ray ? undefined : this.drawn(item));
      } else this.patch(item.id, { rotY: item.rotY + turn });
    } else if (item && !placing && (e.code === "Delete" || e.code === "Backspace"))
      this.deleteSelected();
    else if (item && !placing && e.code === "Escape") this.select(null);
    else if (arrow) this.rig.drag(-arrow[0] * 40, -arrow[1] * 40, false);
    else if (/^[-+=]$/.test(e.key)) this.rig.zoom(e.key === "-" ? 1.12 : 1 / 1.12);
    else return false;
    return true;
  }

  /** Enter does what a tap does, in the middle of the picture. While decorating it goes from item to item. */
  private act(back: boolean): boolean {
    const { type } = this.tool,
      b = this.canvas.getBoundingClientRect();
    if (type === "place") this.placeAt(null);
    else if (type === "arrange") {
      const row = this.items.items.toSorted((a, z) => this.drawn(a).x - this.drawn(z).x),
        at = row.findIndex((i) => i.id === this.items.selected),
        next = at < 0 ? (back ? -1 : 0) : (at + (back ? -1 : 1)) % row.length;
      this.choose(row.at(next)?.id ?? null);
    } else if (type === "feed" || type === "ink" || type === "touch") {
      this.pointer.ray = this.rayAt({
        clientX: b.left + b.width / 2,
        clientY: b.top + b.height / 2,
      });
      if (type === "touch") this.poke();
      else this.pour();
    } else return false;
    return true;
  }

  private within(x: number, z: number) {
    const { L, W } = this.dims;
    return {
      x: Math.max(-L / 2 + 0.01, Math.min(L / 2 - 0.01, x)),
      z: Math.max(-W / 2 + 0.01, Math.min(W / 2 - 0.01, z)),
    };
  }

  private rayAt(e: { clientX: number; clientY: number }): Ray | null {
    const b = this.canvas.getBoundingClientRect(),
      p = this.pointer;
    p.x = e.clientX - b.left;
    p.y = e.clientY - b.top;
    return this.shell
      ? this.sight.into(p.x, p.y, b.width, b.height, this.rig.camera, this.shell)
      : null;
  }

  private down(e: PointerEvent) {
    this.canvas.setPointerCapture(e.pointerId);
    // The frame around the picture tells where the keyboard is, so it goes until the next key.
    this.canvas.dataset.pointed = "";
    this.canvas.focus({ preventScroll: true });
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.touches.size === 2) {
      this.pinch = this.spread();
      this.pointer.down = false;
      this.endStroke();
      if (this.dragging && this.pointer.moved > 3) {
        this.commit();
        this.announce();
      }
      this.dragging = null;
      this.dropGhost();
      return;
    }
    const p = this.pointer;
    p.ray = this.rayAt(e);
    p.down = true;
    p.moved = 0;
    p.since = performance.now();
    p.touch = e.pointerType === "touch";
    p.id = e.pointerId;
    p.button = e.button;
    p.inside = true;
    p.empty = false;
    if (this.tool.type === "place" && e.button === 0) this.moveGhost();
    if (this.tool.type === "arrange" && e.button === 0 && this.live) {
      const hit = this.grab() ?? (p.touch ? this.near() : null);
      if (hit) {
        // A finger may be the first of a pinch, so what it touches is only selected once it slides or lifts.
        if (!p.touch) this.choose(hit.id);
        this.dragging = { item: hit, off: this.offset(hit) };
      } else p.empty = true;
    }
    if (this.tool.type === "touch") this.poke();
  }

  private poke() {
    const p = this.pointer;
    if (!p.ray) return;
    p.tap = 1;
    const { face, origin } = p.ray;
    if (face === "top") {
      this.waves.splat(origin.x, origin.z, 0.011, -0.42);
      this.hands.pass(origin.x, origin.z, 0.02, true);
    }
    // A knock on the pane reaches the water behind it.
    else this.waves.splat(origin.x * 0.97, origin.z * 0.94, 0.02, -0.07);
    this.emit("touch", face === "top" ? "surface" : "glass");
  }

  /** Lets food or ink into the water where the pointer is. */
  private pour() {
    const p = this.pointer,
      ray = p.ray;
    if (this.tool.type === "feed") {
      const { L, W, water } = this.dims,
        at = ray
          ? ray.face === "top"
            ? ray.origin
            : Sight.middle(ray, this.shell!, this.floorAt)
          : new Vector3((p.x / this.canvas.clientWidth - 0.5) * L, 0, 0);
      this.food.drop(
        this.tool.food,
        at.x,
        Math.max(-W * 0.3, Math.min(W * 0.35, at.z)),
        water,
        L,
        W,
        this.motion < 1,
      );
    } else if (this.tool.type === "ink" && ray)
      this.inks.push({
        p: Sight.middle(ray, this.shell!, this.floorAt),
        colour: new Color(this.tool.colour),
        left: INK_S,
      });
  }

  /** The item under the pointer: first whatever stands out of the water, then what is seen through it. */
  private grab(): PlacedItem | null {
    const p = this.pointer,
      { clientWidth: w, clientHeight: h } = this.canvas;
    const dry = this.sight.straight(p.x, p.y, w, h, this.rig.camera),
      over = this.items.pick(dry);
    if (over && dry.ray.origin.y + dry.ray.direction.y * over.distance > this.dims.water)
      return over.item;
    if (!this.shell || !this.bed) return null;
    p.ray = this.sight.into(p.x, p.y, w, h, this.rig.camera, this.shell);
    if (!p.ray) return null;
    // Nothing can be picked through the substrate.
    const b = Sight.bed(p.ray, this.shell, this.bed.height);
    if (b && b.y - this.bed.height(b.x, b.z) < 0.003)
      this.sight.caster.far = b.distanceTo(p.ray.origin) + 0.005;
    return this.items.pick(this.sight.caster)?.item ?? null;
  }

  /** What a finger touches when its middle has just missed, for example between the arms of a root. */
  private near(): PlacedItem | null {
    const p = this.pointer,
      { x, y, ray } = p;
    let found: PlacedItem | null = null;
    for (let k = 0; k < 6 && !found; k++) {
      p.x = x + Math.cos((k * Math.PI) / 3) * FINGER_PX;
      p.y = y + Math.sin((k * Math.PI) / 3) * FINGER_PX;
      found = this.grab();
    }
    Object.assign(p, { x, y, ray });
    return found;
  }

  /** The spot an item takes when the pointer is here: the surface for floating plants, the bed for everything else. */
  private spot(i: { kind: PlacedItem["kind"]; asset: string }): Vector3 | null {
    const ray = this.pointer.ray;
    if (!ray || !this.shell || !this.bed) return null;
    if (this.items.entry(i)?.kind === "floating") {
      if (ray.face === "top") return ray.origin.clone();
      const { y } = ray.direction;
      if (y > 1e-3)
        return ray.origin
          .clone()
          .addScaledVector(ray.direction, (this.dims.water - ray.origin.y) / y);
    }
    return Sight.bed(ray, this.shell, this.bed.height);
  }

  private offset(i: PlacedItem): { x: number; z: number } | null {
    const at = this.spot(i),
      own = this.drawn(i);
    return at && { x: own.x - at.x, z: own.z - at.z };
  }
  private floorAt = (x: number, z: number) => this.bed?.height(x, z) ?? 0;

  private spread() {
    const [a, b] = [...this.touches.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private move(e: PointerEvent) {
    const p = this.pointer,
      was = this.touches.get(e.pointerId);
    if (was && this.touches.size === 2) {
      const mid = () => {
        const [a, b] = [...this.touches.values()];
        return [(a.x + b.x) / 2, (a.y + b.y) / 2];
      };
      const [mx, my] = mid();
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const s = this.spread(),
        [nx, ny] = mid();
      this.rig.zoom(this.pinch / Math.max(20, s));
      this.rig.drag(nx - mx, ny - my, true);
      this.pinch = s;
      return;
    }
    const dx = was ? e.clientX - was.x : 0,
      dy = was ? e.clientY - was.y : 0;
    if (was) this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    p.ray = this.rayAt(e);
    p.inside = true;
    if (p.down) p.moved += Math.abs(dx) + Math.abs(dy);
    if (this.tool.type === "place") {
      this.moveGhost();
      // A finger that slides carries the item along; the view stays put.
      if (e.pointerType === "touch") return;
    }
    if (!p.down) return;
    const drag = this.dragging;
    if (drag) {
      drag.off ??= this.offset(drag.item);
      const at = this.spot(drag.item);
      if (at && drag.off && p.moved > 3) {
        if (this.items.selected !== drag.item.id) this.choose(drag.item.id);
        const n = this.within(at.x + drag.off.x, at.z + drag.off.z);
        this.patch(drag.item.id, { ...n, ...this.perch(drag.item) }, false);
        this.announce();
      }
      return;
    }
    const busy =
      this.tool.type === "sculpt" ||
      (this.tool.type === "touch" && p.ray !== null && p.button === 0);
    if (!busy || p.button !== 0) this.rig.drag(dx, dy, p.button !== 0 || e.shiftKey);
  }

  /** Climbing plants settle on whatever stone or wood is under the pointer. */
  private perch(item: PlacedItem): { y?: number; x?: number; z?: number } {
    const kind = this.items.entry(item)?.kind;
    if (kind !== "epiphyte" && kind !== "moss") return {};
    const best = this.items.surfaceUnder(this.sight.caster, item.id);
    if (!best) return { y: 0 };
    return { x: best.x, z: best.z, y: Math.max(0, best.y - this.floorAt(best.x, best.z) - 0.004) };
  }

  /** Saves the bed after a stroke that changed it. */
  private endStroke() {
    if (!this.stroke || !this.bed) return;
    this.stroke = false;
    this.items.layout();
    if (!this.live) return;
    this.keys.set("bed", "");
    this.emit("sculpt", this.bed.values);
  }

  private up(e: PointerEvent) {
    const p = this.pointer,
      held = p.down && p.id === e.pointerId && e.type === "pointerup",
      click = held && p.moved < 6;
    this.touches.delete(e.pointerId);
    if (p.id !== e.pointerId) return;
    p.down = false;
    if (held && this.tool.type === "touch" && p.ray?.face === "top")
      this.hands.drip(p.ray.origin.x, p.ray.origin.z);
    if (this.dragging) {
      if (p.moved > 3) {
        this.refreshWorld();
        this.commit();
        this.announce();
      } else if (held) this.choose(this.dragging.item.id);
      this.dragging = null;
      return;
    }
    this.endStroke();
    if (this.tool.type === "place") {
      if (e.button === 0 && (click || (held && e.pointerType === "touch"))) this.placeAt(e);
      return;
    }
    if (!click || e.button !== 0) return;
    if (this.tool.type === "feed" || this.tool.type === "ink") this.pour();
    else if (this.tool.type === "arrange" && p.empty) this.select(null);
    else if (this.tool.type === "none") {
      const i = p.ray ? this.nearest(p.ray) : -1;
      this.emit("fish", i >= 0 ? this.info(i) : null);
      this.hovered = i;
    }
  }

  private ghostTurn = 0;
  /** Shows the piece in hand at the pointer, or where the arrow keys have taken it. */
  private moveGhost(to?: { x: number; z: number }) {
    if (this.tool.type !== "place") return;
    const at = this.live ? (to ?? this.spot(this.tool)) : null;
    if (!at) {
      this.dropGhost();
      return;
    }
    const n = this.within(at.x, at.z);
    if (!this.ghost)
      this.ghost = {
        id: `ghost-${crypto.randomUUID()}`,
        kind: this.tool.kind,
        asset: this.tool.asset,
        ...(this.tool.plantId && { plantId: this.tool.plantId }),
        x: n.x,
        z: n.z,
        y: 0,
        // No two plants or stones look alike. Ornaments face the viewer and equipment goes on the back glass.
        rotY: /plant|hardscape/.test(this.tool.kind) ? Math.random() * 6.28 : 0,
        tiltX: 0,
        tiltZ: 0,
        scale: 1,
        seed: Math.floor(Math.random() * 1000),
      };
    this.ghost = {
      ...this.ghost,
      ...n,
      y: 0,
      ...(to ? {} : this.perch(this.ghost)),
      rotY: this.ghost.rotY + this.ghostTurn,
    };
    this.ghostTurn = 0;
    const g = this.ghost;
    void this.items.prepare(`${g.kind}/${g.asset}`).then(() => {
      if (this.ghost?.id !== g.id) return;
      this.items.items = [...this.items.items.filter((i) => i.id !== g.id), this.ghost];
      this.items.selected = g.id;
      this.items.layout(false);
    });
  }

  /** Placing needs to know what kind of thing it is, so a first tap waits for the model. */
  private placeAt(e: PointerEvent | null) {
    const tool = this.tool;
    if (tool.type !== "place") return;
    void this.items.prepare(`${tool.kind}/${tool.asset}`).then(() => {
      if (this.tool !== tool || this.disposed) return;
      if (e) {
        this.pointer.ray = this.rayAt(e);
        this.moveGhost();
      } else if (!this.ghost) this.moveGhost({ x: 0, z: 0 });
      const at = this.ghost && this.drawn(this.ghost);
      this.place();
      if (e?.pointerType === "touch") this.pointer.ray = null;
      // The next plant of a group waits beside the last one.
      if (!e && at && this.tool === tool) this.moveGhost(this.within(at.x + 0.04, at.z));
    });
  }

  private place() {
    const g = this.ghost;
    if (!g || !this.live) return;
    this.ghost = null;
    const item = { ...g, ...this.drawn(g), id: crypto.randomUUID() };
    this.items.items = [...this.items.items.filter((i) => i.id !== g.id), item];
    this.items.selected = null;
    this.items.layout(false);
    this.hands.drop([item]);
    this.refreshWorld();
    this.commit();
  }

  private nearest(ray: Ray): number {
    const l = this.life;
    if (!l) return -1;
    let best = -1,
      score = 1;
    for (let i = 0; i < l.count; i++) {
      const o = i * 3,
        x = l.position[o] - ray.origin.x,
        y = l.position[o + 1] - ray.origin.y,
        z = l.position[o + 2] - ray.origin.z,
        t = x * ray.direction.x + y * ray.direction.y + z * ray.direction.z;
      if (t < 0) continue;
      const d = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)),
        s = d / (0.006 + l.size[i] * 0.45);
      if (s < score) {
        score = s;
        best = i;
      }
    }
    return best;
  }

  private info(i: number) {
    const l = this.life!,
      o = i * 3;
    return {
      instance: i,
      speciesId: this.stock[l.stockIndex[i]]?.species.id ?? "",
      mood: l.moodName(i),
      hunger: l.hunger[i],
      screen: this.screenOf(new Vector3(l.position[o], l.position[o + 1], l.position[o + 2])),
    };
  }

  // ---------------------------------------------------------------- frame

  async built() {
    await this.job;
    // The frame that shows it, and the one after which that is on the screen.
    for (let n = 0; n < 2; n++) await new Promise((next) => requestAnimationFrame(next));
  }

  /** Starts the frames again after a rest. */
  private wake() {
    if (this.frame || !this.ready || this.disposed) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (t: number) => {
    this.frame = 0;
    if (this.disposed || !this.shell || !this.life) return;
    // While it is paused only a new size asks for a frame.
    if (!this.paused) this.frame = requestAnimationFrame(this.tick);
    if (this.holds) return;
    this.warm.begin();
    const raw = Math.max(0, Math.min(0.25, (t - this.last) / 1000));
    this.last = t;
    const sized = this.sized || window.devicePixelRatio !== this.seenDpr;
    if (sized) {
      this.sized = false;
      this.resize();
    }
    if (this.paused) {
      if (sized) {
        this.rig.update(0, this.flow.sample);
        this.pipe.render(this.stage(), this.rig.camera, this.time, null);
      }
      return;
    }
    if (this.adapt(raw) && !sized) return;
    this.step(Math.min(raw, 1 / 20));
    this.pipe.render(this.stage(), this.rig.camera, this.time, null);
    this.report(t, raw);
  };

  private stage(): Stage {
    const s = this.shell!;
    return {
      room: this.roomScene,
      water: this.water,
      root: this.root,
      shell: s,
      casters: () => [...this.items.parts, ...this.animals.parts, ...(this.bed?.parts ?? [])],
      soft: [
        this.bubbles.mesh,
        this.dust.points,
        this.food.mesh,
        this.words.mesh,
        ...(this.backdrop ? [this.backdrop] : []),
        s.inside,
      ],
      emergent: this.items.group,
      above: (on) => this.items.setAbove(on) || this.words.mesh.visible || this.food.falling,
      air: this.drops.count ? [this.drops.mesh] : [],
      fine: this.bed ? [this.bed.grains, this.bed.grit.mesh].filter((m) => m !== null) : [],
      far: (on) => this.setFar(on),
      seeThrough: this.design?.scene.background.type === "clear",
      slow: this.slow.scale < 0.8,
    };
  }

  private step(dt: number) {
    const { r, shared: s, dims, flow, waves } = this,
      { L, W, water } = dims,
      p = this.pointer;
    this.time += dt;
    s.uTime.value = this.time;
    this.light(dt);
    if (this.rig.mode === "drift") this.calm = Math.min(1, this.calm + dt * 0.3);
    else this.calm = Math.max(0, this.calm - dt * 0.3);

    // Pointer in the water.
    let finger: { x: number; y: number; z: number; strength: number } | null = null;
    // The camera may move while the pointer rests, so the line of sight is found anew.
    if (p.ray && p.inside)
      p.ray = this.sight.into(
        p.x,
        p.y,
        this.canvas.clientWidth,
        this.canvas.clientHeight,
        this.rig.camera,
        this.shell!,
      );
    if (p.ray && p.inside) {
      p.prev.copy(p.at);
      p.at.copy(
        p.ray.face === "top" && this.tool.type === "touch"
          ? p.ray.origin
          : Sight.middle(p.ray, this.shell!, this.floorAt),
      );
      const v = p.prev.distanceTo(p.at) / Math.max(dt, 1e-3);
      p.speed += (Math.min(v, 2) - p.speed) * 0.3;
      if (this.tool.type === "touch") {
        finger = { x: p.at.x, y: p.at.y, z: p.at.z, strength: Math.max(p.tap, p.down ? 0.5 : 0) };
        if (p.speed > 0.02 && v < 4) {
          const k = Math.min(1.2, 0.35 / Math.max(dt, 0.008) / 60);
          flow.stir();
          flow.push({
            x: p.at.x,
            y: p.at.y,
            z: p.at.z,
            radius: 0.035,
            vx: ((p.at.x - p.prev.x) / dt) * 0.5 * k,
            vy: ((p.at.y - p.prev.y) / dt) * 0.5 * k,
            vz: ((p.at.z - p.prev.z) / dt) * 0.5 * k,
            grip: 0.5,
          });
          if (p.ray.face === "top")
            waves.splat(p.at.x, p.at.z, 0.009, -Math.min(0.22, p.speed * 0.28) * dt * 60);
        }
      } else if (this.tool.type === "none")
        finger = { x: p.at.x, y: p.at.y, z: p.at.z, strength: 0 };
      if (this.tool.type === "sculpt" && p.down && p.button === 0 && this.bed && this.live) {
        // A finger waits a moment, because it may be the first of a pinch.
        const sure = !p.touch || p.moved > 3 || performance.now() - p.since > 80,
          at = sure ? Sight.bed(p.ray, this.shell!, this.bed.height) : null;
        if (at) {
          this.bed.brush(at.x, at.z, this.tool.brush, this.tool.radiusCm, dt);
          this.hands.brush(at.x, at.z, this.tool.brush, this.tool.radiusCm / 100, dt);
          this.items.layout(false);
          this.stroke = true;
        }
      }
    }
    p.tap = Math.max(0, p.tap - dt * 3);

    // Animals.
    const life = this.life!;
    this.food.update(dt, water, this.floorAt, L, W, flow, waves);
    life.update(dt * (0.55 + 0.45 * this.motion), {
      light: Math.min(1, this.now.lamp + this.now.day * 0.35),
      time: this.time,
      food: this.food.list,
      pointer: finger,
      calm: this.calm,
    });
    this.animals.update(life, dt);
    this.hands.hold(this.dragging && p.moved > 3 ? this.dragging.item.id : null);
    this.items.veil = this.rig.wet ? 0.1 : 0;
    this.hands.step(dt);
    this.rim(dt);
    const n = life.wake(this.wakeOut, 12 - this.hands.pushes);
    for (let i = 0; i < n; i++) {
      const o = i * 7,
        w = this.wakeOut,
        size = w[o + 6];
      flow.push({
        x: w[o],
        y: w[o + 1],
        z: w[o + 2],
        radius: Math.max(0.018, size * 0.4),
        vx: w[o + 3] * 0.6,
        vy: w[o + 4] * 0.6,
        vz: w[o + 5] * 0.6,
        grip: Math.min(0.5, size * 4),
      });
    }

    // The jet makes a small, wandering upwelling near the outlet and drives slower currents
    // across the tank. Continuous forces are integrated over time, unlike a tap or a popping bubble.
    let current = 0;
    for (const j of this.jets) {
      flow.push({
        x: j.p.x + j.v.x * 0.05,
        y: j.p.y,
        z: j.p.z + j.v.z * 0.05,
        radius: j.r,
        vx: j.v.x,
        vy: j.v.y,
        vz: j.v.z,
        grip: 0.9,
      });
      const depth = water - j.p.y,
        strength = Math.exp(-depth * 14) * j.v.length() * this.motion,
        phase = this.time * 3.1 + j.p.x * 12,
        travel = 0.22 + 0.065 * Math.sin(phase),
        drift = 0.033 * Math.sin(phase * 1.73);
      current = Math.hypot(current, strength);
      waves.splat(
        j.p.x + j.v.x * travel + j.v.z * drift,
        j.p.z + j.v.z * travel - j.v.x * drift,
        j.r,
        strength * (3.1 + 1.6 * Math.sin(phase * 2.3)) * dt,
      );
    }
    this.bubbles.update(dt, water, flow, waves);
    this.dust.update(dt, L, water, W, flow);
    for (let i = this.inks.length - 1; i >= 0; i--) {
      // A drop is heavier than water. It shoots down, leaves a thread behind and curls up where it comes to rest.
      const k = this.inks[i],
        c = k.colour,
        speed = 0.26 * Math.exp((k.left - INK_S) / 0.55),
        f = 2 + 40 * speed;
      k.p.y = Math.max(this.floorAt(k.p.x, k.p.z) + 0.03, k.p.y - speed * dt);
      this.pipe.haze.value.setRGB(1, 1, 1);
      flow.addInk({
        x: k.p.x,
        y: k.p.y,
        z: k.p.z,
        radius: 0.015,
        r: c.r * f,
        g: c.g * f,
        b: c.b * f,
        cloud: 0.4,
      });
      flow.push({
        x: k.p.x,
        y: k.p.y,
        z: k.p.z,
        radius: 0.022,
        vx: 0,
        vy: -speed,
        vz: 0,
        grip: 0.5,
      });
      if ((k.left -= dt) <= 0) this.inks.splice(i, 1);
    }
    // The current is invisible detail on slow machines, so there it is solved every other frame.
    this.flowDt += dt;
    this.odd = !this.odd;
    const { silt, bed } = this,
      cloudy = silt.view.uSiltOn.value > 0 && bed !== null;
    flow.shed = cloudy ? { silt: silt.view.uSilt.value, bed: silt.view.uBedMap.value } : null;
    if (this.tier.id !== "low" || this.odd) {
      flow.step(r, this.flowDt);
      this.flowDt = 0;
    } else flow.skip();
    this.words.step(dt, waves, this.motion < 1, (x, z) => this.hands.pass(x, z, 0.03, true));
    this.shell!.rim.value = 1 - this.words.presence;
    waves.step(r, dt, Math.min(1.35, current * 5));
    s.uFlow.value = flow.velocity.read.texture;
    s.uFlowOn.value = 1;
    if (bed) silt.step(r, dt, bed.stirred, bed.chart);
    this.pipe.siltOn = silt.left > 0;
    if (cloudy) this.pipe.haze.value.setRGB(...bed.stirred.haze);
    this.pipe.dye.value = flow.dye.read.texture;
    this.pipe.dyeOn = flow.dyeActive > 0;
    const lit = this.now.lamp > 0.004;
    this.pipe.lit = lit;
    if (lit) this.caustics.render(r);
    else s.uCausticGain.value = 0;

    this.rig.update(dt, flow.sample);
    // Pixels that a metre has at a distance of one metre.
    this.dust.setPixelScale(
      ((this.pipe.res.value.y || 1080) / 2) * this.rig.camera.projectionMatrix.elements[5],
    );
    this.room.near.value = this.rig.clear;
    s.uVeil.value = this.rig.veil;
    this.pipe.post.focus = this.rig.focus;
    this.pipe.post.aperture =
      this.rig.mode === "orbit" ? 1 : this.rig.mode === "follow" ? 0.9 : 0.6;
  }

  /** The next frame takes in the light of the room anew. */
  private relight() {
    this.envKey = "";
    this.envAge = 1;
  }

  private tmp = new Color();
  /** The light in the room goes down before another one takes its place, and comes up again in there. */
  private dusk = false;
  /** Lamp, room light, water colour and exposure, eased towards the design. */
  private light(dt: number) {
    const d = this.design!,
      n = this.now,
      s = this.shared,
      sc = d.scene,
      k = 1 - Math.exp(-dt * 1.8);
    const to = (key: keyof typeof n, v: number) => {
      n[key] += (v - n[key]) * k;
    };
    const on =
      this.lampOn && sc.time !== "night"
        ? sc.lamp.intensity
        : sc.time === "night" && this.lampOn
          ? 0.3
          : 0;
    to("day", sc.time === "day" ? 1 : 0);
    to("evening", sc.time === "evening" ? 1 : sc.time === "night" ? 0.1 : 0);
    to("lamp", on);
    to("tannins", this.look.tannins);
    to("cloud", this.look.cloudiness);
    to("green", this.look.greenWater);
    to("algae", this.look.algae);
    // The tank is the brightest thing in the picture, unless it is the room that is being looked at.
    if (this.dusk) n.room *= Math.exp(-dt * 12);
    else to("room", ROOM[this.view.show]);
    // So near the surface the lamp is a white bar from edge to edge, and not what one should look at.
    to("face", this.view.show === "surface" ? 0.24 : 1);

    const key = `${n.day.toFixed(2)}|${n.evening.toFixed(2)}|${sc.roomId}`;
    this.envAge += dt;
    if (key !== this.envKey && this.envAge > 0.12) {
      this.envKey = key;
      this.envAge = 0;
      this.room.day.value.copy(this.dayWhite).multiplyScalar(n.day);
      this.room.evening.value.copy(this.eveningWhite).multiplyScalar(n.evening);
      const env = this.env.update(
        this.r,
        this.room.envDay,
        this.room.envEvening,
        this.room.day.value,
        this.room.evening.value,
      );
      this.roomScene.environment = env;
      this.water.environment = env as Texture;
    }
    this.roomLight
      .copy(this.dayMean)
      .multiply(this.dayWhite)
      .multiplyScalar(n.day)
      .add(this.tmp.copy(this.eveningMean).multiply(this.eveningWhite).multiplyScalar(n.evening));
    this.roomLuma = Math.max(
      0.004,
      this.roomLight.r * 0.2126 + this.roomLight.g * 0.7152 + this.roomLight.b * 0.0722,
    );
    // The camera exposes for the room in daylight and for the tank after dark.
    const target = (0.42 * n.day + 0.1 * n.evening + 0.02) / this.roomLuma,
      dark = Math.min(target, 40);
    n.exposure += (dark - n.exposure) * k;
    const e = Math.max(0.02, n.exposure);
    // Moonlight strips are blue, not merely cool white.
    if (sc.time === "night") this.lampBase.setRGB(0.3, 0.52, 1.15);
    else kelvinColour(sc.lamp.kelvin, this.lampBase);
    const power = (6 * n.lamp + 0.02) / e;
    s.uLamp.value.copy(this.lampBase).multiplyScalar(power);
    this.emission.copy(this.lampBase).multiplyScalar((3.4 * n.lamp * n.face) / e);
    this.lampRect.w = Math.min(60, 9 * n.lamp) / e;
    this.lampTint.value.copy(this.lampBase);
    this.room.day.value.copy(this.dayWhite).multiplyScalar(n.day * n.room);
    this.room.evening.value.copy(this.eveningWhite).multiplyScalar(n.evening * n.room);
    this.room.glow.value
      .copy(this.lampBase)
      .multiply(SPILL)
      .multiplyScalar(power * n.room * 0.14 * Math.min(2, (this.dims.L * this.dims.H) / 0.4));

    const a = s.uAbsorb.value,
      t = n.tannins,
      g = n.green;
    a.set(0.42 + 0.5 * t + 1.6 * g, 0.12 + 2.1 * t + 0.25 * g, 0.12 + 5.2 * t + 2.6 * g);
    s.uScatterDensity.value = 0.035 + 0.12 * t + 5.5 * n.cloud * n.cloud + 3.2 * g;
    const amb = s.uAmbTop.value
      .copy(this.lampBase)
      .multiplyScalar(power * 0.13)
      .add(this.tmp.copy(this.roomLight).multiplyScalar(0.5));
    s.uAmbBottom.value
      .copy(this.roomLight)
      .multiplyScalar(0.16)
      .add(this.tmp.copy(this.lampBase).multiplyScalar(power * 0.02));
    s.uAmbFront.value.copy(this.roomLight).multiplyScalar(0.4);
    const hue = this.tmp.setRGB(
      0.55 + 0.25 * t,
      0.85 - 0.15 * t + 0.1 * g,
      0.86 - 0.62 * t - 0.6 * g,
    );
    s.uScatter.value
      .set(amb.r * hue.r, amb.g * hue.g, amb.b * hue.b)
      .multiplyScalar(0.42 + 0.35 * n.cloud);
    s.uAlgae.value = n.algae;
    s.uSway.value = this.motion;
    s.uCausticGain.value = this.motion * Math.exp(-s.uScatterDensity.value * this.dims.water);
    this.pipe.shafts = 1;
    this.pipe.post.exposure = e * this.rig.fade * this.rig.fade;
    this.roomScene.environmentIntensity = 0.75 * n.room;
  }

  private report(t: number, dt: number) {
    if (this.followed >= 0 && this.life && this.followed >= this.life.count)
      this.setCamera("orbit");
    if (t - this.emitAt < 100) return;
    const span = t - this.emitAt;
    this.emitAt = t;
    const p = this.pointer;
    if (this.tool.type === "none" && !p.down) {
      const i = p.inside && p.ray ? this.nearest(p.ray) : -1,
        h = this.followed >= 0 ? this.followed : i;
      if (h >= 0 || this.hovered >= 0) {
        this.hovered = h;
        this.emit("fish", h >= 0 ? this.info(h) : null);
      }
      this.canvas.style.cursor = i >= 0 ? "pointer" : "grab";
    }
    if (this.items.selected && !this.ghost) this.announce();
    const jet = this.jets.reduce(
        (s, j) => s + Math.exp(-(this.dims.water - j.p.y) * 12) * j.v.length(),
        0,
      ),
      air = this.bubbles.emitters.reduce((s, e) => s + (e.size > 0.0008 ? e.rate : 0), 0);
    this.emit("ambience", {
      surface: Math.min(1, jet * 2.4),
      bubbles: Math.min(1, air / 90 + this.bubbles.burst * 0.04),
      underwater: this.pipe.post.underwater,
    });
    if ((this.statAt += span) > 900) {
      this.statAt = 0;
      this.emit("stats", {
        fps: Math.round(1 / Math.max(dt, 1e-3)),
        quality: this.tier.id,
        fish: this.life?.count ?? 0,
        triangles: this.r.info.render.triangles,
      });
    }
  }
  private statAt = 0;

  // ---------------------------------------------------------------- picture and end

  async screenshot(width = 2560): Promise<Blob> {
    await this.job;
    // Limited in width, height and area, so an upright phone does not run out of memory.
    const a = this.canvas.clientHeight / Math.max(1, this.canvas.clientWidth),
      top = Math.min(4096, this.r.capabilities.maxTextureSize),
      w0 = Math.min(width, top),
      k = Math.min(1, top / (w0 * a), Math.sqrt(9e6 / (w0 * w0 * a))),
      w = Math.max(2, Math.round(w0 * k)),
      h = Math.max(2, Math.round(w0 * a * k));
    const out = new WebGLRenderTarget(w, h, { type: UnsignedByteType, depthBuffer: false });
    this.pipe.resize(w, h);
    this.pipe.render(this.stage(), this.rig.camera, this.time, out);
    const px = new Uint8ClampedArray(w * h * 4);
    // The picture is read back while the tank keeps moving.
    this.resize();
    await this.r.readRenderTargetPixelsAsync(out, 0, 0, w, h, px);
    out.dispose();
    const c = new OffscreenCanvas(w, h),
      img = new ImageData(w, h);
    for (let y = 0; y < h; y++)
      img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    c.getContext("2d")!.putImageData(img, 0, 0);
    return c.convertToBlob({ type: "image/jpeg", quality: 0.94 });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    for (const f of this.cleanup) f();
    this.pipe.dispose();
    this.silt.dispose();
    this.waves.dispose();
    this.caustics.dispose();
    this.flow.dispose(this.r);
    this.env.dispose();
    this.emitter.dispose();
    this.animals.clear();
    this.bed?.dispose();
    this.shell?.dispose();
    this.r.dispose();
  }
}

export function createSim(canvas: HTMLCanvasElement): SimController {
  return new Engine(canvas);
}
