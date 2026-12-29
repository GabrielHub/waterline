import {
  Color,
  Data3DTexture,
  DataTexture,
  LinearFilter,
  RedFormat,
  RepeatWrapping,
  UnsignedByteType,
  Vector2,
  Vector4,
  type ShaderMaterial,
  type Texture,
  type WebGLRenderer,
} from "three";
import { drawQuad, pass, PingPong, warm } from "../gl/quad";
import { AQ_COMMON, type Shared, type Uniforms } from "../gl/shared";

/** Most puffs that join the cloud in one frame. The others wait for the next. */
const MOST = 24;
/** The cloud never stands higher above the bed than this, m. */
export const DEEPEST = 0.05;

/** Some fine stuff that leaves the bed. */
export interface Puff {
  x: number;
  z: number;
  /** m */
  radius: number;
  /** How much light it takes from above in its middle, as optical depth. */
  mass: number;
  vx: number;
  vz: number;
  /** How high it stands, m. */
  high: number;
  /** Seconds until it leaves the bed. */
  after?: number;
}

/** What the cloud is made of. */
export interface Fines {
  /** Seconds until most of it is gone. */
  lasts: number;
  tint: readonly [number, number, number];
}

/** The part of the bed that a cloud may have reached by now: x0, z0, x1, z1. */
export type Reach = [number, number, number, number];

/** The reach a moment later. A cloud runs out quickly at first and then only drifts. */
export function spread(r: Reach, puffs: readonly Puff[], age: number, dt: number): Reach {
  const run = dt * (0.05 + 0.55 * Math.exp(-age * 1.4));
  let [a, b, c, d] = r;
  if (a <= c) {
    a -= run;
    b -= run;
    c += run;
    d += run;
  }
  for (const p of puffs) {
    const m = p.radius * 2 + 0.03;
    a = Math.min(a, p.x - m);
    b = Math.min(b, p.z - m);
    c = Math.max(c, p.x + m);
    d = Math.max(d, p.z + m);
  }
  return [a, b, c, d];
}
const NOWHERE: Reach = [1, 1, -1, -1];

