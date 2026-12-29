import {
  AdditiveBlending,
  FloatType,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  BufferAttribute,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { drawQuad, nearest, pass, PingPong, target } from "../gl/quad";

const MAX_SPLATS = 256;

/**
 * Water surface as a spectral solution of linear capillary-gravity waves in a glass box.
 *
 * The height field is stored as cosine modes, which satisfy the no-flow condition at the glass exactly, so rings
 * reflect off the walls. Every mode is advanced by its closed-form oscillation with the true dispersion relation
 *   w^2 = (g k + (sigma/rho) k^3) tanh(k D)
 * so small ripples outrun large ones the way they do in real water, and the step is stable for any dt.
 * Forward and inverse transforms are direct sums, which is cheap at these grid sizes and gives exact slopes.
 */
export class Waves {
  /** RGBA: height (m), dh/dx, dh/dz, vertical speed. */
  readonly field: WebGLRenderTarget;
  private state: PingPong;
  private force: WebGLRenderTarget;
  private fz: WebGLRenderTarget;
  private iz: WebGLRenderTarget;
  private splatScene = new Scene();
  private splatCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private splats = new Float32Array(MAX_SPLATS * 4);
  private count = 0;
  private elapsed = 0;
  private circulation = 0;
  private attr: InstancedBufferAttribute;
  private geo: InstancedBufferGeometry;
  private mForwardZ: ShaderMaterial;
  private mStep: ShaderMaterial;
  private mInvZ: ShaderMaterial;
  private mInvX: ShaderMaterial;
  private size: Vector2;
  readonly nx: number;
  readonly nz: number;

  /** Without 32-bit targets the modes are stored 256 times larger, which keeps small ripples out of the denormal range. */
  private gain: number;

  constructor(nx: number, nz: number, float = true) {
    this.gain = float ? 1 : 256;
    this.nx = nx;
    this.nz = nz;
    this.size = new Vector2(1, 0.5);
    const f32 = { type: float ? FloatType : HalfFloatType, ...nearest };
    // The lamp and grazing views see a footprint of the surface, not a single slope.
    this.field = target(nx, nz, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    this.state = new PingPong(nx, nz, f32);
    this.force = target(nx, nz);
    this.fz = target(nx, nz, f32);
    this.iz = target(nx, nz, f32);

    this.geo = new InstancedBufferGeometry();
    this.geo.setAttribute(
      "position",
      new BufferAttribute(
        new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]),
        3,
      ),
    );
    this.attr = new InstancedBufferAttribute(this.splats, 4);
    this.geo.setAttribute("aSplat", this.attr);
    const splat = new Mesh(
      this.geo,
      new ShaderMaterial({
        uniforms: { uSize: { value: this.size } },
        vertexShader: `attribute vec4 aSplat; uniform vec2 uSize; varying vec2 vQ; varying float vA;
          void main(){ vQ = position.xy * 2.6; vA = aSplat.w; vec2 p = aSplat.xy + position.xy * aSplat.z * 2.6; gl_Position = vec4(p / (uSize * .5), 0., 1.); }`,
        fragmentShader: `varying vec2 vQ; varying float vA; void main(){ float r2 = dot(vQ, vQ); gl_FragColor = vec4(vA * (1. - .5 * r2) * exp(-r2), 0., 0., 1.); }`,
        blending: AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      }),
    );
    splat.frustumCulled = false;
    this.splatScene.add(splat);

    const pre = `precision highp float; precision highp sampler2D; const int NX = ${nx}; const int NZ = ${nz}; const float PI = 3.141592653589793;`;
    this.mForwardZ = pass(
      `${pre} uniform sampler2D tF; void main(){ ivec2 q = ivec2(gl_FragCoord.xy); float s = 0.; float k = PI * float(q.y) / float(NZ);
      for (int j = 0; j < NZ; j++) s += texelFetch(tF, ivec2(q.x, j), 0).r * cos(k * (float(j) + .5));
      gl_FragColor = vec4(s * (q.y == 0 ? 1. : 2.) / float(NZ), 0., 0., 1.); }`,
      { tF: { value: this.force.texture } },
    );
    this.mStep = pass(
      `${pre} uniform sampler2D tF; uniform sampler2D tS; uniform float dt; uniform float depth; uniform vec2 uSize; uniform float damp;
      uniform float uClock; uniform float uCurrent;
      // Slow changes of pressure under the surface shift the resting height of the modes.
      // The return sets the strength. Phases are fixed per mode, independent of frame rate.
      float equilibrium(ivec2 q, float k) {
        if (k > 110.) return 0.;
        vec2 phase = fract(vec2(q) * mat2(.3183, .7549, .5698, .4142));
        phase = fract((phase + 17.37) * (phase.yx + vec2(27.83, 49.19)));
        float band = (k - 56.) / 16.;
        float axis = q.x == 0 || q.y == 0 ? .5 : 1.;
        return uCurrent * axis * exp(-.5 * band * band) *
          cos(6.2831853 * phase.x + uClock * (1.1 + 2.8 * phase.y));
      }
      void main(){ ivec2 q = ivec2(gl_FragCoord.xy); float s = 0.; float a = PI * float(q.x) / float(NX);
        for (int i = 0; i < NX; i++) s += texelFetch(tF, ivec2(i, q.y), 0).r * cos(a * (float(i) + .5));
        s *= (q.x == 0 ? 1. : 2.) / float(NX);
        vec2 hv = texelFetch(tS, q, 0).rg;
        vec2 kk = PI * vec2(q) / uSize; float k = length(kk);
        if (k < 1e-4) { gl_FragColor = vec4(0.); return; }
        hv.y += s;
        float w = sqrt((9.81 * k + 7.2e-5 * k*k*k) * tanh(k * depth));
        float rest = equilibrium(q, k);
        hv.x -= rest;
        float c = cos(w * dt), n = sin(w * dt);
        vec2 r = vec2(hv.x * c + hv.y / w * n, hv.y * c - hv.x * w * n);
        float g = damp + 2.2e-6 * k * k + .0009 * w;
        vec2 e = vec2(q) / vec2(float(NX), float(NZ));
        // Damp unresolved capillary waves per second, including on low-refresh displays.
        float tail = smoothstep(.55, .98, max(e.x, e.y));
        g += 30. * tail + 5. * smoothstep(100., 340., k);
        r *= exp(-g * dt);
        r.x += rest;
        gl_FragColor = vec4(r, 0., 1.); }`,
      {
        tF: { value: this.fz.texture },
        tS: { value: null },
        dt: { value: 1 / 60 },
        depth: { value: 0.4 },
        uSize: { value: this.size },
        damp: { value: 0.55 },
        uClock: { value: 0 },
        uCurrent: { value: 0 },
      },
    );
    this.mInvZ = pass(
      `${pre} uniform sampler2D tS; uniform vec2 uSize; void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec3 o = vec3(0.); float z = PI * (float(q.y) + .5) / float(NZ);
      for (int n = 0; n < NZ; n++) { vec2 s = texelFetch(tS, ivec2(q.x, n), 0).rg; float f = float(n); o.x += s.x * cos(f * z); o.y -= s.x * (f * PI / uSize.y) * sin(f * z); o.z += s.y * cos(f * z); }
      gl_FragColor = vec4(o, 1.); }`,
      { tS: { value: null }, uSize: { value: this.size } },
    );
    this.mInvX = pass(
      `${pre} uniform sampler2D tS; uniform vec2 uSize; void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec4 o = vec4(0.); float x = PI * (float(q.x) + .5) / float(NX);
      for (int m = 0; m < NX; m++) { vec3 s = texelFetch(tS, ivec2(m, q.y), 0).rgb; float f = float(m); float c = cos(f * x), n = sin(f * x);
        o.x += s.x * c; o.y -= s.x * (f * PI / uSize.x) * n; o.z += s.y * c; o.w += s.z * c; }
      gl_FragColor = o / ${this.gain.toFixed(1)}; }`,
      { tS: { value: this.iz.texture }, uSize: { value: this.size } },
    );
  }

  setTank(length: number, width: number, depth: number) {
    this.size.set(length, width);
    this.mStep.uniforms.depth.value = depth;
  }

  /** Push on the surface: position (m), radius (m), strength (m/s). Negative pushes down. */
  splat(x: number, z: number, radius: number, strength: number) {
    if (this.count >= MAX_SPLATS) return;
    const o = this.count++ * 4;
    this.splats[o] = x;
    this.splats[o + 1] = z;
    this.splats[o + 2] = radius;
    this.splats[o + 3] = strength * this.gain;
  }

  step(r: WebGLRenderer, dt: number, current: number) {
    const clear = r.autoClear;
    r.autoClear = true;
    this.geo.instanceCount = this.count;
    this.attr.needsUpdate = true;
    r.setRenderTarget(this.force);
    r.clear();
    if (this.count) r.render(this.splatScene, this.splatCam);
    this.count = 0;
    r.autoClear = false;
    drawQuad(r, this.mForwardZ, this.fz);
    this.mStep.uniforms.tS.value = this.state.read.texture;
    dt = Math.min(dt, 1 / 20);
    this.elapsed += dt;
    this.circulation += (current - this.circulation) * (1 - Math.exp(-dt * 2));
    this.mStep.uniforms.dt.value = dt;
    this.mStep.uniforms.uClock.value = this.elapsed;
    // The number of excited modes grows with area. Normalise their combined RMS height.
    this.mStep.uniforms.uCurrent.value =
      (this.circulation * this.gain * 0.00008) /
      Math.sqrt(Math.max(0.04, this.size.x * this.size.y));
    drawQuad(r, this.mStep, this.state.write);
    this.state.swap();
    this.mInvZ.uniforms.tS.value = this.state.read.texture;
    drawQuad(r, this.mInvZ, this.iz);
    drawQuad(r, this.mInvX, this.field);
    r.autoClear = clear;
  }

  dispose() {
    for (const t of [this.field, this.force, this.fz, this.iz]) t.dispose();
    this.state.dispose();
    this.geo.dispose();
    for (const m of [this.mForwardZ, this.mStep, this.mInvZ, this.mInvX]) m.dispose();
  }
}
