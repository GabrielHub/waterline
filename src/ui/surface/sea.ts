import { compile, uniforms, waveTexture } from "./gl";
import { LIGHT, WATER } from "./light";
import { surfaceHeights } from "./surface";

/** Room above the resting surface for waves, in px. */
export const REACH = 48;

const VERTEX = /* glsl */ `
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

const FRAGMENT = /* glsl */ `
uniform vec2 uSize;     // of the canvas in CSS px
uniform float uScale;   // canvas px per CSS px
uniform float uTop;     // depth of the canvas top under the resting surface
uniform float uWindow;
uniform float uTime;
uniform sampler2D uWave;
uniform vec3 uGlow, uMid, uDeep;
uniform float uClear;   // 0 water .. 1 gone
out vec4 colour;
${LIGHT}
// Small ripples on the surface as seen from below. q is a place on the surface: along and away from the glass.
float ripple(vec2 q, float t) {
  return noise(q * vec2(0.0042, 0.0085) + vec2(t * 0.16, t * 0.10)) * 0.6
    + noise(q * vec2(0.0095, 0.019) - vec2(t * 0.21, t * 0.13) + 7.0) * 0.3
    + noise(q * vec2(0.022, 0.041) + vec2(-t * 0.2, t * 0.3)) * 0.1;
}
void main() {
  float x = gl_FragCoord.x / uScale, y = uSize.y - gl_FragCoord.y / uScale + uTop, t = uTime;
  float d = y - wave(x);
  float cover = clamp(d * uScale + 0.5, 0.0, 1.0);
  if (cover <= 0.0) { colour = vec4(0.0); return; }
  // A phone would lie in the pool of light as a whole, so there the light fades sooner.
  float narrow = clamp((1100.0 - uWindow) / 700.0, 0.0, 1.0);
  float below = max(d, 0.0), middle = uWindow * 0.5, lit = pool(x) * (1.0 - 0.45 * narrow);
  float fall = exp(-below / mix(430.0, 260.0, narrow));

  vec3 c = mix(uDeep, uMid, exp(-max(d - 60.0, 0.0) / 520.0));
  c = mix(c, uGlow, fall * (0.10 + 0.25 * lit));
  float ray = below < 2600.0 ? shafts(x, below, t) * exp(-below / 560.0) : 0.0;
  c += uGlow * ray * 0.23;
  if (below < 1100.0)
    c += uGlow * dapple(vec2(x - middle, d) * (1.0 + 0.12 * sin(d * 0.002)), t)
      * exp(-max(d - 40.0, 0.0) / mix(280.0, 200.0, narrow)) * smoothstep(30.0, 150.0, d) * (0.11 + 0.17 * lit);

  // The underside of the surface: a mirror that runs from the front glass to the back wall.
  float eye = 300.0, away = 900.0, tank = 460.0;
  float band = eye * tank / (away + tank) + (noise(vec2(x * 0.012, t * 0.35)) - 0.5) * 5.0
    + (noise(vec2(x * 0.045, t * 0.6 + 9.0)) - 0.5) * 2.2;
  if (d < band + 2.0) {
    float z = d * away / (eye - d);
    vec2 s = vec2(middle + (x - middle) * (1.0 + z / away), z * 1.9);
    float h = ripple(s, t), push = (wave(s.x + 8.0) - wave(s.x - 8.0)) / 16.0;
    float along = (ripple(s + vec2(6, 0), t) - h) * 34.0 + push * 3.0;
    float back = (ripple(s + vec2(0, 6), t) - h) * 22.0 + wave(s.x) * 0.05;
    float facet = 0.46 + back * 0.8 + along * 0.42;
    vec3 mirror = mix(uMid * 0.95, uGlow * 0.66, smoothstep(0.15, 1.05, facet) * (0.35 + 0.65 * lit));
    float spark = smoothstep(0.58, 1.35, facet);
    mirror += vec3(0.74, 0.90, 0.84) * spark * spark * (0.12 + 0.62 * lit);
    c = mix(c, mirror, (0.35 + 0.65 * smoothstep(band, band * 0.55, d)) * smoothstep(band + 2.0, band - 10.0, d) * 0.92);
    c += vec3(0.55, 0.80, 0.74) * exp(-abs(d - band) * 0.45) * (0.05 + 0.11 * lit);
  }
  // Where the water climbs the glass it is bright, and dark right under that.
  c = mix(c, vec3(0.86, 0.97, 0.93), exp(-below * 0.75) * 0.85);
  c -= 0.10 * exp(-pow((d - 6.0) / 4.0, 2.0));

  // Specks, lit where the light is.
  for (int k = 0; k < 3; k++) {
    float cell = k == 0 ? 74.0 : k == 1 ? 118.0 : 190.0, n = float(k);
    vec2 g = vec2(x + t * (3.0 + 2.0 * n) + sin(t * 0.3 + n) * 8.0, d - t * (1.6 - n * 0.9)) / cell;
    float r = hash(floor(g) + n * 17.0);
    if (r > 0.55) {
      vec2 at = (vec2(hash(floor(g) + 3.1), hash(floor(g) + 8.7)) - 0.5) * 0.7;
      float size = (k == 0 ? 0.7 : k == 1 ? 1.1 : 2.1) / cell;
      float dot = smoothstep(size * 1.6, size * 0.3, length(fract(g) - 0.5 - at));
      c += vec3(0.75, 0.95, 0.88) * dot * (0.10 + 0.5 * fall * (0.35 + lit) + ray * 0.25)
        * (k == 2 ? 0.22 : 0.5) * (0.6 + 0.4 * sin(t * 0.9 + r * 40.0));
    }
  }
  float side = abs(x - middle) / middle;
  c *= 1.0 - 0.20 * side * side * smoothstep(0.0, 300.0, d);
  // Breaks up the bands that a slow change of dark colours would show.
  c += (hash(gl_FragCoord.xy + fract(t)) - 0.5) / 160.0;
  // Clouds settle from the top, in patches, until there is nothing but what lies behind the water.
  if (uClear > 0.0) {
    float thick = fbm(vec2(x * 0.0024, y * 0.0032 - t * 0.12)) * 0.62 + 0.34 * clamp(y / uSize.y, 0.0, 1.0);
    cover *= 1.0 - smoothstep(0.0, 0.42, uClear * 1.4 - thick);
  }
  colour = vec4(clamp(c, 0.0, 1.0) * cover, cover);
}`;

export interface SeaView {
  /** Depth of the top edge of the canvas under the resting surface in px. Negative above it. */
  top: number;
  windowWidth: number;
  time: number;
  evening: boolean;
  /** How far the water has cleared up to show what is behind it, 0 to 1. Only on the way into the 3D tank. */
  clear?: number;
}

export interface Sea {
  canvas: HTMLCanvasElement;
  /** Returns false when the picture is gone, so the plain colour behind it has to do. */
  draw: (view: SeaView, detail: number) => boolean;
}

let sea: Sea | null | undefined;

/** One canvas for all pages: it moves along with the reader, so no page change has to build it again. */
export function getSea(): Sea | null {
  if (sea !== undefined) return sea;
  sea = build();
  return sea;
}

function build(): Sea | null {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  let run: ((view: SeaView, width: number, height: number) => void) | null = null;

  const start = () => {
    const program = compile(gl, VERTEX, FRAGMENT);
    if (!program) return null;
    const at = uniforms(gl, program);
    const upload = waveTexture(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "corner");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(program);
    return (view: SeaView, width: number, height: number) => {
      const water = WATER[view.evening ? "evening" : "day"];
      gl.viewport(0, 0, canvas.width, canvas.height);
      upload(surfaceHeights());
      gl.uniform2f(at("uSize"), width, height);
      gl.uniform1f(at("uScale"), canvas.width / width);
      gl.uniform1f(at("uTop"), view.top);
      gl.uniform1f(at("uWindow"), view.windowWidth);
      gl.uniform1f(at("uTime"), view.time);
      gl.uniform1f(at("uClear"), view.clear ?? 0);
      gl.uniform3fv(at("uGlow"), water.glow);
      gl.uniform3fv(at("uMid"), water.mid);
      gl.uniform3fv(at("uDeep"), water.deep);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  };

  run = start();
  if (!run) return null;
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    run = null;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    run = start();
  });

  return {
    canvas,
    draw: (view, detail) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!run || width === 0 || height === 0) return run !== null;
      const w = Math.round(width * detail);
      const h = Math.round(height * detail);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      run(view, width, height);
      return true;
    },
  };
}
