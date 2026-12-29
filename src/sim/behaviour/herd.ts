/** Most animals one tank can show. Larger stocks are thinned in proportion. */
export const CAPACITY = 1024;

/** How an animal is carried by the world at the moment. */
export const Mode = {
  /** Free in the water. */
  swim: 0,
  /** Following the substrate. */
  ground: 1,
  /** Holding on to glass, rock or floor, any way up. */
  cling: 2,
} as const;

type Column = Float32Array | Int32Array | Int16Array | Int8Array | Uint16Array | Uint8Array;

/**
 * Every number the simulation keeps per animal, one typed array each, so stepping never allocates and
 * the renderer can read positions straight from the source. The arrays keep their identity for life.
 */
export class Herd {
  count = 0;
  private readonly columns: { data: Column; stride: number }[] = [];

  private floats(stride = 1): Float32Array {
    const data = new Float32Array(CAPACITY * stride);
    this.columns.push({ data, stride });
    return data;
  }
  private track<T extends Column>(data: T): T {
    this.columns.push({ data, stride: 1 });
    return data;
  }

  // Read by the renderer.
  readonly stockIndex = this.track(new Uint16Array(CAPACITY));
  readonly size = this.floats();
  readonly position = this.floats(3);
  readonly velocity = this.floats(3);
  readonly forward = this.floats(3);
  readonly up = this.floats(3);
  readonly bend = this.floats();
  readonly phase = this.floats();
  readonly amplitude = this.floats();
  readonly pectoral = this.floats();
  readonly mood = this.track(new Uint8Array(CAPACITY));
  readonly hunger = this.floats();
  /** How far above its place it is still drawn while a hand lets it in or takes it out, m. */
  readonly lift = this.floats();
  /** Seconds until it is let in, and out of sight until then. */
  readonly wait = this.floats();
  /** 1 while a net takes it out. */
  readonly going = this.track(new Uint8Array(CAPACITY));

  // Body.
  readonly mode = this.track(new Uint8Array(CAPACITY));
  readonly yaw = this.floats();
  readonly pitch = this.floats();
  readonly roll = this.floats();
  readonly turn = this.floats();
  readonly tilt = this.floats();
  /** Speed along the body axis, m/s, never negative. */
  readonly speed = this.floats();
  /** Slow translation that is not swimming: pectoral sculling, sinking, current, a shrimp's tail flip. */
  readonly drift = this.floats(3);
  readonly current = this.floats(3);
  /** Speed at which the running kick ends, 0 while gliding. */
  readonly kick = this.floats();
  readonly beat = this.floats();
  /** Side chosen for a turn on the spot, 0 when free to choose. */
  readonly side = this.track(new Int8Array(CAPACITY));

  // Intention, set by the mind and followed by the body.
  /** Smoothed heading wish, unit length. */
  readonly wish = this.floats(3);
  readonly wishSpeed = this.floats();
  /** 1 to stay at `goal` on the fins, 0 to travel. */
  readonly hold = this.track(new Uint8Array(CAPACITY));
  readonly goal = this.floats(3);
  /** 1 while flying to a surface it wants to hold on to. */
  readonly landing = this.track(new Uint8Array(CAPACITY));

  // Mind.
  readonly timer = this.floats();
  /** 1 while sleeping, or on the way to bed. */
  readonly abed = this.track(new Uint8Array(CAPACITY));
  readonly home = this.floats(3);
  readonly boldness = this.floats();
  /** Size relative to the species' adult size. */
  readonly build = this.floats();
  /** Smooth wandering of the heading, sideways and vertical, and the values it is easing towards. */
  readonly noiseA = this.floats();
  readonly noiseB = this.floats();
  readonly gustA = this.floats();
  readonly gustB = this.floats();
  readonly habit = this.floats();
  /** Seconds until a noticed fright is acted on, 0 when calm. */
  readonly react = this.floats();
  readonly fright = this.floats(3);
  readonly breath = this.floats();
  /** Seconds until it cares about rivals or play again. */
  readonly cooldown = this.floats();
  /** Seconds until the mouth is empty. */
  readonly chew = this.floats();
  /** Everyday speed multiplier for the current activity, 0 to stay put. */
  readonly pace = this.floats();
  readonly noticed = this.floats();
  readonly partner = this.track(new Int16Array(CAPACITY));
  readonly meal = this.track(new Int16Array(CAPACITY));
  readonly ripple = this.floats();

  /** Rearrange animals: slot i takes the state of from[i]; slots with from[i] < 0 are cleared. */
  permute(from: Int32Array, count: number): void {
    for (const { data, stride } of this.columns) {
      const old = data.slice();
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < stride; k++)
          data[i * stride + k] = from[i] < 0 ? 0 : old[from[i] * stride + k];
      }
    }
    this.count = count;
  }
}
