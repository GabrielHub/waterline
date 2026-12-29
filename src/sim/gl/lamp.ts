import {
  Group,
  RectAreaLight,
  ShaderMaterial,
  type Color,
  type Vector2,
  type Vector4,
} from "three";
import { WATER_IOR, type Shared } from "./shared";

let tables: Promise<void> | undefined;

/** Only the two upper tiers need the lookup textures for integrating a rectangular emitter. */
export function prepareLamp() {
  return (tables ??= import("three/examples/jsm/lights/RectAreaLightUniformsLib.js").then(
    ({ RectAreaLightUniformsLib }) => RectAreaLightUniformsLib.init(),
  ));
}

/** The diffuser darkens towards the housing and at glancing angles. The LEDs
 * behind it are only distinguishable when their spacing spans several pixels. */
export function diffuser(rect: Vector4, light: Color, shared: Shared) {
  return new ShaderMaterial({
    uniforms: {
      uRect: { value: rect },
      uLight: { value: light },
      uBulbs: shared.uBulbs,
      uRoom: shared.uAmbFront,
    },
    vertexShader: `
      varying vec3 vLocal, vEye;
      void main() {
        vLocal = position;
        vec4 world = modelMatrix * vec4(position, 1.);
        vEye = cameraPosition - world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform vec4 uRect; uniform vec3 uLight, uRoom; uniform float uBulbs;
      varying vec3 vLocal, vEye;
      void main() {
        float edge, outputGain = 1.;
        if (uBulbs > 0.) {
          edge = uRect.z - length(vLocal.xz);
        } else {
          vec2 gap = uRect.yz - abs(vLocal.xz);
          edge = min(gap.x, gap.y);
          vec2 pitch = vLocal.xz / .024;
          vec2 pattern = cos(pitch * 6.283185) * (1. - smoothstep(.16, .5, fwidth(pitch)));
          outputGain += .11 * pattern.x + .16 * pattern.y;
        }
        float grazing = abs(normalize(vEye).y);
        float rim = smoothstep(0., .009, edge);
        float strength = mix(.14, 1., rim) * mix(.19, 1., sqrt(grazing));
        gl_FragColor = vec4(uLight * outputGain * strength + uRoom * .22, 1.);
      }`,
  });
}

/** Projected solid angle of a rectangle about a point directly under one corner. */
function corner(x: number, z: number, h: number) {
  const a = Math.hypot(x, h),
    b = Math.hypot(z, h);
  return 0.5 * ((x / a) * Math.atan(z / a) + (z / b) * Math.atan(x / b));
}

/** The lamp seen from below the water. Match the beam's irradiance at swimming depth,
 * then let the finite width of the source govern highlights and falloff. */
export function placeLamp(
  lights: Group,
  path: Vector2,
  water: number,
  { y, halfL, halfW, bulbs }: { y: number; halfL: number; halfW: number; bulbs: number },
) {
  lights.clear();
  const air = Math.max(0.01, y - water) * WATER_IOR;
  const h = air + 0.73 * water;
  path.set(air, h);
  // Use an equal-area square for each circular diffuser.
  const w = bulbs ? Math.sqrt(Math.PI) * 0.5 * halfW : halfL;
  const d = bulbs ? w : halfW;
  const count = bulbs || 1;
  let angle = 0;
  for (let i = 0; i < count; i++) {
    const x = ((2 * i + 1) / count - 1) * halfL;
    const panel = new RectAreaLight(0xffffff, 1, 2 * w, 2 * d);
    panel.rotation.x = -Math.PI / 2;
    panel.position.set(x, water + air, 0);
    angle += 2 * (corner(x + w, d, h) - corner(x - w, d, h));
    lights.add(panel);
  }
  for (const panel of lights.children) (panel as RectAreaLight).intensity = 1 / angle;
  lights.updateMatrixWorld();
}
