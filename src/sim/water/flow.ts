import {
  DataTexture,
  DataUtils,
  FloatType,
  HalfFloatType,
  NearestFilter,
  RedFormat,
  RGBAFormat,
  Vector3,
  Vector4,
  type ShaderMaterial,
  type Texture,
  type WebGLRenderer,
} from "three";
import { drawQuad, nearest, pass, PingPong, target, warm } from "../gl/quad";
import { Readback } from "../gl/readback";
import { FLOW } from "../gl/shared";

const W = FLOW.x * FLOW.cols;
const H = FLOW.y * FLOW.rows;
const MAX_SOURCES = 24;

const PRE = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
const ivec3 N = ivec3(${FLOW.x}, ${FLOW.y}, ${FLOW.z});
const int COLS = ${FLOW.cols};
uniform vec3 uCell;
ivec3 cellOf(ivec2 q){ return ivec3(q.x % N.x, q.y % N.y, (q.y / N.y) * COLS + q.x / N.x); }
ivec2 at(ivec3 c){ c = clamp(c, ivec3(0), N - 1); return ivec2((c.z % COLS) * N.x + c.x, (c.z / COLS) * N.y + c.y); }
vec4 get(sampler2D t, ivec3 c){ return texelFetch(t, at(c), 0); }
vec4 tri(sampler2D t, vec3 g){
  g = clamp(g - .5, vec3(0.), vec3(N) - 1.); ivec3 b = ivec3(floor(g)); vec3 f = g - vec3(b);
  vec4 a0 = mix(get(t, b), get(t, b + ivec3(1,0,0)), f.x), a1 = mix(get(t, b + ivec3(0,1,0)), get(t, b + ivec3(1,1,0)), f.x);
  vec4 b0 = mix(get(t, b + ivec3(0,0,1)), get(t, b + ivec3(1,0,1)), f.x), b1 = mix(get(t, b + ivec3(0,1,1)), get(t, b + ivec3(1,1,1)), f.x);
  return mix(mix(a0, a1, f.y), mix(b0, b1, f.y), f.z);
}
`;

/** Something that moves the water this frame, in tank space. */
export interface Source {
  x: number;
  y: number;
  z: number;
  radius: number;
  vx: number;
  vy: number;
  vz: number;
  /** 0..1 how firmly it imposes its velocity */ grip: number;
}
export interface Ink {
  x: number;
  y: number;
  z: number;
  radius: number;
  r: number;
  g: number;
  b: number;
  cloud: number;
}

/**
 * The current in the tank: incompressible Navier-Stokes on a 64 x 32 x 32 grid, solved on the GPU.
 * Semi-Lagrangian transport, vorticity confinement, rocks as solids, plants as drag, Jacobi pressure solve.
 * Plants, food, bubbles, dust and ink all read this one field.
 */
export class Flow {
  readonly velocity: PingPong;
  /** rgb absorption added by ink, a = cloudiness. */
  readonly dye: PingPong;
  private pressure: PingPong;
  private div = target(W, H, { ...nearest, format: RedFormat });
  private curl = target(W, H, nearest);
  private solid: DataTexture;
  private solidData = new Uint8Array(W * H * 4);
  private src: Vector4[] = Array.from({ length: MAX_SOURCES }, () => new Vector4());
  private srcV: Vector4[] = Array.from({ length: MAX_SOURCES }, () => new Vector4());
  private inks: Ink[] = [];
  private nSrc = 0;
  private cell = new Vector3(0.01, 0.01, 0.01);
  private size = new Vector3(0.9, 0.42, 0.45);
  private m: Record<
    "advect" | "curl" | "confine" | "div" | "jacobi" | "project" | "dye",
    ShaderMaterial
  >;
  private cpu: Uint16Array | null = null;
  private incoming = new Uint16Array(W * H * 4);
  private back = new Readback();
  private sinceRead = 2;
  /** Seconds for which a hand still moves the water. */
  private stirred = 0;
  dyeActive = 0;
  /** Silt over the bed that goes over into cloudiness, and the bed below it. Null while there is none. */
  shed: { silt: Texture | null; bed: Texture | null } | null = null;
  private muddy = false;
  iterations = 18;

  constructor(float = true) {
    const vel = { type: HalfFloatType };
    this.velocity = new PingPong(W, H, vel);
    this.dye = new PingPong(W, H, vel);
    this.pressure = new PingPong(W, H, {
      type: float ? FloatType : HalfFloatType,
      format: RedFormat,
      ...nearest,
    });
    this.solid = new DataTexture(this.solidData, W, H, RGBAFormat);
    this.solid.minFilter = this.solid.magFilter = NearestFilter;
    this.solid.needsUpdate = true;
    const uCell = { value: this.cell };
    const tSolid = { value: this.solid };
    const v = () => ({ value: null });
    this.m = {
      advect: pass(
        `${PRE} uniform sampler2D tV; uniform sampler2D tSolid; uniform float dt; uniform int nS; uniform vec4 uS[${MAX_SOURCES}]; uniform vec4 uSV[${MAX_SOURCES}];
        void main(){ ivec3 c = cellOf(ivec2(gl_FragCoord.xy)); vec3 g = vec3(c) + .5; vec4 s = get(tSolid, c);
          vec3 v = get(tV, c).xyz; vec3 h = g - .5 * dt * v / uCell; vec3 vm = tri(tV, h).xyz;
          vec4 q = tri(tV, g - dt * vm / uCell);
          vec3 p = g * uCell; p.xz -= vec2(N.xz) * uCell.xz * .5;
          for (int i = 0; i < nS; i++) { vec3 d = p - uS[i].xyz; float w = exp(-dot(d, d) / (uS[i].w * uS[i].w)) * uSV[i].w; q.xyz = mix(q.xyz, uSV[i].xyz, clamp(w, 0., 1.)); }
          q.xyz *= (1. - s.r) * exp(-dt * (.12 + 5. * s.g));
          float m = length(q.xyz); if (m > .6) q.xyz *= .6 / m;
          gl_FragColor = q; }`,
        {
          uCell,
          tSolid,
          tV: v(),
          dt: { value: 0.016 },
          nS: { value: 0 },
          uS: { value: this.src },
          uSV: { value: this.srcV },
        },
      ),
      curl: pass(
        `${PRE} uniform sampler2D tV; void main(){ ivec3 c = cellOf(ivec2(gl_FragCoord.xy));
          vec3 x = (get(tV, c+ivec3(1,0,0)).xyz - get(tV, c-ivec3(1,0,0)).xyz) / (2.*uCell.x), y = (get(tV, c+ivec3(0,1,0)).xyz - get(tV, c-ivec3(0,1,0)).xyz) / (2.*uCell.y), z = (get(tV, c+ivec3(0,0,1)).xyz - get(tV, c-ivec3(0,0,1)).xyz) / (2.*uCell.z);
          vec3 w = vec3(y.z - z.y, z.x - x.z, x.y - y.x); gl_FragColor = vec4(w, length(w)); }`,
        { uCell, tV: v() },
      ),
      confine: pass(
        `${PRE} uniform sampler2D tV; uniform sampler2D tC; uniform float dt; uniform float eps; void main(){ ivec3 c = cellOf(ivec2(gl_FragCoord.xy)); vec4 w = get(tC, c);
          vec3 g = vec3(get(tC, c+ivec3(1,0,0)).a - get(tC, c-ivec3(1,0,0)).a, get(tC, c+ivec3(0,1,0)).a - get(tC, c-ivec3(0,1,0)).a, get(tC, c+ivec3(0,0,1)).a - get(tC, c-ivec3(0,0,1)).a) / uCell;
          vec3 n = g / (length(g) + 1e-4); vec4 v = get(tV, c); v.xyz += dt * eps * uCell.y * cross(n, w.xyz); gl_FragColor = v; }`,
        {
          uCell,
          tV: v(),
          tC: { value: this.curl.texture },
          dt: { value: 0.016 },
          eps: { value: 0.35 },
        },
      ),
      div: pass(
        `${PRE} uniform sampler2D tV; uniform sampler2D tSolid; float nv(ivec3 c, ivec3 o, int a){ ivec3 q = c + o; bool wall = q[a] < 0 || q[a] >= N[a]; float v = get(tV, wall ? c : q)[a]; return wall ? -v : v; }
          void main(){ ivec3 c = cellOf(ivec2(gl_FragCoord.xy));
          float d = (nv(c, ivec3(1,0,0), 0) - nv(c, ivec3(-1,0,0), 0)) / (2.*uCell.x) + (nv(c, ivec3(0,1,0), 1) - nv(c, ivec3(0,-1,0), 1)) / (2.*uCell.y) + (nv(c, ivec3(0,0,1), 2) - nv(c, ivec3(0,0,-1), 2)) / (2.*uCell.z);
          gl_FragColor = vec4(d, 0., 0., 1.); }`,
        { uCell, tSolid, tV: v() },
      ),
      jacobi: pass(
        `${PRE} uniform sampler2D tP; uniform sampler2D tD; void main(){ ivec3 c = cellOf(ivec2(gl_FragCoord.xy)); vec3 w = 1. / (uCell * uCell);
          float s = w.x * (get(tP, c+ivec3(1,0,0)).r + get(tP, c-ivec3(1,0,0)).r) + w.y * (get(tP, c+ivec3(0,1,0)).r + get(tP, c-ivec3(0,1,0)).r) + w.z * (get(tP, c+ivec3(0,0,1)).r + get(tP, c-ivec3(0,0,1)).r);
          gl_FragColor = vec4((s - get(tD, c).r) / (2. * (w.x + w.y + w.z)), 0., 0., 1.); }`,
        { uCell, tP: v(), tD: { value: this.div.texture } },
      ),
      project: pass(
        `${PRE} uniform sampler2D tV; uniform sampler2D tP; uniform sampler2D tSolid; void main(){ ivec3 c = cellOf(ivec2(gl_FragCoord.xy)); vec4 v = get(tV, c);
          v.xyz -= vec3(get(tP, c+ivec3(1,0,0)).r - get(tP, c-ivec3(1,0,0)).r, get(tP, c+ivec3(0,1,0)).r - get(tP, c-ivec3(0,1,0)).r, get(tP, c+ivec3(0,0,1)).r - get(tP, c-ivec3(0,0,1)).r) / (2. * uCell);
          vec3 lo = vec3(equal(c, ivec3(0))), hi = vec3(equal(c, N - 1));
          v.xyz *= 1. - max(lo, hi); v.xyz *= 1. - get(tSolid, c).r; gl_FragColor = v; }`,
        { uCell, tSolid, tV: v(), tP: v() },
      ),
      dye: pass(
        `${PRE} uniform sampler2D tV; uniform sampler2D tQ; uniform sampler2D tSolid; uniform float dt; uniform vec4 uI; uniform vec4 uIC; uniform sampler2D uSilt; uniform sampler2D uBedMap; uniform float uShed; uniform float uSink; void main(){ ivec3 c = cellOf(ivec2(gl_FragCoord.xy)); vec3 g = vec3(c) + .5;
          vec3 vm = tri(tV, g - .5 * dt * get(tV, c).xyz / uCell).xyz; vec4 q = tri(tQ, g - dt * vm / uCell);
          vec4 n = (get(tQ, c+ivec3(1,0,0)) + get(tQ, c-ivec3(1,0,0)) + get(tQ, c+ivec3(0,1,0)) + get(tQ, c-ivec3(0,1,0)) + get(tQ, c+ivec3(0,0,1)) + get(tQ, c-ivec3(0,0,1))) / 6.;
          // Silt sinks out of the water again. Ink stays.
          if (uSink > 0.) q.a = tri(tQ, g - dt * (vm - vec3(0., .014, 0.)) / uCell).a;
          q = mix(q, n, clamp(dt * .25, 0., .3)) * exp(-dt * vec4(vec3(.018), max(.018, uSink)));
          if (uShed > 0.) { vec2 uv = g.xz / vec2(N.xz); float y = g.y * uCell.y - textureLod(uBedMap, uv, 0.).r, k = (y - .022) / .02; q.a += dt * uShed * textureLod(uSilt, uv, 0.).r * exp(-k * k); }
          vec3 p = g * uCell; p.xz -= vec2(N.xz) * uCell.xz * .5; vec3 d = p - uI.xyz; q += uIC * exp(-dot(d, d) / (uI.w * uI.w + 1e-9)) * dt;
          gl_FragColor = max(q, 0.); }`,
        {
          uCell,
          tSolid,
          tV: v(),
          tQ: v(),
          dt: { value: 0.016 },
          uI: { value: new Vector4(0, 0, 0, 0.001) },
          uIC: { value: new Vector4() },
          uSilt: v(),
          uBedMap: v(),
          uShed: { value: 0 },
          uSink: { value: 0 },
        },
      ),
    };
  }

  setTank(length: number, height: number, width: number) {
    this.size.set(length, height, width);
    this.cell.set(length / FLOW.x, height / FLOW.y, width / FLOW.z);
  }

  /** Mark rocks (x, y, z, r) as solid and planted volumes as drag. */
  setSolids(
    solids: ArrayLike<number>,
    plants: ArrayLike<number>,
    floor: (x: number, z: number) => number,
  ) {
    const d = this.solidData,
      { x: L, z: D } = this.size,
      { x: cx, y: cy, z: cz } = this.cell;
    d.fill(0);
    const at = (i: number, j: number, k: number) =>
      (((k / FLOW.cols) | 0) * FLOW.y + j) * W * 4 + ((k % FLOW.cols) * FLOW.x + i) * 4;
    for (let k = 0; k < FLOW.z; k++)
      for (let i = 0; i < FLOW.x; i++) {
        const top = floor((i + 0.5) * cx - L / 2, (k + 0.5) * cz - D / 2);
        for (let j = 0; j < FLOW.y && (j + 0.5) * cy < top; j++) d[at(i, j, k)] = 255;
      }
    // Only the cells around each sphere are visited.
    const each = (list: ArrayLike<number>, hit: (o: number, q: number) => void) => {
      for (let n = 0; n < list.length; n += 4) {
        const r = list[n + 3],
          x = list[n] + L / 2,
          y = list[n + 1],
          z = list[n + 2] + D / 2;
        const lo = (v: number, c: number) => Math.max(0, Math.floor((v - r) / c - 0.5)),
          hi = (v: number, c: number, m: number) => Math.min(m - 1, Math.ceil((v + r) / c - 0.5));
        for (let k = lo(z, cz); k <= hi(z, cz, FLOW.z); k++)
          for (let j = lo(y, cy); j <= hi(y, cy, FLOW.y); j++)
            for (let i = lo(x, cx); i <= hi(x, cx, FLOW.x); i++) {
              const q =
                (((i + 0.5) * cx - x) ** 2 +
                  ((j + 0.5) * cy - y) ** 2 +
                  ((k + 0.5) * cz - z) ** 2) /
                (r * r);
              if (q < 1) hit(at(i, j, k), q);
            }
      }
    };
    each(solids, (o) => {
      d[o] = 255;
    });
    each(plants, (o, q) => {
      d[o + 1] = Math.max(d[o + 1], (1 - q) * 110);
    });
    this.solid.needsUpdate = true;
  }

  push(s: Source) {
    if (this.nSrc >= MAX_SOURCES) return;
    this.src[this.nSrc].set(s.x, s.y, s.z, s.radius);
    this.srcV[this.nSrc].set(s.vx, s.vy, s.vz, s.grip);
    this.nSrc++;
  }

  /** Somebody has reached into the water. */
  stir() {
    this.stirred = 2.5;
  }

  addInk(i: Ink) {
    this.inks.push(i);
    this.dyeActive = 90;
    this.muddy = false;
  }

  /** Forgets what was queued for a frame that is not solved. */
  skip() {
    this.nSrc = 0;
    this.inks.length = 0;
  }

  /** Read the current again after the graphics context came back. */
  restored() {
    this.back.lost();
    this.sinceRead = 2;
  }

  /** Ink and silt come all of a sudden. */
  warm(r: WebGLRenderer) {
    warm(r, this.m.dye);
  }

  step(r: WebGLRenderer, dt: number) {
    if (this.back.take(r, this.incoming)) this.cpu = this.incoming;
    dt = Math.min(dt, 1 / 30);
    const { velocity: v, pressure: p, m } = this;
    const run = (mat: ShaderMaterial, out: PingPong) => {
      drawQuad(r, mat, out.write);
      out.swap();
    };
    m.advect.uniforms.tV.value = v.read.texture;
    m.advect.uniforms.dt.value = dt;
    m.advect.uniforms.nS.value = this.nSrc;
    run(m.advect, v);
    this.nSrc = 0;
    m.curl.uniforms.tV.value = v.read.texture;
    drawQuad(r, m.curl, this.curl);
    m.confine.uniforms.tV.value = v.read.texture;
    m.confine.uniforms.dt.value = dt;
    run(m.confine, v);
    m.div.uniforms.tV.value = v.read.texture;
    drawQuad(r, m.div, this.div);
    for (let i = 0; i < this.iterations; i++) {
      m.jacobi.uniforms.tP.value = p.read.texture;
      run(m.jacobi, p);
    }
    m.project.uniforms.tV.value = v.read.texture;
    m.project.uniforms.tP.value = p.read.texture;
    run(m.project, v);

    if (this.shed) {
      if (this.dyeActive <= 0) this.muddy = true;
      this.dyeActive = Math.max(this.dyeActive, 11);
      m.dye.uniforms.uSilt.value = this.shed.silt;
      m.dye.uniforms.uBedMap.value = this.shed.bed;
    }
    if (this.dyeActive > 0) {
      this.dyeActive -= dt;
      m.dye.uniforms.uShed.value = this.shed ? 0.7 : 0;
      m.dye.uniforms.uSink.value = this.muddy ? 0.42 : 0;
      const ink = this.inks.shift();
      m.dye.uniforms.tV.value = v.read.texture;
      m.dye.uniforms.tQ.value = this.dye.read.texture;
      m.dye.uniforms.dt.value = dt;
      if (ink) {
        (m.dye.uniforms.uI.value as Vector4).set(ink.x, ink.y, ink.z, ink.radius);
        (m.dye.uniforms.uIC.value as Vector4).set(ink.r, ink.g, ink.b, ink.cloud);
      } else (m.dye.uniforms.uIC.value as Vector4).set(0, 0, 0, 0);
      run(m.dye, this.dye);
    }
    this.sinceRead += dt;
    this.stirred -= dt;
    // A browser may stop for some milliseconds to hand it over, and the filter alone changes little.
    if (this.sinceRead > (this.stirred > 0 ? 0.3 : 1.6)) {
      this.sinceRead = 0;
      this.back.ask(r, v.read);
    }
  }

  /** Velocity on the CPU, a fraction of a second old. */
  sample = (x: number, y: number, z: number, out: Float32Array): void => {
    const b = this.cpu;
    if (!b) {
      out[0] = out[1] = out[2] = 0;
      return;
    }
    const i = Math.max(0, Math.min(FLOW.x - 1, ((x / this.size.x + 0.5) * FLOW.x) | 0));
    const j = Math.max(0, Math.min(FLOW.y - 1, ((y / this.size.y) * FLOW.y) | 0));
    const k = Math.max(0, Math.min(FLOW.z - 1, ((z / this.size.z + 0.5) * FLOW.z) | 0));
    const o = (((k / FLOW.cols) | 0) * FLOW.y + j) * W * 4 + ((k % FLOW.cols) * FLOW.x + i) * 4;
    out[0] = DataUtils.fromHalfFloat(b[o]);
    out[1] = DataUtils.fromHalfFloat(b[o + 1]);
    out[2] = DataUtils.fromHalfFloat(b[o + 2]);
  };

  dispose(r: WebGLRenderer) {
    this.back.dispose(r);
    this.velocity.dispose();
    this.dye.dispose();
    this.pressure.dispose();
    this.div.dispose();
    this.curl.dispose();
    this.solid.dispose();
    for (const x of Object.values(this.m)) x.dispose();
  }
}
