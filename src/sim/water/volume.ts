import {
  AddEquation,
  CustomBlending,
  Color,
  Matrix4,
  OneFactor,
  ShaderMaterial,
  Vector2,
  ZeroFactor,
  type Texture,
} from "three";
import { AQ_COMMON, AQ_LIGHT_FRAGMENT, type Shared, type Uniforms } from "../gl/shared";
import { SILT_MARCH } from "./silt";

/** Reuse the half-resolution volume pass and its depth-aware upsampler. The overhead
 * shadow map cannot see contacts beneath a canopy, inside a cave or under a fish. */
const CONTACT = /* glsl */ `
#if CONTACT_SAMPLES > 0
uniform sampler2D tScene;
uniform float uFocal;
vec3 surfaceAt(vec2 uv) {
  return toWorld(uv, textureLod(tDepth, uv, 0.).r);
}
vec3 tangentAt(vec2 uv, vec2 stepUV, vec3 p) {
  vec3 a = p - surfaceAt(uv - stepUV), b = surfaceAt(uv + stepUV) - p;
  return dot(a, a) < dot(b, b) ? a : b;
}
vec4 contact(vec2 uv, vec3 p, float jitter) {
  // Reconstruct the normal on this side of a silhouette. Depth is in metres
  // along the apparent camera ray, so the search radius follows the zoom.
  vec2 pixel = 1. / vec2(textureSize(tDepth, 0));
  vec3 tx = tangentAt(uv, vec2(pixel.x, 0.), p);
  vec3 ty = tangentAt(uv, vec2(0., pixel.y), p);
  vec3 n = normalize(cross(tx, ty));
  float z = -(viewMatrix * vec4(p, 1.)).z;
  const float radius = .036;
  vec2 extent = vec2(uRes.y / uRes.x, 1.) * min(.14, radius * uFocal / max(.01, z));
  float angle = jitter * 6.2831853;
  vec2 dir = vec2(cos(angle), sin(angle));
  float weight = 0.;
  vec3 colour = vec3(0.);
  for (int i = 0; i < CONTACT_SAMPLES; i++) {
    float t = (float(i) + .5) / float(CONTACT_SAMPLES);
    vec2 q = uv + dir * extent * t;
    vec3 delta = surfaceAt(q) - p;
    float d2 = dot(delta, delta);
    // Ignore far silhouettes and suppress self-shadowing on a continuous plane.
    float w = max(0., dot(n, delta) - .00055) * inversesqrt(max(d2, 1e-8));
    w *= max(0., 1. - d2 / (radius * radius));
    weight += w;
    colour += w * textureLod(tScene, q, 0.).rgb;
    dir = mat2(-.73737, .67549, -.67549, -.73737) * dir;
  }
  float blocked = min(.56, weight * (2.4 / float(CONTACT_SAMPLES)));
  // Keep the colour of nearby lit surfaces, bounded by the receiver's reflectance.
  vec3 here = textureLod(tScene, uv, 0.).rgb;
  vec3 incoming = colour / max(weight, .001);
  vec3 bounce = here * incoming / (here + incoming + .001);
  return vec4(.42 * blocked * bounce, blocked);
}
#endif
`;

/**
 * Light travelling through the water between the pane and whatever is behind it. Marches the refracted view ray and
 * gathers lamp light that has already been shaped by waves, plants and rocks, which gives shafts that sway with the
 * surface, and tints the ray where ink, cloudiness or stirred up silt is present.
 */
