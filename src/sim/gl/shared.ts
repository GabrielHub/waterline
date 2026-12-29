import {
  Color,
  DataTexture,
  Matrix4,
  RGBAFormat,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  type IUniform,
  type Texture,
} from "three";

/** 1x1 texture so samplers are always bound. */
export function solidTexture(r: number, g: number, b: number, a = 255): DataTexture {
  const t = new DataTexture(new Uint8Array([r, g, b, a]), 1, 1, RGBAFormat, UnsignedByteType);
  t.needsUpdate = true;
  return t;
}

export const WATER_IOR = 1.333;

/** Grid of the 3D flow solver, stored as an atlas of XY slices stacked along Z. */
export const FLOW = { x: 64, y: 32, z: 32, cols: 8, rows: 4 } as const;

export type Uniforms = Record<string, IUniform>;

/**
 * Uniforms shared by every material that lives in the water. One object per engine,
 * so a value set once is seen by all passes.
 */
export function createShared() {
  const white = solidTexture(255, 255, 255);
  const black = solidTexture(0, 0, 0, 0);
  return {
    uTime: { value: 0 },
    /** half length, water height, half width, rim height (metres) */
    uTank: { value: new Vector4(0.45, 0.42, 0.225, 0.45) },
    /** Undoes the mirror transform used for internal reflections. */
    uW2T: { value: new Matrix4() },
    /** 1 while drawing the interior through a flat pane or the top surface. */
    uRefract: { value: 0 },
    uPlaneP: { value: new Vector3() },
    uPlaneN: { value: new Vector3(0, 0, 1) },
    /** 1 keeps only what is under water, -1 only what is above it, 0 everything. */
    uClip: { value: 0 },
    /** Items nearer to the eye than this thin out, m. */
    uVeil: { value: 0 },
    /** Horizontal travel of lamp light per metre of depth, after refraction. */
    uSlope: { value: new Vector2(0.06, 0.1) },
    uLamp: { value: new Color(1, 1, 1) },
    /** Lamp footprint: half length, half width (m), softness, front bias. */
    uLampShape: { value: new Vector4(0.42, 0.14, 0.12, 0) },
    /** Apparent height above water and distance to the reference swimming depth. */
    uLampPath: { value: new Vector2(0.14, 0.44) },
    /** Zero for a continuous strip, otherwise the number of pendant lights. */
    uBulbs: { value: 0 },
    uCaustic: { value: black as Texture },
    uCausticDepths: { value: new Vector4(0.08, 0.18, 0.3, 0.42) },
    uCausticGain: { value: 1 },
    uShadowMap: { value: white as Texture },
    uShadowOn: { value: 0 },
    uShadowTexel: { value: new Vector2(1 / 2048, 1 / 1024) },
    uShadowTaps: { value: 12 },
    /** per metre */
    uAbsorb: { value: new Vector3(0.45, 0.12, 0.1) },
    uScatter: { value: new Vector3(0.05, 0.08, 0.08) },
    uScatterDensity: { value: 0.25 },
    uAmbTop: { value: new Color(0.16, 0.2, 0.2) },
    uAmbBottom: { value: new Color(0.05, 0.05, 0.04) },
    uAmbFront: { value: new Color(0.05, 0.05, 0.05) },
    uBounce: { value: new Color(0.2, 0.17, 0.13) },
    uFlow: { value: black as Texture },
    uFlowOn: { value: 0 },
    uAlgae: { value: 0 },
    uSway: { value: 1 },
    uWaves: { value: black as Texture },
  } satisfies Uniforms;
}
export type Shared = ReturnType<typeof createShared>;

