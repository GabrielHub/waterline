import type { Rng } from "./rng.ts";
import type { World } from "./types.ts";
import { length3 } from "./maths.ts";

const FLOOR_STEP = 0.0125;
const CELL = 0.08;

/** Answers written by Field.surface(). */
export interface SurfaceHit {
  /** Distance to the nearest solid, creases rounded off, metres. */
  distance: number;
  nx: number;
  ny: number;
  nz: number;
}

/**
 * The tank as the animals sense it: a cached floor, rocks sorted into cells, and one smooth distance
 * to "anything you could hold on to". Rebuilt when the world changes, read-only while swimming.
 */
export class Field {
  readonly halfLength: number;
  readonly halfWidth: number;
  readonly waterY: number;
  readonly rocks: Float32Array;
  readonly rockCount: number;
  readonly cover: Float32Array;
  readonly coverCount: number;
  /** Indices of rocks found by the last gather(). */
  readonly near: Int32Array;
  readonly hit: SurfaceHit = { distance: 0, nx: 0, ny: 1, nz: 0 };
  readonly world: World;

  private readonly floorHeights: Float32Array;
  private readonly floorCols: number;
  private readonly floorRows: number;
  private readonly floorScaleX: number;
  private readonly floorScaleZ: number;

  private readonly nx: number;
  private readonly ny: number;
  private readonly nz: number;
  private readonly cellStart: Int32Array;
  private readonly cellItems: Int32Array;
  private readonly seen: Int32Array;
  private readonly plants = new Map<number, number[]>();
  private query = 0;

  constructor(world: World) {
    this.world = world;
    this.halfLength = world.halfLength;
    this.halfWidth = world.halfWidth;
    this.waterY = world.waterY;
    this.rocks = world.colliders;
    this.rockCount = Math.floor(world.colliders.length / 4);
    this.cover = world.cover;
    this.coverCount = Math.floor(world.cover.length / 4);
    this.near = new Int32Array(this.rockCount);
    this.seen = new Int32Array(this.rockCount);

    this.floorCols = Math.max(2, Math.ceil((2 * world.halfLength) / FLOOR_STEP) + 1);
    this.floorRows = Math.max(2, Math.ceil((2 * world.halfWidth) / FLOOR_STEP) + 1);
    this.floorScaleX = (this.floorCols - 1) / (2 * world.halfLength);
    this.floorScaleZ = (this.floorRows - 1) / (2 * world.halfWidth);
    this.floorHeights = new Float32Array(this.floorCols * this.floorRows);
    for (let r = 0; r < this.floorRows; r++) {
      const z = r / this.floorScaleZ - world.halfWidth;
      for (let c = 0; c < this.floorCols; c++) {
        this.floorHeights[r * this.floorCols + c] = world.floor(
          c / this.floorScaleX - world.halfLength,
          z,
        );
      }
    }

    this.nx = Math.max(1, Math.ceil((2 * world.halfLength) / CELL));
    this.ny = Math.max(1, Math.ceil(world.waterY / CELL));
    this.nz = Math.max(1, Math.ceil((2 * world.halfWidth) / CELL));
    const cells = this.nx * this.ny * this.nz;
    this.cellStart = new Int32Array(cells + 1);
    // Two passes: count the rocks touching each cell, then fill the flat list.
    this.eachCell(this.rocks, (cell) => this.cellStart[cell + 1]++);
    for (let c = 0; c < cells; c++) this.cellStart[c + 1] += this.cellStart[c];
    this.cellItems = new Int32Array(this.cellStart[cells]);
    const next = this.cellStart.slice();
    this.eachCell(this.rocks, (cell, rock) => (this.cellItems[next[cell]++] = rock));
    this.eachCell(this.cover, (cell, plant) => {
      const list = this.plants.get(cell);
      if (list) list.push(4 * plant);
      else this.plants.set(cell, [4 * plant]);
    });
  }

  private cellX(x: number): number {
    const c = Math.floor((x + this.halfLength) / CELL);
    return c < 0 ? 0 : c >= this.nx ? this.nx - 1 : c;
  }
  private cellY(y: number): number {
    const c = Math.floor(y / CELL);
    return c < 0 ? 0 : c >= this.ny ? this.ny - 1 : c;
  }
  private cellZ(z: number): number {
    const c = Math.floor((z + this.halfWidth) / CELL);
    return c < 0 ? 0 : c >= this.nz ? this.nz - 1 : c;
  }

  /** Nearby offsets into cover. Foliage bends, so it never enters a solid collision query. */
  foliage(x: number, y: number, z: number) {
    return this.plants.get((this.cellZ(z) * this.ny + this.cellY(y)) * this.nx + this.cellX(x));
  }