export function volumeMaterial(
  shared: Shared,
  dye: { value: Texture | null },
  haze: { value: Color },
  silt: Uniforms,
  steps: number,
  siltSteps: number,
  contactSamples: number,
): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...shared,
      ...silt,
      uDye: dye,
      uHaze: haze,
      tDepth: { value: null },
      tScene: { value: null },
      uFocal: { value: 1 },
      uRes: { value: new Vector2(1, 1) },
      uInvVP: { value: new Matrix4() },
      uDyeOn: { value: 0 },
      uShaft: { value: 1 },
    },
    defines: { STEPS: steps, SILT_STEPS: siltSteps, CONTACT_SAMPLES: contactSamples },
    vertexShader: /* glsl */ `
      uniform float uRefract; varying vec3 vW; varying vec4 vClip;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = uRefract > .5 ? projectionMatrix * viewMatrix * w : vec4(position.xy, 0., 1.); vClip = gl_Position; }`,
    fragmentShader: /* glsl */ `
      #define AQ_SHADOW_TAPS 1
      ${AQ_COMMON}
      ${AQ_LIGHT_FRAGMENT}
      ${SILT_MARCH}
      uniform vec3 uHaze; uniform float uRefract; uniform vec3 uPlaneN; uniform sampler2D tDepth; uniform sampler2D uDye; uniform mat4 uInvVP; uniform vec2 uRes; uniform float uDyeOn; uniform float uShaft;
      varying vec3 vW; varying vec4 vClip;
      vec3 toWorld(vec2 uv, float z){ vec4 h = uInvVP * vec4(vec3(uv, z) * 2. - 1., 1.); return h.xyz / h.w; }
      ${CONTACT}
      void main(){
        vec2 uv = gl_FragCoord.xy / uRes;
        vec3 far = toWorld(uv, texture2D(tDepth, uv).r);
        vec3 a, d;
        if (uRefract > .5) { a = vW; d = refract(normalize(vW - cameraPosition), uPlaneN, 1. / AQ_IOR); }
        else { a = cameraPosition; d = normalize(toWorld(uv, 1.) - cameraPosition); }
        float len = distance(far, a);
        vec3 lo = vec3(-uTank.x, 0., -uTank.z), hi = vec3(uTank.x, uTank.y, uTank.z);
        vec3 inv = 1. / (d + vec3(1e-6)); vec3 t1 = max((lo - a) * inv, (hi - a) * inv);
        len = min(len, max(min(min(t1.x, t1.y), t1.z), 0.));
        // No history buffer: keep the jitter fixed so still shafts and silt don't sparkle.
        float dt = len / float(STEPS), rnd = aqIgn(gl_FragCoord.xy);
        float cosT = dot(d, normalize(vec3(uSlope.x, 1., uSlope.y)));
        float ph = .55 + .45 * cosT * cosT + .5 * pow(max(cosT, 0.), 6.);
        vec3 sum = vec3(0.), tr = vec3(1.);
        float cloudAt = len; vec4 cloud = uSiltOn > 0. ? siltAlong(a, d, len, rnd, cloudAt) : vec4(0., 0., 0., 1.);
        for (int i = 0; i < STEPS; i++) {
          float t = dt * (float(i) + rnd), seen = t > cloudAt ? cloud.a : 1.; vec3 p = a + d * t;
          float depth = max(uTank.y - p.y, 0.);
          vec2 e = aqEntryUv(p);
          float lit = uShadowOn > .5 ? 1. - smoothstep(p.y + .004, p.y + .02, textureLod(uShadowMap, aqShadowUv(p), 1.).r) : 1.;
          vec3 c = aqCaustics(e, depth);
          c = mix(vec3(1.), c, .85);
          vec3 l = uLamp * c * lit * aqLampProfile(aqEntry(p), depth) * exp(-uAbsorb * depth);
          float dens = uScatterDensity * .34 * uShaft;
          vec3 ext = (uAbsorb + dens) * dt;
          if (uDyeOn > .5) {
            vec4 q = aqVolume(uDye, clamp(aqTankUv(p), 0., 1.));
            // The grid is coarser than the threads that ink hangs in, so those are drawn into it.
            if (q.r + q.g + q.b > .004) {
              // Coarse along the line of sight, where the march would step over them.
              vec3 w = p * vec3(46., 38., 7.) + vec3(0., uTime * .22, 0.);
              vec3 bend = vec3(aqNoise(w), aqNoise(w + 9.3), aqNoise(w + 23.7)) - .5;
              float thread = 1. - abs(2. * aqNoise(p * vec3(150., 46., 9.) + bend * 6. + vec3(0., uTime * .4, 0.)) - 1.);
              q.rgb = aqVolume(uDye, clamp(aqTankUv(p + bend * vec3(.034, .02, .034)), 0., 1.)).rgb * (.1 + 3.4 * pow(thread, 4.));
            }
            float mass = q.r + q.g + q.b;
            vec3 hue = mass > 1e-4 ? q.rgb / max(max(q.r, q.g), q.b) : vec3(1.);
            sum += seen * tr * (l * .16 + uAmbTop * .5) * (hue * mass * 6. + uHaze * q.a * 5.) * dt;
            ext += ((1. - hue) * mass * 16. + mass * 5. + q.a * 4.) * dt;
          }
          sum += seen * tr * l * ph * dens * dt;
          tr *= exp(-ext);
        }
        float left = uDyeOn > .5 ? clamp(dot(tr, vec3(.333)) / exp(-dot(uAbsorb + uScatterDensity * .34, vec3(.333)) * len), 0., 1.) : 1.;
        left *= cloud.a;
        #if CONTACT_SAMPLES > 0
          if (distance(far, a) <= len + .002) {
            vec4 occlusion = contact(uv, far, rnd);
            sum += left * occlusion.rgb;
            left *= 1. - occlusion.a;
          }
        #endif
        gl_FragColor = vec4(sum + cloud.rgb, 1. - left);
      }`,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: ZeroFactor,
  });
}
