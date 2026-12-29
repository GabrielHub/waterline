import type { Quality } from "../api";

export interface Tier {
  id: Exclude<Quality, "auto">;
  /** Highest device pixel ratio used. */
  dpr: number;
  /** Most pixels drawn per frame, so a 4K screen does not cost four times a 1080p one. */
  pixels: number;
  /** Longest side of a model or material texture. */
  maxTexture: number;
  /** Samples per soft shadow lookup. */
  shadowTaps: number;
  samples: number;
  waves: [number, number];
  causticTile: number;
  dispersion: boolean;
  shadow: [number, number];
  volumeSteps: number;
  /** Neighbouring surfaces sampled for short-range occlusion and bounced colour. */
  contactSamples: number;
  /** Volume resolution as a fraction of the frame. */
  volumeScale: number;
  /** Which panes show the reflection of the interior on their inside. "ends" leaves out the front pane. */
  mirrors: "ends" | "front" | "all";
  surfaceMirror: number;
  jacobi: number;
  dust: number;
  grains: number;
  /** Most drops in the air and grains on the move at once. */
  drops: number;
  grit: number;
  /** Columns and rows of the layer of silt over the bed, and samples along a line of sight through it. */
  silt: [number, number];
  siltSteps: number;
  dof: boolean;
  lowModels: boolean;
}

export const TIERS: Record<Tier["id"], Tier> = {
  low: {
    id: "low",
    dpr: 1,
    pixels: 1.3e6,
    maxTexture: 512,
    shadowTaps: 4,
    samples: 2,
    waves: [64, 32],
    causticTile: 256,
    dispersion: false,
    shadow: [512, 256],
    volumeSteps: 8,
    contactSamples: 0,
    volumeScale: 0.33,
    mirrors: "ends",
    surfaceMirror: 0.33,
    jacobi: 10,
    dust: 260,
    grains: 900,
    drops: 110,
    silt: [128, 64],
    siltSteps: 9,
    grit: 100,
    dof: false,
    lowModels: true,
  },
  medium: {
    id: "medium",
    dpr: 1.25,
    pixels: 2.3e6,
    maxTexture: 1024,
    shadowTaps: 6,
    samples: 4,
    waves: [128, 64],
    causticTile: 512,
    dispersion: false,
    shadow: [1024, 512],
    volumeSteps: 14,
    contactSamples: 0,
    volumeScale: 0.5,
    mirrors: "front",
    surfaceMirror: 0.5,
    jacobi: 14,
    dust: 700,
    grains: 2500,
    drops: 140,
    silt: [192, 96],
    siltSteps: 14,
    grit: 130,
    dof: true,
    lowModels: false,
  },
  high: {
    id: "high",
    dpr: 1.5,
    pixels: 4e6,
    maxTexture: 2048,
    shadowTaps: 10,
    samples: 4,
    waves: [192, 96],
    causticTile: 768,
    dispersion: true,
    shadow: [2048, 1024],
    volumeSteps: 22,
    contactSamples: 10,
    volumeScale: 0.5,
    mirrors: "front",
    surfaceMirror: 0.5,
    jacobi: 18,
    dust: 1200,
    grains: 7000,
    drops: 240,
    silt: [256, 128],
    siltSteps: 20,
    grit: 280,
    dof: true,
    lowModels: false,
  },
  ultra: {
    id: "ultra",
    dpr: 2,
    pixels: 6e6,
    maxTexture: 4096,
    shadowTaps: 12,
    samples: 4,
    waves: [256, 128],
    causticTile: 1024,
    dispersion: true,
    shadow: [2048, 1024],
    volumeSteps: 32,
    contactSamples: 16,
    volumeScale: 0.5,
    mirrors: "all",
    surfaceMirror: 0.75,
    jacobi: 24,
    dust: 1800,
    grains: 18000,
    drops: 330,
    silt: [320, 160],
    siltSteps: 28,
    grit: 420,
    dof: true,
    lowModels: false,
  },
};
export const ORDER: Tier["id"][] = ["low", "medium", "high", "ultra"];

/** A first guess from the graphics card's name; the engine corrects it from measured frame times. */
export function guessTier(gl: WebGL2RenderingContext): Tier["id"] {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  const phone =
    matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
  if (phone) return "low";
  if (/swiftshader|llvmpipe|basic render/i.test(name)) return "low";
  if (/RTX (30[789]|40[789]|50[6789])|RX (69|79|90)|M[1-9] (Pro|Max|Ultra)/i.test(name))
    return "ultra";
  if (/RTX|RX (6|7|9)|Arc(\(TM\))? (A[357]\d0|B5\d0)|Apple M/i.test(name)) return "high";
  return "medium";
}