/** Declarations and helpers usable in vertex and fragment shaders. */
export const AQ_COMMON = /* glsl */ `
#ifndef AQ_COMMON
#define AQ_COMMON
uniform float uTime;
uniform vec4 uTank;
uniform mat4 uW2T;
uniform float uClip;
uniform float uVeil;
uniform vec2 uSlope;
uniform sampler2D uFlow;
uniform float uFlowOn;
const float AQ_IOR = ${WATER_IOR.toFixed(3)};

float aqHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float aqHash3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float aqNoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(aqHash3(i), aqHash3(i+vec3(1,0,0)), f.x), mix(aqHash3(i+vec3(0,1,0)), aqHash3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(aqHash3(i+vec3(0,0,1)), aqHash3(i+vec3(1,0,1)), f.x), mix(aqHash3(i+vec3(0,1,1)), aqHash3(i+vec3(1,1,1)), f.x), f.y), f.z);
}
float aqIgn(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

const vec3 AQ_FLOW_N = vec3(${FLOW.x}., ${FLOW.y}., ${FLOW.z}.);
const vec2 AQ_FLOW_T = vec2(${FLOW.cols}., ${FLOW.rows}.);
vec4 aqFlowSlice(sampler2D t, vec2 uv, float s){
  vec2 cell = vec2(mod(s, AQ_FLOW_T.x), floor(s / AQ_FLOW_T.x));
  vec2 inner = clamp(uv * AQ_FLOW_N.xy, vec2(.5), AQ_FLOW_N.xy - .5) / AQ_FLOW_N.xy;
  return textureLod(t, (cell + inner) / AQ_FLOW_T, 0.);
}
/** Trilinear lookup in an atlas at 0..1 tank coordinates. */
vec4 aqVolume(sampler2D t, vec3 uvw){
  float z = clamp(uvw.z * AQ_FLOW_N.z - .5, 0., AQ_FLOW_N.z - 1.);
  float s = floor(z);
  return mix(aqFlowSlice(t, uvw.xy, s), aqFlowSlice(t, uvw.xy, min(s + 1., AQ_FLOW_N.z - 1.)), z - s);
}
vec3 aqTankUv(vec3 p){ return vec3(p.x / (2.*uTank.x) + .5, p.y / uTank.y, p.z / (2.*uTank.z) + .5); }
/** Water velocity in m/s at a tank-space position. */
vec3 aqFlowAt(vec3 p){ return uFlowOn * aqVolume(uFlow, clamp(aqTankUv(p), 0., 1.)).xyz; }
#endif
`;

/** Vertex helper: exact refraction of a point through a flat interface (Snell, solved by Newton steps). */
export const AQ_REFRACT_VERTEX = /* glsl */ `
uniform float uRefract;
uniform vec3 uPlaneP;
uniform vec3 uPlaneN;
/** Returns the apparent position; c is where the ray crosses the pane; len is the path length in water. */
vec3 aqApparent(vec3 p, vec3 eye, out vec3 c, out float len){
  float he = dot(eye - uPlaneP, uPlaneN);
  float hp = -dot(p - uPlaneP, uPlaneN);
  if (uRefract < .5 || he <= 1e-4) { c = eye; len = distance(eye, p); return p; }
  hp = max(hp, 1e-5);
  vec3 fe = eye - uPlaneN * he, fp = p + uPlaneN * hp;
  vec3 lat = fp - fe; float d = length(lat); vec3 dir = lat / max(d, 1e-6);
  float x = d * he / (he + hp / AQ_IOR);
  for (int i = 0; i < 5; i++) {
    float a = x*x + he*he, b = (d-x)*(d-x) + hp*hp;
    float f = x * inversesqrt(a) - AQ_IOR * (d-x) * inversesqrt(b);
    float g = he*he / (a*sqrt(a)) + AQ_IOR * hp*hp / (b*sqrt(b));
    x = clamp(x - f/g, 0., d);
  }
  c = fe + dir * x;
  len = distance(c, p);
  return c + normalize(c - eye) * len;
}
`;

