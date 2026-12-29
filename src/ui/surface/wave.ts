/** The physics of the water surface: a damped wave on a row of columns. No browser in here, so it can be tested. */
export class Wave {
  /** Distance between columns in CSS px. */
  static readonly STEP = 6;
  private static readonly DT = 1 / 240;
  /** Speed of the waves squared, in columns per second. */
  private static readonly TENSION = 7200;
  /** Pulls the whole surface back to level. */
  private static readonly GRAVITY = 26;
  private static readonly DAMPING = 1.6;
  /** Smooths steps between neighbours, which would otherwise ring. */
  private static readonly VISCOSITY = 14;

  /** Height of each column in px, positive is down as on the screen. */
  private height = new Float32Array(2);
  get heights(): Float32Array<ArrayBuffer> {
    return this.height;
  }
  private speed = new Float32Array(2);
  private width = Wave.STEP;
  private owed = 0;

  resize(width: number): void {
    this.width = Math.max(Wave.STEP, width);
    const count = Math.ceil(this.width / Wave.STEP) + 1;
    if (count === this.height.length) return;
    this.height = new Float32Array(count);
    this.speed = new Float32Array(count);
  }

  /** Pushes the water down (or up, when negative) around x. `speed` is in px per second. */
  push(x: number, speed: number, radius: number): void {
    const centre = x / Wave.STEP;
    const reach = Math.max(1, radius / Wave.STEP);
    const last = Math.min(this.speed.length - 1, Math.ceil(centre + 3 * reach));
    for (let i = Math.max(0, Math.floor(centre - 3 * reach)); i <= last; i++) {
      const d = (i - centre) / reach;
      // What goes down in the middle comes up around it, so no water appears or vanishes.
      this.speed[i] += speed * (1 - d * d) * Math.exp((-d * d) / 2);
    }
  }

  /** One side down and the other up, as when a tank is nudged. */
  tilt(speed: number): void {
    const last = this.speed.length - 1;
    for (let i = 0; i <= last; i++) this.speed[i] += speed * Math.cos((Math.PI * i) / last);
  }

  at(x: number): number {
    const f = Math.min(this.height.length - 1.001, Math.max(0, x / Wave.STEP));
    const i = Math.floor(f);
    return this.height[i] + (this.height[i + 1] - this.height[i]) * (f - i);
  }

  slope(x: number): number {
    return (this.at(x + Wave.STEP) - this.at(x - Wave.STEP)) / (2 * Wave.STEP);
  }

  /** Returns false once the surface is still. */
  advance(seconds: number): boolean {
    const { height: h, speed: v } = this;
    const last = h.length - 1;
    this.owed += seconds;
    while (this.owed >= Wave.DT) {
      this.owed -= Wave.DT;
      for (let i = 0; i <= last; i++) {
        const a = i ? i - 1 : Math.min(1, last);
        const b = i < last ? i + 1 : Math.max(0, last - 1);
        v[i] +=
          (Wave.TENSION * (h[a] + h[b] - 2 * h[i]) -
            Wave.GRAVITY * h[i] -
            Wave.DAMPING * v[i] +
            Wave.VISCOSITY * (v[a] + v[b] - 2 * v[i])) *
          Wave.DT;
      }
      for (let i = 0; i <= last; i++) h[i] += v[i] * Wave.DT;
    }
    let energy = 0;
    for (let i = 0; i <= last; i++)
      energy = Math.max(energy, Math.abs(h[i]), Math.abs(v[i]) * 0.05);
    if (energy > 0.06) return true;
    this.still();
    return false;
  }

  still(): void {
    this.height.fill(0);
    this.speed.fill(0);
    this.owed = 0;
  }

  /** The surface from x = 0 to the full width as an SVG path around y = 0. */
  path(): string {
    let d = "";
    const last = this.height.length - 1;
    for (let i = 0; i <= last; i++) {
      const x = Math.min(this.width, i * Wave.STEP);
      d += `${i ? "L" : "M"}${x} ${this.height[i].toFixed(2)}`;
    }
    return d;
  }
}
