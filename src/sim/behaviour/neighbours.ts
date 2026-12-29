import type { Field } from "./field.ts";

const CELL = 0.09;

/** Uniform grid over the tank, refilled every step by a counting sort. Allocates only when the tank changes. */
export class NeighbourGrid {
  /** Animals sorted by cell. */
  readonly items: Int32Array;
  start = new Int32Array(2);
  nx = 1;
  ny = 1;
  nz = 1;
  private cellOf: Int32Array;
  private halfLength = 0;
  private halfWidth = 0;

  constructor(capacity: number) {
    this.items = new Int32Array(capacity);
    this.cellOf = new Int32Array(capacity);
  }

  fit(field: Field): void {
    this.halfLength = field.halfLength;
    this.halfWidth = field.halfWidth;
    this.nx = Math.max(1, Math.ceil((2 * field.halfLength) / CELL));
    this.ny = Math.max(1, Math.ceil(field.waterY / CELL));
    this.nz = Math.max(1, Math.ceil((2 * field.halfWidth) / CELL));
    this.start = new Int32Array(this.nx * this.ny * this.nz + 1);
  }

  x(v: number): number {
    const c = Math.floor((v + this.halfLength) / CELL);
    return c < 0 ? 0 : c >= this.nx ? this.nx - 1 : c;
  }
  y(v: number): number {
    const c = Math.floor(v / CELL);
    return c < 0 ? 0 : c >= this.ny ? this.ny - 1 : c;
  }
  z(v: number): number {
    const c = Math.floor((v + this.halfWidth) / CELL);
    return c < 0 ? 0 : c >= this.nz ? this.nz - 1 : c;
  }

  fill(position: Float32Array, count: number): void {
    const { start, cellOf, items } = this;
    start.fill(0);
    for (let i = 0; i < count; i++) {
      const c =
        (this.z(position[i * 3 + 2]) * this.ny + this.y(position[i * 3 + 1])) * this.nx +
        this.x(position[i * 3]);
      cellOf[i] = c;
      start[c]++;
    }
    let sum = 0;
    for (let c = 0; c < start.length; c++) {
      sum += start[c];
      start[c] = sum;
    }
    for (let i = count - 1; i >= 0; i--) items[--start[cellOf[i]]] = i;
  }
}
