import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DataUtils,
  HalfFloatType,
  IcosahedronGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  Quaternion,
  RedFormat,
  Vector3,
  type Material,
} from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SceneSpec } from "../../domain/types";
import { aquaMaterial, type AquaMesh, type AquaOptions } from "../gl/material";
import type { Shared } from "../gl/shared";
import { upload } from "../gl/upload";
import { dentAt, groundOf, relax, spanOf, type Print } from "./dents";
import { Grit } from "./grit";
import type { Dims } from "./tank";
import type { Library } from "./library";

export const SCULPT = { x: 32, z: 16 } as const;
const NX = 160,
  NZ = 80;

const smooth = (a: number, b: number, t: number) => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const hash = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const noise = (x: number, z: number) => {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = smooth(0, 1, x - i),
    v = smooth(0, 1, z - j);
  return (
    (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) +
    (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  );
};
/** Break up repeated rows of stones with a gentle warp shared by all the maps. */
const warp = (u: number, v: number) => 0.016 * (noise(u * 7, v * 7) - 0.5);

/** How a bed clouds the water when something lands on it. */
export interface Stirred {
  /** 0 nothing .. 1 a brown cloud. */
  amount: number;
  /** Seconds until most of it is gone. */
  lasts: number;
  tint: readonly [number, number, number];
  /** The water once the cloud has thinned out in it. */
  haze: readonly [number, number, number];
}
const finesOf = (asset: string): Omit<Stirred, "haze"> =>
  /soil/.test(asset)
    ? { amount: 1, lasts: 4.2, tint: [0.15, 0.085, 0.05] }
    : /gravel/.test(asset)
      ? { amount: 0.3, lasts: 2.4, tint: [0.34, 0.29, 0.22] }
      : /aragonite/.test(asset)
        ? { amount: 0.45, lasts: 2.4, tint: [0.78, 0.74, 0.65] }
        : /black/.test(asset)
          ? { amount: 0.34, lasts: 1.8, tint: [0.07, 0.07, 0.07] }
          : { amount: 0.6, lasts: 2.2, tint: [0.72, 0.6, 0.44] };
function stirredOf(asset: string): Stirred {
  const f = finesOf(asset),
    [r, g, b] = f.tint.map((c) => Math.min(1, c * 2.4 + 0.05));
  return { ...f, haze: [r, g, b] };
}

/** Less than this is bare glass with a few grains on it, m. */
const BARE = 0.006;
const COLUMNS = NX + 1;

/** Grains move up and down with the bed, so their small contact shadows only need drawing once. */
function contacts({ L, W }: Dims, radius: number) {
  const scale = Math.min(3 / radius, 1024 / Math.max(L, W)),
    width = Math.ceil(L * scale),
    height = Math.ceil(W * scale),
    cells = new Uint8Array(width * height),
    texture = new DataTexture(cells, width, height, RedFormat);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return {
    texture,
    occupied(x: number, z: number) {
      return (
        cells[Math.floor((z / W + 0.5) * height) * width + Math.floor((x / L + 0.5) * width)] > 0
      );
    },
    stamp(x: number, z: number, r: number) {
      const u = (x / L + 0.5) * width - 0.5,
        v = (z / W + 0.5) * height - 0.5,
        reach = 1.55 * r * scale,
        m = Math.min(width - 1, Math.floor(u + reach)),
        n = Math.min(height - 1, Math.floor(v + reach));
      for (let j = Math.max(0, Math.ceil(v - reach)); j <= n; j++)
        for (let i = Math.max(0, Math.ceil(u - reach)); i <= m; i++) {
          const d2 = ((u - i) ** 2 + (v - j) ** 2) / (reach * reach),
            k = j * width + i;
          if (d2 < 1) cells[k] = Math.max(cells[k], 255 * (1 - smooth(0.16, 1, d2)));
        }
    },
  };
}

/** Each pebble samples a different small patch of the bed material. Keep the relief and colour together. */
const GRAIN = /* glsl */ `
  vec2 patchUV = vec2(aqHash(vec2(float(gl_InstanceID), 3.)), aqHash(vec2(float(gl_InstanceID), 7.)));
  #ifdef USE_MAP
    vMapUv += patchUV;
  #endif
  #ifdef USE_NORMALMAP
    vNormalMapUv += patchUV;
  #endif
  #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv += patchUV;
  #endif
  #ifdef USE_AOMAP
    vAoMapUv += patchUV;
  #endif
`;

/** The bed: sloped, hand sculpted, with a visible cross-section against the glass. */
export class Substrate {
  readonly parts: AquaMesh[] = [];
  readonly surface: Mesh;
  private geo = new BufferGeometry();
  private skirt = new BufferGeometry();
  private sculpt = new Float32Array(SCULPT.x * SCULPT.z);
  grains: InstancedMesh | null = null;
  private contacts?: ReturnType<typeof contacts>;
  /** Grains that hop and roll. */
  grit!: Grit;
  readonly stirred: Stirred;
  readonly ground: ReturnType<typeof groundOf>;
  /** Hollows and rims under what stands here, m: as they are now, and as they should be. */
  private dents = new Float32Array(COLUMNS * (NZ + 1));
  private asked = new Float32Array(COLUMNS * (NZ + 1));
  private prints: ReadonlySet<Print> = new Set();
  /** Columns and rows that are still moving. */
  private moving: [number, number, number, number] | null = null;

  private dims: Dims;
  private spec: SceneSpec["substrate"];

  private constructor(dims: Dims, spec: SceneSpec["substrate"], mat: Material, section: Material) {
    this.dims = dims;
    this.spec = spec;
    this.stirred = stirredOf(spec.asset);
    this.ground = groundOf(spec.asset);
    for (let i = 0; i < spec.sculpt.length && i < this.sculpt.length; i++)
      this.sculpt[i] = spec.sculpt[i];
    this.surface = new Mesh(this.geo, mat);
    const side = new Mesh(this.skirt, section);
    for (const mesh of [this.surface, side]) {
      mesh.frustumCulled = false;
      this.parts.push({ mesh, main: mesh.material as Material, shadow: null });
    }
  }

  static async create(
    dims: Dims,
    spec: SceneSpec["substrate"],
    lib: Library,
    shared: Shared,
    grains: number,
    loose = 0,
  ): Promise<Substrate> {
    const mat = await lib.surface(spec.asset, [1, 1], true),
      granular = /soil|gravel|aragonite/.test(spec.asset),
      { grain } = groundOf(spec.asset),
      contact = granular && grains > 0 ? contacts(dims, grain) : null;
    mat.metalness = 0;
    mat.metalnessMap = null;
    mat.clearcoat = 0;
    mat.specularIntensity = 0.3;
    if (/soil/.test(spec.asset)) mat.color.setScalar(0.62);
    const o: AquaOptions = {
      key: "bed",
      surface: /* glsl */ `
        float aqMul = aqNoise(vTank * 9.);
        float aqFine = aqNoise(vTank * 38.);
        diffuseColor.rgb *= .78 + .3 * aqMul + .14 * aqFine;
        roughnessFactor = max(roughnessFactor, .48);
      `,
    };
    aquaMaterial(
      mat,
      shared,
      contact
        ? {
            key: "bed-contact",
            uniforms: { uGrainContact: { value: contact.texture } },
            fragmentPars: "uniform sampler2D uGrainContact;",
            surface:
              o.surface +
              "diffuseColor.rgb *= 1. - .33 * texture2D(uGrainContact, aqTankUv(vTank).xz).r;",
          }
        : o,
    );
    const section = aquaMaterial(mat.clone(), shared, {
      ...o,
      key: "bed-section",
      buried: true,
      surface: o.surface + "diffuseColor.rgb *= .72 + .28 * smoothstep(0., .028, vTank.y);",
    });
    const s = new Substrate(dims, spec, mat, section);
    {
      const shape = new IcosahedronGeometry(1, 0);
      const p = shape.getAttribute("position"),
        normal = shape.getAttribute("normal"),
        uv = shape.getAttribute("uv");
      for (let i = 0; i < p.count; i++) {
        const k =
          0.86 +
          0.3 * hash(Math.round(p.getX(i) * 50), Math.round(p.getY(i) * 50 + p.getZ(i) * 90));
        // Smooth the facets so the lamp doesn't break up into flecks.
        normal.setXYZ(i, p.getX(i), p.getY(i) / 0.9, p.getZ(i));
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.9, p.getZ(i) * k);
        // A small continuous patch. The sphere's longitude seam would cut across each pebble.
        uv.setXY(i, (p.getX(i) + p.getY(i) * 0.4) * grain * 0.24, p.getZ(i) * grain * 0.24);
      }
      shape.normalizeNormals();
      const g = mergeVertices(shape);
      shape.dispose();
      const gm = mat.clone();
      gm.normalScale.multiplyScalar(0.14);
      gm.aoMapIntensity = 0.35;
      const go: AquaOptions = {
        key: "grain",
        deform: GRAIN,
        surface: "roughnessFactor = max(roughnessFactor, .5);",
        shadowTaps: 6,
      };
      aquaMaterial(gm, shared, go);
      if (contact) {
        s.contacts = contact;
        const fit = Math.floor((dims.L * dims.W * 0.5) / (Math.PI * grain ** 2));
        s.grains = new InstancedMesh(g, gm, Math.min(grains, fit));
        s.grains.frustumCulled = false;
        s.parts.push({ mesh: s.grains, main: gm, shadow: null });
      }
      s.grit = new Grit(
        loose,
        { grain, fall: /gravel/.test(spec.asset) ? 0.3 : /soil/.test(spec.asset) ? 0.13 : 0.16 },
        { geometry: g, material: gm },
      );
      s.parts.push({ mesh: s.grit.mesh!, main: gm, shadow: null });
    }
    s.rebuild();
    return s;
  }

  get values(): number[] {
    return Array.from(this.sculpt, (v) => Math.round(v * 100) / 100);
  }

  /** Slope from front to back, in centimetres. */
  private slope(z: number): number {
    const back = 1 - Math.max(0, Math.min(1, z / this.dims.W + 0.5));
    return (
      this.spec.frontCm +
      (this.spec.backCm - this.spec.frontCm) * (back * 0.55 + 0.45 * smooth(0.1, 0.95, back))
    );
  }

  /** Slope plus the fine unevenness that sculpting never changes. */
  private still(x: number, z: number): number {
    return (
      this.slope(z) +
      (noise(x * 14 + 5, z * 14) - 0.5) * 0.7 +
      (noise(x * 45, z * 45 + 9) - 0.5) * 0.22
    );
  }

  private top(still: number, x: number, z: number): number {
    const { L, W, water } = this.dims,
      gx = Math.max(0, Math.min(1, x / L + 0.5)) * (SCULPT.x - 1),
      gz = Math.max(0, Math.min(1, z / W + 0.5)) * (SCULPT.z - 1),
      i = Math.min(SCULPT.x - 2, Math.floor(gx)),
      j = Math.min(SCULPT.z - 2, Math.floor(gz)),
      fx = gx - i,
      fz = gz - j,
      o = j * SCULPT.x + i,
      a = this.sculpt;
    const s =
      (a[o] * (1 - fx) + a[o + 1] * fx) * (1 - fz) +
      (a[o + SCULPT.x] * (1 - fx) + a[o + SCULPT.x + 1] * fx) * fz;
    return Math.max(0.004, Math.min(water * 0.7, (still + s) / 100));
  }

  /** Height of the bed in metres above the tank floor, as it was shaped. Everything is placed on this. */
  height = (x: number, z: number): number => this.sample(x, z, false);

  /** Height with the hollows and rims around what stands in it, as it is drawn. */
  seen = (x: number, z: number): number => this.sample(x, z, true);

  /** Finest shape the bed can show, m. */
  get cell(): number {
    return Math.max(this.dims.L / NX, this.dims.W / NZ);
  }

  /** Sample the same triangle as the renderer, even across a sharp ridge made with the brush. */
  private sample(x: number, z: number, pressed: boolean): number {
    const { L, W } = this.dims,
      gx = Math.max(0, Math.min(NX, (x / L + 0.5) * NX)),
      gz = Math.max(0, Math.min(NZ, (z / W + 0.5) * NZ)),
      i = Math.min(NX - 1, Math.floor(gx)),
      j = Math.min(NZ - 1, Math.floor(gz)),
      fx = gx - i,
      fz = gz - j,
      data = pressed ? this.geo.getAttribute("position").array : this.base,
      stride = pressed ? 3 : 1,
      o = (j * COLUMNS + i) * stride + (pressed ? 1 : 0),
      near = fx + fz <= 1,
      a = data[near ? o : o + (COLUMNS + 1) * stride],
      b = data[o + stride],
      c = data[o + COLUMNS * stride];
    return a + (b - a) * (near ? fx : 1 - fz) + (c - a) * (near ? fz : 1 - fx);
  }

  /** The part of the grid that a print reaches: first and last column, first and last row. */
  private reach(p: Print): [number, number, number, number] {
    const { L, W } = this.dims,
      s = spanOf(p),
      at = (v: number, size: number, n: number) => Math.max(0, Math.min(n, (v / size + 0.5) * n));
    return [
      Math.floor(at(p.x - s, L, NX)),
      Math.ceil(at(p.x + s, L, NX)),
      Math.floor(at(p.z - s, W, NZ)),
      Math.ceil(at(p.z + s, W, NZ)),
    ];
  }

  /** Adds up what one print does, or takes it away again. */
  private load(p: Print, sign: number, area: [number, number, number, number]) {
    const { L, W } = this.dims,
      [a, b, c, d] = this.reach(p);
    area[0] = Math.min(area[0], a);
    area[1] = Math.max(area[1], b);
    area[2] = Math.min(area[2], c);
    area[3] = Math.max(area[3], d);
    for (let j = c; j <= d; j++)
      for (let i = a; i <= b; i++)
        this.weight[j * COLUMNS + i] += sign * dentAt(p, (i / NX - 0.5) * L, (j / NZ - 0.5) * W);
  }
  private weight = new Float32Array(COLUMNS * (NZ + 1));

  /** Tells the bed what stands in it now. It gives way over the next moments, or at once. */
  press(prints: ReadonlySet<Print>, atOnce = false) {
    const area = this.moving ?? [NX, 0, NZ, 0],
      { weight, asked } = this;
    for (const p of this.prints) if (!prints.has(p)) this.load(p, -1, area);
    for (const p of prints) if (!this.prints.has(p)) this.load(p, 1, area);
    this.prints = prints;
    if (area[1] < area[0]) return;
    for (let j = area[2]; j <= area[3]; j++)
      for (let o = j * COLUMNS + area[0]; o <= j * COLUMNS + area[1]; o++) {
        const v = weight[o];
        asked[o] = Math.abs(v) < 1e-5 ? 0 : Math.max(-0.012, Math.min(0.008, v));
      }
    this.moving = area;
    this.gives = true;
    if (atOnce) this.settle(1e6);
  }

  private owed = 0;
  private gives = false;
  /** Lets grains give way and roll back. Costs nothing while the bed is at rest. */
  settle(dt: number) {
    const area = this.moving;
    if (!area) return;
    // Rolling back is so slow that a few steps a second show all of it.
    this.owed += dt;
    if (!this.gives && this.owed < 0.045) return;
    let busy = 0;
    for (let j = area[2]; j <= area[3]; j++) {
      const row = j * COLUMNS;
      busy = Math.max(
        busy,
        relax(this.dents, this.asked, this.owed, row + area[0], row + area[1] + 1),
      );
    }
    this.owed = 0;
    this.gives = busy === 2;
    this.moving = busy ? area : null;
    this.raise(...area);
  }

  brush(x: number, z: number, mode: "raise" | "lower" | "smooth", radiusCm: number, dt: number) {
    const { L, W } = this.dims,
      r = radiusCm / 100;
    const copy = mode === "smooth" ? this.sculpt.slice() : null;
    for (let j = 0; j < SCULPT.z; j++)
      for (let i = 0; i < SCULPT.x; i++) {
        const px = (i / (SCULPT.x - 1) - 0.5) * L,
          pz = (j / (SCULPT.z - 1) - 0.5) * W,
          d = Math.hypot(px - x, pz - z) / r;
        if (d >= 1) continue;
        const w = (1 - d * d) ** 2,
          o = j * SCULPT.x + i;
        if (copy) {
          let s = 0,
            n = 0;
          for (let b = -1; b <= 1; b++)
            for (let a = -1; a <= 1; a++) {
              const ii = i + a,
                jj = j + b;
              if (ii < 0 || jj < 0 || ii >= SCULPT.x || jj >= SCULPT.z) continue;
              s += copy[jj * SCULPT.x + ii];
              n++;
            }
          this.sculpt[o] += (s / n - this.sculpt[o]) * Math.min(1, w * dt * 6);
        } else {
          // Never store more than can be shown, or the opposite brush would seem dead.
          const base = this.slope(pz),
            lo = Math.max(-6, 0.4 - base),
            hi = Math.min(18, this.dims.water * 70 - base),
            v = this.sculpt[o] + (mode === "raise" ? 1 : -1) * w * dt * 3.2;
          this.sculpt[o] = Math.max(lo, Math.min(hi, v));
        }
      }
    this.rebuild();
  }

  /** The part of every vertex height that stays the same while sculpting. */
  private calm = new Float32Array(0);

  private begin() {
    const { L, W } = this.dims,
      n = (NX + 1) * (NZ + 1),
      pos = new Float32Array(n * 3),
      uv = new Float32Array(n * 2),
      idx = new Uint32Array(NX * NZ * 6);
    this.calm = new Float32Array(n);
    for (let j = 0, o = 0; j <= NZ; j++)
      for (let i = 0; i <= NX; i++, o++) {
        const x = (i / NX - 0.5) * L,
          z = (j / NZ - 0.5) * W;
        pos[o * 3] = x;
        pos[o * 3 + 2] = z;
        uv[o * 2] = x + warp(x, z);
        uv[o * 2 + 1] = -z + warp(x + 2, z);
        this.calm[o] = this.still(x, z);
      }
    for (let j = 0, k = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++, k += 6) {
        const a = j * (NX + 1) + i,
          c = a + NX + 1;
        idx.set([a, c, a + 1, a + 1, c, c + 1], k);
      }
    this.geo.setIndex(new BufferAttribute(idx, 1));
    this.geo.setAttribute("position", new BufferAttribute(pos, 3));
    this.geo.setAttribute("normal", new BufferAttribute(new Float32Array(n * 3), 3));
    this.geo.setAttribute("uv", new BufferAttribute(uv, 2));
  }

  rebuild() {
    if (!this.geo.index) this.begin();
    this.raise(0, NX, 0, NZ, true);
  }

  /** Works out heights, slopes, grains and the cross-section again for a part of the bed. */
  private raise(i0: number, i1: number, j0: number, j1: number, shaped = false) {
    const { L, W } = this.dims,
      position = this.geo.getAttribute("position") as BufferAttribute,
      normal = this.geo.getAttribute("normal") as BufferAttribute,
      pos = position.array as Float32Array,
      nor = normal.array as Float32Array,
      row = COLUMNS;
    if (shaped) this.base = new Float32Array(this.calm.length);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const o = j * row + i;
        if (shaped) this.base[o] = this.top(this.calm[o], pos[o * 3], pos[o * 3 + 2]);
        // A brush can uncover the glass under an existing weight. Only the remaining bed can give way.
        const h = this.base[o];
        pos[o * 3 + 1] = h + this.dents[o] * smooth(BARE * 0.7, 0.024, h);
      }
    const [a0, a1, b0, b1] = [
      Math.max(0, i0 - 1),
      Math.min(NX, i1 + 1),
      Math.max(0, j0 - 1),
      Math.min(NZ, j1 + 1),
    ];
    for (let j = b0; j <= b1; j++)
      for (let i = a0; i <= a1; i++) {
        const o = j * row + i,
          l = i ? o - 1 : o,
          r = i < NX ? o + 1 : o,
          b = j ? o - row : o,
          e = j < NZ ? o + row : o;
        const x = (pos[l * 3 + 1] - pos[r * 3 + 1]) / (pos[r * 3] - pos[l * 3]),
          z = (pos[b * 3 + 1] - pos[e * 3 + 1]) / (pos[e * 3 + 2] - pos[b * 3 + 2]),
          k = 1 / Math.hypot(x, 1, z);
        nor[o * 3] = x * k;
        nor[o * 3 + 1] = k;
        nor[o * 3 + 2] = z * k;
      }
    for (const a of [position, normal]) upload(a, (b1 - b0 + 1) * row, b0 * row);
    this.charted = false;
    if (a0 === 0 || a1 === NX || b0 === 0 || b1 === NZ) this.walls();
    const x = (i: number) => (i / NX - 0.5) * L,
      z = (j: number) => (j / NZ - 0.5) * W;
    this.scatter(x(a0), x(a1), z(b0), z(b1));
  }
  /** Heights of the surface without dents. */
  private base = new Float32Array(0);

  private levels = new DataTexture(
    new Uint16Array(COLUMNS * (NZ + 1)),
    COLUMNS,
    NZ + 1,
    RedFormat,
    HalfFloatType,
  );
  private charted = false;
  /** Heights as they are drawn, for shaders. One texel per vertex. */
  get chart(): DataTexture {
    if (!this.charted) {
      const pos = this.geo.getAttribute("position").array,
        out = this.levels.image.data as Uint16Array;
      for (let i = 0; i < out.length; i++) out[i] = DataUtils.toHalfFloat(pos[i * 3 + 1]);
      this.levels.minFilter = this.levels.magFilter = LinearFilter;
      this.levels.needsUpdate = true;
      this.charted = true;
    }
    return this.levels;
  }

  /** Share every edge position with the bed so a steep slope cannot open a slit above the cut face. */
  private walls() {
    const bed = this.geo.getAttribute("position");
    const p: number[] = [],
      t: number[] = [],
      nn: number[] = [],
      ix: number[] = [];
    const wall = (
      count: number,
      first: number,
      step: number,
      nx: number,
      nz: number,
      flip: boolean,
    ) => {
      const start = p.length / 3;
      for (let k = 0; k <= count; k++) {
        const i = first + k * step,
          x = bed.getX(i),
          z = bed.getZ(i),
          h = bed.getY(i);
        for (let v = 0; v <= 4; v++) {
          // Unfold the upper surface over the edge. A stone cut by the glass continues onto the side.
          const y = (h * v) / 4,
            a = x + nx * (h - y),
            b = z + nz * (h - y);
          p.push(x, y, z);
          t.push(a + warp(a, b), -b + warp(a + 2, b));
          nn.push(nx, 0.25, nz);
        }
        if (k < count)
          for (let v = 0; v < 4; v++) {
            const a = start + k * 5 + v,
              b = a + 5;
            if (flip) ix.push(a, a + 1, b, b, a + 1, b + 1);
            else ix.push(a, b, a + 1, b, b + 1, a + 1);
          }
      }
    };
    wall(NX, NZ * COLUMNS, 1, 0, 1, false);
    wall(NX, 0, 1, 0, -1, true);
    wall(NZ, NX, COLUMNS, 1, 0, true);
    wall(NZ, 0, COLUMNS, -1, 0, false);
    if (this.skirt.index) {
      for (const [name, values] of [
        ["position", p],
        ["uv", t],
      ] as const) {
        const a = this.skirt.getAttribute(name) as BufferAttribute;
        (a.array as Float32Array).set(values);
        a.needsUpdate = true;
      }
      return;
    }
    this.skirt.setIndex(ix);
    this.skirt.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
    this.skirt.setAttribute("uv", new BufferAttribute(new Float32Array(t), 2));
    this.skirt.setAttribute("normal", new BufferAttribute(new Float32Array(nn), 3));
  }

  private scatter(x0: number, x1: number, z0: number, z1: number) {
    const g = this.grains;
    if (!g) return;
    const a = g.instanceMatrix.array as Float32Array;
    if (!this.sunk.length) this.sow(g);
    for (let i = 0; i < g.count; i++) {
      const o = i * 16,
        x = a[o + 12],
        z = a[o + 14];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      a[o + 13] = this.seen(x, z) + this.sunk[i];
    }
    g.instanceMatrix.needsUpdate = true;
  }
  private sunk = new Float32Array(0);

  /** Gives every loose grain its place, size and turn once. */
  private sow(g: InstancedMesh) {
    const { L, W } = this.dims,
      m = new Matrix4(),
      q = new Quaternion(),
      s = new Vector3(),
      v = new Vector3(),
      ax = new Vector3();
    this.sunk = new Float32Array(g.count);
    const size = this.ground.grain;
    for (let i = 0; i < g.count; i++) {
      // A denser scatter towards the front, leaving room for even the largest rotated grain.
      const r = size * (0.6 + 0.8 * hash(i, 3)),
        pad = r * 1.28;
      // Try a few empty spaces before accepting an overlap, even on very crowded beds.
      let x = 0,
        z = 0;
      for (let attempt = 0; attempt < 4; attempt++) {
        const f = hash(i, 2 + attempt * 10);
        x = (hash(i, 1 + attempt * 10) - 0.5) * (L - 2 * pad);
        z = W / 2 - pad - f * (0.55 + 0.45 * f) * (W - 2 * pad);
        if (!this.contacts!.occupied(x, z)) break;
      }
      this.contacts!.stamp(x, z, r);
      ax.set(hash(i, 4) - 0.5, hash(i, 5) - 0.5, hash(i, 6) - 0.5).normalize();
      m.compose(
        v.set(x, 0, z),
        q.setFromAxisAngle(ax, hash(i, 7) * 6.28),
        s.set(r, r * (0.75 + 0.3 * hash(i, 8)), r * (0.8 + 0.3 * hash(i, 9))),
      );
      g.setMatrixAt(i, m);
      this.sunk[i] = r * (hash(i, 10) * 0.48 - 0.15);
    }
  }

  dispose() {
    this.geo.dispose();
    this.skirt.dispose();
    this.levels.dispose();
    this.contacts?.texture.dispose();
    this.grit.mesh?.geometry.dispose();
    this.grit.mesh?.dispose();
    this.grains?.dispose();
    for (const p of this.parts) {
      p.main.dispose();
      p.shadow?.dispose();
    }
  }
}
