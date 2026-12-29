import { ShaderMaterial, Texture } from "three";
import type { Camera, Material, Mesh, Scene, WebGLProgram, WebGLRenderer } from "three";

/** What one frame may spend on getting ready, ms. The rest of it belongs to what moves meanwhile. */
const PORTION = 7;
const frame = () => new Promise((next) => requestAnimationFrame(next));
/** The types leave this out. */
const isReady = (p: WebGLProgram) => (p as { isReady?: () => boolean }).isReady?.() ?? true;

/**
 * Keeps the picture moving while something new comes in. The driver builds programs on the side, but whoever draws with
 * one before it is done waits for it, a tenth of a second and more. The same goes for a dozen pictures in one frame.
 */
export class Warm {
  private readonly r: WebGLRenderer;
  private readonly real: WebGLRenderer["renderBufferDirect"];
  /** What has been drawn, or can be at once. */
  private readonly known = new WeakMap<Material, WeakSet<object>>();
  private readonly sent = new WeakSet<Texture>();
  private spent = 0;

  constructor(r: WebGLRenderer) {
    this.r = r;
    this.real = r.renderBufferDirect.bind(r);
    this.patient();
  }

  /** A thing is drawn from the frame on in which that takes no waiting. Passes over the whole picture never wait. */
  private patient() {
    this.r.renderBufferDirect = (camera, scene, shape, material, object, group) => {
      const seen = this.known.get(material);
      if (!seen?.has(object) && !(material instanceof ShaderMaterial)) {
        if (!this.ready(object, material, camera, scene as Scene)) return;
        if (seen) seen.add(object);
        else this.known.set(material, new WeakSet([object]));
      }
      this.real(camera, scene, shape, material, object, group);
    };
  }

  /** A new frame has a new portion. */
  begin() {
    this.spent = 0;
  }

  private ready(object: object, material: Material, camera: Camera, scene: Scene | null): boolean {
    if (this.spent > PORTION) return false;
    const from = performance.now(),
      own = this.r.properties.get(material) as { programs?: Map<string, WebGLProgram> };
    if (!own.programs) this.r.compile(object as Mesh, camera, scene);
    const built = [...(own.programs?.values() ?? [])].every(isReady),
      sent = built && this.send(Object.values(material), from);
    this.spent += performance.now() - from;
    return sent;
  }

  /** Puts pictures on the card, as many as fit. Says whether that was all of them. */
  private send(things: unknown[], from: number): boolean {
    for (const t of things) {
      if (!(t instanceof Texture) || this.sent.has(t)) continue;
      if (this.spent + performance.now() - from > PORTION) return false;
      this.r.initTexture(t);
      this.sent.add(t);
    }
    return true;
  }

  /**
   * Gets things ready that replace others, so that these can stay until then. Without it there would be nothing in
   * their place for a moment.
   */
  async prepare(things: Mesh[], pictures: Texture[], camera: Camera, scene: Scene): Promise<void> {
    const left = [...pictures];
    // Goes on by itself while the picture is paused.
    const next = async () => {
      await frame();
      this.begin();
    };
    for (const thing of things) {
      const m = thing.material as Material;
      const until = performance.now() + 3000;
      while (!this.ready(thing, m, camera, scene) && performance.now() < until) await next();
      left.push(...Object.values(m).filter((t) => t instanceof Texture));
    }
    while (!this.send(left, performance.now())) await next();
  }

  /**
   * Gets everything that `draw` needs onto the graphics card without a long stop, however much it is: first the
   * programs, then the pictures and shapes. `draw` is asked for one picture after the other, and each takes in as much
   * that is new as fits into its portion. So nothing it uses is forgotten. `tell` gets the share that is done, 0 to 1,
   * and says whether to go on.
   */
  async all(draw: () => void, tell: (share: number) => boolean): Promise<void> {
    const { r, real } = this;
    const each = async (what: typeof real, share: (count: number) => number): Promise<number> => {
      const done = new Set<string>();
      for (let whole = false; !whole && tell(share(done.size)); await frame()) {
        let until = 0;
        whole = true;
        r.renderBufferDirect = (camera, scene, shape, material, object, group) => {
          const id = `${object.id} ${shape.id} ${material.id} ${material.side}`;
          if (done.has(id)) return;
          const now = performance.now();
          until ||= now + PORTION;
          if (now > until) {
            whole = false;
            return;
          }
          done.add(id);
          what(camera, scene, shape, material, object, group);
        };
        try {
          draw();
        } finally {
          this.patient();
        }
      }
      return done.size;
    };
    const parts = await each(
      (camera, scene, _shape, _material, object) => r.compile(object, camera, scene),
      (count) => Math.min(0.18, count / 700),
    );
    const programs = r.info.programs ?? [];
    for (;;) {
      const built = programs.filter(isReady).length;
      if (!tell(0.18 + (0.22 * built) / programs.length) || built === programs.length) break;
      await frame();
    }
    // The large things come first: half of them take nine tenths of the time.
    await each(real, (count) => 1 - 0.6 * Math.max(0, 1 - count / parts) ** 3);
  }
}