  private eachCell(spheres: Float32Array, visit: (cell: number, index: number) => void): void {
    for (let i = 0; i < Math.floor(spheres.length / 4); i++) {
      const x = spheres[i * 4];
      const y = spheres[i * 4 + 1];
      const z = spheres[i * 4 + 2];
      const r = spheres[i * 4 + 3];
      for (let cz = this.cellZ(z - r); cz <= this.cellZ(z + r); cz++)
        for (let cy = this.cellY(y - r); cy <= this.cellY(y + r); cy++)
          for (let cx = this.cellX(x - r); cx <= this.cellX(x + r); cx++)
            visit((cz * this.ny + cy) * this.nx + cx, i);
    }
  }

  /** Substrate height, bilinear. Clamped at the glass so callers may probe slightly outside. */
  floor(x: number, z: number): number {
    let u = (x + this.halfLength) * this.floorScaleX;
    let v = (z + this.halfWidth) * this.floorScaleZ;
    const maxU = this.floorCols - 1.0001;
    const maxV = this.floorRows - 1.0001;
    u = u < 0 ? 0 : u > maxU ? maxU : u;
    v = v < 0 ? 0 : v > maxV ? maxV : v;
    const c = u | 0;
    const r = v | 0;
    const fu = u - c;
    const fv = v - r;
    const h = this.floorHeights;
    const at = r * this.floorCols + c;
    const a = h[at] + (h[at + 1] - h[at]) * fu;
    const b = h[at + this.floorCols] + (h[at + this.floorCols + 1] - h[at + this.floorCols]) * fu;
    return a + (b - a) * fv;
  }

  /** Collect rocks that may lie within reach of a point into `near`; returns how many. */
  gather(x: number, y: number, z: number, reach: number): number {
    if (!this.rockCount) return 0;
    const stamp = ++this.query;
    let n = 0;
    const x1 = this.cellX(x + reach);
    const y1 = this.cellY(y + reach);
    const z1 = this.cellZ(z + reach);
    for (let cz = this.cellZ(z - reach); cz <= z1; cz++)
      for (let cy = this.cellY(y - reach); cy <= y1; cy++)
        for (let cx = this.cellX(x - reach); cx <= x1; cx++) {
          const cell = (cz * this.ny + cy) * this.nx + cx;
          for (let k = this.cellStart[cell]; k < this.cellStart[cell + 1]; k++) {
            const rock = this.cellItems[k];
            if (this.seen[rock] === stamp) continue;
            this.seen[rock] = stamp;
            this.near[n++] = rock;
          }
        }
    return n;
  }

  /** Free water around a point: distance to the nearest rock surface, negative inside, at most reach. */
  clearance(x: number, y: number, z: number, reach: number): number {
    const n = this.gather(x, y, z, reach);
    let best = reach;
    for (let k = 0; k < n; k++) {
      const o = this.near[k] * 4;
      const d =
        length3(this.rocks[o] - x, this.rocks[o + 1] - y, this.rocks[o + 2] - z) -
        this.rocks[o + 3];
      if (d < best) best = d;
    }
    return best;
  }

