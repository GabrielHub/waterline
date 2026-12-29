/** Light under water, as GLSL. The background and the animals use the same functions, so a wave darkens both. */
export const LIGHT = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return s;
}
// Height of the surface over x, both in CSS px of the window.
float wave(float x) { return texture(uWave, vec2(clamp(x / uWindow, 0.0, 1.0), 0.5)).r; }

// The folded web that rippled water throws on a wall (after D. Hoskins).
float web(vec2 p, float t) {
  p = mod(p, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float s = t * (1.0 - 3.2 / float(n + 1));
    i = p + vec2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + s) / 0.005), p.y / (cos(i.y + s) / 0.005)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return pow(abs(c), 8.0);
}
float dapple(vec2 p, float t) {
  return web(p * 0.0105 + vec2(2, 3), t * 0.42) * 0.7 + web(p * 0.017 + vec2(9, 1), t * 0.36 + 3.0) * 0.45;
}

// Two lamps hang over the tank. x of each, and how much of their light reaches a point near the surface.
vec2 lamps() { return uWindow * vec2(0.30, 0.74); }
float pool(float x) {
  float wide = max(uWindow, 900.0);
  vec2 l = lamps();
  return exp(-pow((x - l.x) / (wide * 0.26), 2.0)) + 0.8 * exp(-pow((x - l.y) / (wide * 0.22), 2.0));
}

// Shafts fan out from the lamps. A wave above gathers or scatters the light that came through it.
float shafts(float x, float d, float t) {
  float sum = 0.0;
  for (int k = 0; k < 2; k++) {
    float lx = k == 0 ? lamps().x : lamps().y, high = 520.0, a = (x - lx) / (d + high), xs = lx + a * high;
    float gather = wave(xs + 14.0) + wave(xs - 14.0) - 2.0 * wave(xs);
    float r = fbm(vec2(a * 9.0 + float(k) * 7.0 + t * 0.035, t * 0.05)) * fbm(vec2(a * 23.0 - t * 0.05, t * 0.07 + 4.0));
    sum += (smoothstep(0.16, 0.52, r) * 0.62 + clamp(gather * 0.34, -0.5, 1.3)) * exp(-a * a * 2.6) * (k == 0 ? 1.0 : 0.85);
  }
  return sum;
}
`;

export interface WaterColours {
  /** Lit water, the water itself and the dark at the bottom. Linear mixes in sRGB, 0 to 1. */
  glow: readonly [number, number, number];
  mid: readonly [number, number, number];
  deep: readonly [number, number, number];
}

/** By day the room outshines the lamp a little. In the evening the tank is the lamp. */
export const WATER: Record<"day" | "evening", WaterColours> = {
  day: { glow: [0.27, 0.72, 0.66], mid: [0.04, 0.29, 0.305], deep: [0.02, 0.15, 0.18] },
  evening: { glow: [0.3, 0.78, 0.7], mid: [0.045, 0.3, 0.32], deep: [0.016, 0.125, 0.155] },
};

/** Colour of the water at a depth in px, without the light that moves in it. For what has to blend into it. */
export function waterAt(depth: number, evening: boolean): string {
  const { glow, mid, deep } = WATER[evening ? "evening" : "day"];
  const down = Math.max(0, depth);
  const clear = Math.exp(-Math.max(0, down - 60) / 520);
  const lit = Math.exp(-down / 430) * 0.19;
  const mixed = [0, 1, 2].map((i) => {
    const water = deep[i] + (mid[i] - deep[i]) * clear;
    return Math.round((water + (glow[i] - water) * lit) * 255);
  });
  return `rgb(${mixed.join(" ")})`;
}