/** Soft lumps that repeat, for the ragged look of a cloud. */
function lumps(): Data3DTexture {
  const n = 32,
    t = new Data3DTexture(new Uint8Array(n ** 3), n, n, n);
  let s = 7;
  const d = t.image.data as Uint8Array;
  for (let i = 0; i < d.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    d[i] = s >>> 24;
  }
  t.format = RedFormat;
  t.type = UnsignedByteType;
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/**
 * What a foot stirs up. A thin, heavy layer runs out over the bed by its own weight, as silt does under water: every
 * column of it has a mass, a height and a speed. The light march draws it as a body, and what is left of it goes into
 * the cloudiness of the current.
 */
export class Silt {
  /** Seconds in which there is still something to see. */
  left = 0;
  /** Read by the light march. */
  readonly view = {
    uSilt: { value: null as Texture | null },
    uBedMap: { value: null as Texture | null },
    uLumps: { value: lumps() },
    uSiltBox: { value: new Vector4(1, 1, -1, -1) },
    uSiltTint: { value: new Color() },
    uSiltOn: { value: 0 },
  } satisfies Uniforms;
  private field: PingPong;
  private m: ShaderMaterial;
  private queue: Puff[] = [];
  private p = Array.from({ length: MOST }, () => new Vector4());
  private v = Array.from({ length: MOST }, () => new Vector4());
  private reach: Reach = NOWHERE;
  private age = 0;
  private fresh = true;

  constructor(shared: Shared, [w, h]: readonly [number, number]) {
    this.field = new PingPong(w, h);
    this.m = pass(
      /* glsl */ `${AQ_COMMON} varying vec2 vUv; uniform sampler2D tS; uniform sampler2D uBedMap; uniform vec2 uPx; uniform float dt; uniform float uTau; uniform float uKeep; uniform int nP; uniform vec4 uP[${MOST}]; uniform vec4 uV[${MOST}];
      // Mass, mass times height, and speed along the bed.
      vec4 at(vec2 uv){ return texture2D(tS, uv) * uKeep; }
      float bed(vec2 uv){ vec2 n = vec2(textureSize(uBedMap, 0)); return texture2D(uBedMap, (uv * (n - 1.) + .5) / n).r; }
      // The speed just ahead of the cloud is that of its rim. Still water there would hold it up like a wall.
      vec2 speed(vec2 uv){
        vec4 c = at(uv); vec3 m = vec3(c.ba, 1.) * (c.r + 1e-5);
        for (int i = 0; i < 8; i++) { float a = float(i) * .7854; vec4 s = at(uv + vec2(cos(a), sin(a)) * uPx * 2.2); m += vec3(s.ba, 1.) * s.r * .5; }
        return m.xy / m.z;
      }
      void main(){
        vec2 size = 2. * uTank.xz, p = (vUv - .5) * size, cell = size * uPx; vec4 s = at(vUv);
        float h = clamp(s.g / max(s.r, 1e-4), .002, ${DEEPEST});
        vec2 drift = aqFlowAt(vec3(p.x, bed(vUv) + .008 + .5 * h, p.y)).xz * .6;
        vec2 own = speed(vUv), back = vUv - dt * (own + drift) / size;
        vec4 q = at(back); q.ba = speed(back);
        vec4 l = at(vUv - vec2(uPx.x, 0.)), r = at(vUv + vec2(uPx.x, 0.)), b = at(vUv - vec2(0., uPx.y)), f = at(vUv + vec2(0., uPx.y));
        // Where it runs apart it gets thinner and lower, where it runs together it piles up: that makes the thick rim.
        float gone = clamp(((r.b - l.b) / cell.x + (f.a - b.a) / cell.y) * .5 * dt, -.25, .25);
        q.r *= 1. - gone; q.g *= (1. - gone) * (1. - .6 * gone);
        vec2 slope = vec2(r.r - l.r, f.r - b.r) / (2. * cell), hill = vec2(bed(vUv + vec2(uPx.x, 0.)) - bed(vUv - vec2(uPx.x, 0.)), bed(vUv + vec2(0., uPx.y)) - bed(vUv - vec2(0., uPx.y))) / (2. * cell);
        q.ba -= dt * (.0016 * slope + .12 * min(q.r, 1.) * hill);
        float v = length(q.ba);
        vec3 n = vec3(p * 60., uTime * 1.3);
        q.ba += dt * 9. * v * (vec2(aqNoise(n), aqNoise(n + 37.)) - .5);
        q.ba *= exp(-dt * 2.1);
        // Clear water is drawn in from above.
        q.g += q.r * dt * (.15 * v + .003); q.rg *= exp(-dt / uTau);
        for (int i = 0; i < nP; i++) {
          vec2 d = p - uP[i].xy; float m = uP[i].w * exp(-dot(d, d) / (uP[i].z * uP[i].z)); if (m < 1e-4) continue;
          q.ba = mix(q.ba, uV[i].xy, m / (q.r + m)); q.r += m; q.g += m * uV[i].z;
        }
        vec2 wall = step(size * .5 - 1.5 * cell, abs(p)); q.ba *= 1. - wall;
        q.g = min(q.g, q.r * ${DEEPEST}); q.ba = clamp(q.ba, -.5, .5);
        gl_FragColor = q.r < 2e-4 ? vec4(0., 0., q.ba) : q; }`,
      {
        ...shared,
        tS: { value: null },
        uBedMap: this.view.uBedMap,
        uPx: { value: new Vector2(1 / w, 1 / h) },
        dt: { value: 0.016 },
        uTau: { value: 1 },
        uKeep: { value: 0 },
        nP: { value: 0 },
        uP: { value: this.p },
        uV: { value: this.v },
      },
    );
  }

  puff(p: Puff) {
    if (this.queue.length < MOST * 8 && p.mass > 0) this.queue.push(p);
  }

  clear() {
    this.queue = [];
    this.left = 0;
    this.view.uSiltOn.value = 0;
  }

  /** Moves the cloud on. Costs nothing while the water is clear. */
  step(r: WebGLRenderer, dt: number, fines: Fines, bed: DataTexture) {
    const now: Puff[] = [];
    if (this.queue.length)
      this.queue = this.queue.filter((p) => {
        p.after = (p.after ?? 0) - dt;
        if (p.after > 0 || now.length >= MOST) return true;
        now.push(p);
        return false;
      });
    if (now.length) {
      if (this.left <= 0) {
        this.reach = NOWHERE;
        this.fresh = true;
      }
      this.left = fines.lasts * 2.2;
      this.age = 0;
    }
    if (this.left <= 0) return;
    this.left -= dt;
    this.age += dt;
    this.reach = spread(this.reach, now, this.age, dt);
    now.forEach((p, i) => {
      this.p[i].set(p.x, p.z, p.radius, p.mass);
      this.v[i].set(p.vx, p.vz, p.high, 0);
    });
    const { view, m, field } = this,
      u = m.uniforms;
    view.uBedMap.value = bed;
    view.uSiltTint.value.setRGB(...fines.tint);
    view.uSiltBox.value.set(...this.reach);
    u.tS.value = field.read.texture;
    u.dt.value = Math.min(dt, 1 / 30);
    u.uTau.value = fines.lasts * 0.55;
    u.uKeep.value = this.fresh ? 0 : 1;
    u.nP.value = now.length;
    this.fresh = false;
    drawQuad(r, m, field.write);
    field.swap();
    view.uSilt.value = field.read.texture;
    // The last of it goes gently.
    view.uSiltOn.value = this.left > 0 ? Math.min(1, this.left / 0.8) : 0;
  }

  warm(r: WebGLRenderer) {
    warm(r, this.m);
  }

  dispose() {
    this.field.dispose();
    this.m.dispose();
    this.view.uLumps.value.dispose();
  }
}

/** GLSL for the light march: what the cloud adds to and takes from a line of sight. Needs AQ_COMMON and AQ_LIGHT_FRAGMENT. */
export const SILT_MARCH = /* glsl */ `
uniform sampler2D uSilt; uniform sampler2D uBedMap; uniform highp sampler3D uLumps; uniform vec4 uSiltBox; uniform vec3 uSiltTint; uniform float uSiltOn;
float siltBed(vec2 uv){ vec2 n = vec2(textureSize(uBedMap, 0)); return textureLod(uBedMap, (uv * (n - 1.) + .5) / n, 0.).r; }
float siltLumps(vec3 p){ return textureLod(uLumps, p / 32., 0.).r; }
/**
 * Three sizes of lumps that travel with the cloud, and how much more there is right above. They fade over to new ones
 * before they are pulled out of shape.
 */
vec2 siltRough(vec3 p, vec3 v){
  vec2 n = vec2(0.); float k = uTime * .9;
  for (int i = 0; i < 2; i++) {
    float f = fract(k + .5 * float(i)), w = 1. - abs(2. * f - 1.); vec3 q = (p - v * (f - .3) / .9) * 85. + float(i) * 11.3 + floor(k + .5 * float(i)) * 5.7;
    q += 1.3 * (vec3(siltLumps(q.zxy * .45), siltLumps(q.yzx * .45 + 9.), siltLumps(q * .45 + 17.)) - .5);
    float big = siltLumps(q); n += vec2(big * .52 + siltLumps(q * 2.13 + 3.) * .3 + siltLumps(q * 4.4 + 7.) * .18, siltLumps(q + vec3(0., .8, 0.)) - big) * w;
  }
  return n;
}
/** rgb light from the cloud, a what is left of the light behind it. first = distance at which it begins. */
vec4 siltAlong(vec3 a, vec3 d, float len, float rnd, out float first){
  first = len; vec4 o = vec4(0., 0., 0., 1.);
  vec2 inv = 1. / (d.xz + vec2(1e-6)), u = (uSiltBox.xy - a.xz) * inv, w = (uSiltBox.zw - a.xz) * inv, lo = min(u, w), hi = max(u, w);
  float t0 = max(max(lo.x, lo.y), 0.), t1 = min(min(hi.x, hi.y), len); if (t1 <= t0) return o;
  // Skips the clear water before the cloud.
  float leap = (t1 - t0) / 16.; bool found = false;
  for (int i = 0; i < 16; i++) {
    vec3 p = a + d * (t0 + leap); vec2 uv = p.xz / (2. * uTank.xz) + .5; vec4 s = textureLod(uSilt, uv, 0.);
    if (s.r > .002 && p.y < siltBed(uv) + clamp(s.g / s.r, .004, ${DEEPEST}) * 1.7 + .004) { found = true; break; } t0 += leap;
  }
  if (!found) return o;
  // Fine steps where the cloud begins, which is the part that is seen, and longer ones behind.
  float span = t1 - t0;
  for (int i = 0; i < SILT_STEPS; i++) {
    float x0 = float(i) / float(SILT_STEPS), x1 = float(i + 1) / float(SILT_STEPS), b0 = span * pow(x0, 1.5), dt = span * pow(x1, 1.5) - b0, t = t0 + b0 + dt * rnd;
    vec3 p = a + d * t; vec2 uv = p.xz / (2. * uTank.xz) + .5;
    vec4 s = textureLod(uSilt, uv, 0.); if (s.r < .003) continue;
    float h = clamp(s.g / s.r, .004, ${DEEPEST}) * (.25 + .75 * smoothstep(0., .5, s.r)), y = (p.y - siltBed(uv)) / h; if (y > 1.8 || y < -.5) continue;
    // The top stays behind and rolls over, which makes the rim curl.
    vec2 n = siltRough(vec3(p.x, p.y * 1.25, p.z), vec3(s.b, .25 * length(s.ba), s.a) * (1.35 - 1.5 * clamp(y, 0., 1.)));
    float body = 1. - smoothstep(.2, .95, y + (n.x - .5) * 2.1), rag = smoothstep(.0, .4, 1.35 * (1. - exp(-s.r * 3.)) - n.x);
    float rho = s.r / h * body * rag * 1.8 * uSiltOn; if (rho < .01) continue;
    if (first >= len) first = t;
    float depth = max(uTank.y - p.y, 0.), shade = uShadowOn > .5 ? 1. - smoothstep(p.y + .004, p.y + .02, textureLod(uShadowMap, aqShadowUv(p), 1.).r) : 1.;
    vec3 lamp = uLamp * mix(vec3(1.), min(aqCaustics(aqEntryUv(p), depth), 2.2), .4) * shade * aqLampProfile(aqEntry(p), depth) * exp(-uAbsorb * depth - s.r * max(1. - y, 0.) * .5) * clamp(.75 + 1.5 * n.y, .25, 1.5);
    float cut = exp(-rho * dt);
    o.rgb += o.a * (1. - cut) * uSiltTint * (lamp * .3 + uAmbTop * .8 + uAmbFront * .5) * exp(-(uAbsorb + uScatterDensity * .35) * t);
    o.a *= cut; if (o.a < .02) break;
  }
  return o;
}
`;