  /**
   * Smooth distance and normal to the union of floor, four panes and rocks, written to `hit`.
   * `blend` is the radius that rounds off creases. With half a body length it makes a rigid crawler
   * bridge the corner between floor and glass exactly as a ladder leaning on both would.
   */
  surface(x: number, y: number, z: number, blend: number): SurfaceHit {
    const hit = this.hit;
    const e = 0.01;
    const gx = (this.floor(x + e, z) - this.floor(x - e, z)) / (2 * e);
    const gz = (this.floor(x, z + e) - this.floor(x, z - e)) / (2 * e);
    const lean = 1 / Math.sqrt(1 + gx * gx + gz * gz);
    const dFloor = (y - this.floor(x, z)) * lean;
    const dLeft = x + this.halfLength;
    const dRight = this.halfLength - x;
    const dBack = z + this.halfWidth;
    const dFront = this.halfWidth - z;

    // Rocks first, with a tight blend of their own: they are built from overlapping spheres and a wide
    // one would add up to a cushion of water around them.
    const inner = blend * 0.3;
    const reach = blend * 5;
    const n = this.gather(x, y, z, reach);
    let nearest = Infinity;
    for (let k = 0; k < n; k++) {
      const o = this.near[k] * 4;
      const d =
        length3(x - this.rocks[o], y - this.rocks[o + 1], z - this.rocks[o + 2]) -
        this.rocks[o + 3];
      if (d < nearest) nearest = d;
    }
    let dRock = Infinity;
    let rx = 0;
    let ry = 0;
    let rz = 0;
    if (nearest < reach) {
      let sum = 0;
      for (let k = 0; k < n; k++) {
        const o = this.near[k] * 4;
        const vx = x - this.rocks[o];
        const vy = y - this.rocks[o + 1];
        const vz = z - this.rocks[o + 2];
        const len = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1e-6;
        const w = Math.exp((nearest - (len - this.rocks[o + 3])) / inner);
        sum += w;
        rx += (w * vx) / len;
        ry += (w * vy) / len;
        rz += (w * vz) / len;
      }
      rx /= sum;
      ry /= sum;
      rz /= sum;
      dRock = nearest - inner * Math.log(sum);
    }

    const min = Math.min(dFloor, dLeft, dRight, dBack, dFront, dRock);
    const wFloor = Math.exp((min - dFloor) / blend);
    const wLeft = Math.exp((min - dLeft) / blend);
    const wRight = Math.exp((min - dRight) / blend);
    const wBack = Math.exp((min - dBack) / blend);
    const wFront = Math.exp((min - dFront) / blend);
    const wRock = dRock === Infinity ? 0 : Math.exp((min - dRock) / blend);
    const total = wFloor + wLeft + wRight + wBack + wFront + wRock;
    const nx = wLeft - wRight - wFloor * gx * lean + wRock * rx;
    const ny = wFloor * lean + wRock * ry;
    const nz = wBack - wFront - wFloor * gz * lean + wRock * rz;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    hit.distance = min - blend * Math.log(total);
    if (len > 1e-4) {
      hit.nx = nx / len;
      hit.ny = ny / len;
      hit.nz = nz / len;
    }
    return hit;
  }

  /**
   * A free spot for a body of the given half length, between two heights given as fractions of the
   * water column. Writes x, y, z to out[at..]. Tries a few places and keeps the roomiest.
   */
  freeSpot(rng: Rng, half: number, low: number, high: number, out: Float32Array, at: number): void {
    const spanX = Math.max(0, this.halfLength - half - 0.015);
    const spanZ = Math.max(0, this.halfWidth - half * 0.6 - 0.015);
    let bestRoom = -Infinity;
    for (let tries = 0; tries < 6; tries++) {
      const x = rng.range(-spanX, spanX);
      const z = rng.range(-spanZ, spanZ);
      const y = this.level(x, z, rng.range(low, high));
      const room = this.clearance(x, y, z, 0.08) - half * 0.5;
      if (room > bestRoom) {
        bestRoom = room;
        out[at] = x;
        out[at + 1] = y;
        out[at + 2] = z;
        if (room > 0) return;
      }
    }
  }

  /** Height of a fraction of the local water column. */
  level(x: number, z: number, fraction: number): number {
    const floor = this.floor(x, z);
    return floor + (this.waterY - floor) * fraction;
  }

  /** A sheltered spot: inside a plant or cave, or in a back corner of a bare tank. */
  shelter(
    rng: Rng,
    half: number,
    x: number,
    y: number,
    z: number,
    out: Float32Array,
    at: number,
  ): void {
    let score = Infinity;
    const minX = Math.max(0, this.halfLength - half - 0.01);
    const minZ = Math.max(0, this.halfWidth - half * 0.6 - 0.01);
    for (let c = 0; c < this.coverCount; c++) {
      const o = c * 4;
      const cx = this.cover[o];
      const cy = this.cover[o + 1];
      const cz = this.cover[o + 2];
      const r = this.cover[o + 3];
      // Near is good, roomy is good, and the front pane is the last place to hide.
      const distance = length3(cx - x, cy - y, cz - z);
      const s = distance * rng.range(0.6, 1.4) - r * 1.5 + 0.12 * (cz / this.halfWidth);
      if (s >= score) continue;
      score = s;
      out[at] = cx + r * rng.range(-0.45, 0.45);
      out[at + 1] = cy + r * rng.range(-0.5, 0.2);
      out[at + 2] = cz + r * rng.range(-0.45, 0.45);
    }
    if (score === Infinity) {
      out[at] = (x < 0 ? -1 : 1) * minX * rng.range(0.75, 1);
      out[at + 1] = this.level(out[at], -minZ, 0.12);
      out[at + 2] = -minZ * rng.range(0.7, 1);
    }
    out[at] = Math.min(minX, Math.max(-minX, out[at]));
    out[at + 2] = Math.min(minZ, Math.max(-minZ, out[at + 2]));
    const floor = this.floor(out[at], out[at + 2]);
    out[at + 1] = Math.min(this.waterY - half * 0.5, Math.max(floor + half * 0.3, out[at + 1]));
  }
}