/** Fragment helpers: lamp light in the water (caustics, soft shadow, absorption) and ambient. */
export const AQ_LIGHT_FRAGMENT = /* glsl */ `
#ifndef AQ_LIGHT
#define AQ_LIGHT
uniform vec3 uLamp;
uniform vec4 uLampShape;
uniform vec2 uLampPath;
uniform float uBulbs;
uniform sampler2D uCaustic;
uniform vec4 uCausticDepths;
uniform float uCausticGain;
uniform sampler2D uShadowMap;
uniform float uShadowOn;
uniform vec2 uShadowTexel;
uniform int uShadowTaps;
uniform vec3 uAbsorb;
uniform vec3 uScatter;
uniform float uScatterDensity;
uniform vec3 uAmbTop;
uniform vec3 uAmbBottom;
uniform vec3 uAmbFront;
uniform vec3 uBounce;

vec2 aqEntry(vec3 p){ return p.xz + uSlope * max(uTank.y - p.y, 0.); }
vec2 aqEntryUv(vec3 p){ return aqEntry(p) / (2. * uTank.xz) + .5; }
/** The shadow map reaches past the glass, because lamp light leans and points near the front pane look up beyond it. */
vec2 aqShadowSpan(){ return 2. * (uTank.xz + uSlope * uTank.y); }
vec2 aqShadowUv(vec3 p){ return aqEntry(p) / aqShadowSpan() + .5; }

vec3 aqCausticSlice(vec2 uv, int i){
  // Light that would have entered beyond a pane was reflected by it.
  uv = 1. - abs(1. - abs(uv));
  vec2 cell = vec2(float(i & 1), float(i >> 1));
  return textureLod(uCaustic, (clamp(uv, .004, .996) + cell) * .5, 0.).rgb;
}
/** Focused light, 1 = flat. Interpolated between four depth slices. */
vec3 aqCaustics(vec2 uv, float depth){
  vec4 d = uCausticDepths;
  vec3 v;
  if (depth < d.x) v = mix(vec3(1.), aqCausticSlice(uv, 0), depth / d.x);
  else if (depth < d.y) v = mix(aqCausticSlice(uv, 0), aqCausticSlice(uv, 1), (depth - d.x) / (d.y - d.x));
  else if (depth < d.z) v = mix(aqCausticSlice(uv, 1), aqCausticSlice(uv, 2), (depth - d.y) / (d.z - d.y));
  else v = mix(aqCausticSlice(uv, 2), aqCausticSlice(uv, 3), clamp((depth - d.z) / (d.w - d.z), 0., 1.));
  // A finite light source fills the dark troughs and limits even overlapping folds.
  // Keep unit irradiance unchanged for flat water.
  vec3 delta = v - 1.;
  return 1. + uCausticGain * delta / (1. + 1.5 * abs(delta));
}
/** Lamp footprint on the surface; spreads out with depth. */
float aqLampProfile(vec2 e, float depth){
  vec2 s = uLampShape.xy + depth * .55;
  vec2 q = abs(e - vec2(0., uLampShape.w)) / s;
  float soft = uLampShape.z + depth * .8;
  vec2 f = 1. - smoothstep(1. - soft, 1. + soft + .35, q);
  if (uBulbs > 0.) {
    // Overlapping pools merge with depth. Keep the same mean power as the strip.
    float spacing = 2. * uLampShape.x / uBulbs;
    float spread = (uLampShape.y + .65 * depth) / spacing;
    f.x *= 1. - .7 * exp(-5. * spread * spread) * cos(6.2831853 * (e.x + uLampShape.x) / spacing);
  }
  return mix(.16, 1., f.x * f.y);
}
// Ordered so that the first 4, 6 or 10 points are balanced around the centre as well.
const vec2 AQ_POISSON[12] = vec2[12](vec2(-.84,-.074),vec2(-.203,.621),vec2(.185,-.893),vec2(.896,.412),vec2(-.696,.457),vec2(.473,-.48),vec2(-.326,-.406),vec2(.519,.767),vec2(.507,.064),vec2(-.792,-.598),vec2(.962,-.195),vec2(-.322,-.933));
/** Soft shadow: penumbra widens with the distance to the caster because the lamp is a wide panel. */
float aqShadow(vec2 uv, float y, float rnd){
  if (uShadowOn < .5) return 1.;
  float a = rnd * .65; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec2 perM = 1. / aqShadowSpan(); int taps = min(AQ_SHADOW_TAPS, uShadowTaps);
  // Always search the centre. The ring alone can miss a narrow leaf or a fin entirely.
  float bias = .0025, centre = textureLod(uShadowMap, uv, 0.).r;
  float n = step(y + bias, centre), blk = centre * n;
  for (int i = 0; i < AQ_SHADOW_TAPS; i++) {
    if (i >= taps) break;
    float reach = i < 4 ? .007 : .022;
    float h = textureLod(uShadowMap, uv + r * AQ_POISSON[i] * reach * perM, 0.).r;
    if (h > y + bias) { blk += h; n += 1.; }
  }
  if (n < .5) return 1.;
  float pen = clamp((blk / n - y) * .3, .0012, .05);
  // Each sample covers its share of the penumbra through the mip chain, which keeps wide shadows free of grain.
  float lod = clamp(log2(pen * perM.x / uShadowTexel.x * .6), 0., 4.5), soft = .006 + pen * .12;
  float lit = 0.;
  for (int i = 0; i < AQ_SHADOW_TAPS; i++) {
    if (i >= taps) break;
    float h = textureLod(uShadowMap, uv + r * AQ_POISSON[i] * pen * perM, lod).r;
    lit += 1. - smoothstep(y + bias, y + bias + soft, h);
  }
  return lit / float(taps);
}
/** How open the sky is above a point, from the blurred shadow map. */
float aqOpenness(vec2 uv, float y){
  if (uShadowOn < .5) return 1.;
  // Keep the contact and canopy footprints in metres across quality tiers and tank sizes.
  float lod = max(0., log2(.012 / (uShadowTexel.x * aqShadowSpan().x)));
  float a = textureLod(uShadowMap, uv, lod).r, b = textureLod(uShadowMap, uv, lod + 2.).r;
  return 1. - smoothstep(.002, .065, a - y) * .4 - smoothstep(.006, .19, b - y) * .38;
}
vec3 aqLampAt(vec3 p, float rnd){
  float depth = max(uTank.y - p.y, 0.);
  vec2 uv = aqEntryUv(p);
  return uLamp * aqCaustics(uv, depth) * aqShadow(aqShadowUv(p), p.y, rnd) * aqLampProfile(aqEntry(p), depth) * exp(-uAbsorb * depth);
}
/**
 * On an upright pane the light glances off from the whole width of the lamp, which blurs the bright lines. The samples
 * stay where they are: turned from pixel to pixel they would leave a woven pattern on a plain light background.
 */
vec3 aqLampOnPane(vec3 p){
  float depth = max(uTank.y - p.y, 0.);
  vec2 uv = aqEntryUv(p), spread = (.006 + depth * .03) / uTank.xz;
  vec3 c = vec3(0.);
  for (int i = 0; i < 12; i++) c += aqCaustics(uv + AQ_POISSON[i] * spread, depth);
  // Resolve the wide penumbra on a smooth background without rotating the
  // blocker search from pixel to pixel or imprinting the sampling pattern.
  float shade = mix(aqOpenness(aqShadowUv(p), p.y), aqShadow(aqShadowUv(p), p.y, .5), .4);
  return uLamp * mix(vec3(1.), c / 12., .75) * shade * aqLampProfile(aqEntry(p), depth) * exp(-uAbsorb * depth);
}
/** The lamp without ripples or shadows. */
vec3 aqLampEven(vec3 p){
  float depth = max(uTank.y - p.y, 0.);
  return uLamp * aqLampProfile(aqEntry(p), depth) * exp(-uAbsorb * depth);
}
vec3 aqAmbientAt(vec3 p, vec3 n, float open){
  float depth = max(uTank.y - p.y, 0.);
  vec3 up = uAmbTop * open * exp(-uAbsorb * depth);
  // One diffuse bounce from the bed. The light has travelled down through the
  // water and back up, and the substrate subtends less of the sky with height.
  float h = clamp(p.y / uTank.y, 0., 1.);
  vec3 bounce = uBounce * uLamp * exp(-uAbsorb * (uTank.y + p.y));
  bounce *= .24 * open * mix(1., .18, h) * (.5 - .5 * n.y);
  vec3 fill = uAmbFront * (.35 + .65 * max(n.z, 0.)) * mix(.55, 1., open);
  return mix(uAmbBottom, up, n.y * .5 + .5) + fill + bounce;
}
vec3 aqAmbientAt(vec3 p, vec3 n){
  return aqAmbientAt(p, n, aqOpenness(aqShadowUv(p), p.y));
}
/** Water between the eye and the point: absorption plus ambient haze. */
vec3 aqThroughWater(vec3 c, float len){
  vec3 t = exp(-(uAbsorb + uScatterDensity * .35) * len);
  return c * t + uScatter * (1. - exp(-uScatterDensity * len));
}
#endif
`;
