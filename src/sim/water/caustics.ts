import {
  AdditiveBlending,
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector4,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { target } from "../gl/quad";
import type { Shared } from "../gl/shared";

/** One vertex on every texel centre of the wave field, plus a rim, so no slope is read twice or skipped. */
function sheet(nx: number, nz: number): PlaneGeometry {
  const g = new PlaneGeometry(2, 2, nx + 1, nz + 1),
    p = g.getAttribute("position"),
    uv = g.getAttribute("uv");
  const at = (i: number, n: number) => (i === 0 ? 0 : i === n ? 1 : (i - 0.5) / (n - 1));
  for (let j = 0, o = 0; j <= nz + 1; j++)
    for (let i = 0; i <= nx + 1; i++, o++) {
      const u = at(i, nx + 1),
        v = 1 - at(j, nz + 1);
      uv.setXY(o, u, v);
      p.setXYZ(o, 2 * u - 1, 2 * v - 1, 0);
    }
  return g;
}

/**
 * Focused light under the moving surface. A fine sheet of lamp light is bent by the real wave slopes and landed on
 * four depth planes; brightness is the ratio of sheet area before and after, so folds pile up into bright lines.
 * Red, green and blue bend by slightly different amounts, which gives the thin coloured fringes of real caustics.
 */
export class Caustics {
  readonly map: WebGLRenderTarget;
  readonly depths = new Vector4();
  private scene = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: ShaderMaterial;
  private geo: PlaneGeometry;
  private tile: number;
  private dispersion: boolean;

  constructor(shared: Shared, waves: [number, number], tile: number, dispersion: boolean) {
    this.tile = tile;
    this.dispersion = dispersion;
    this.map = target(tile * 2, tile * 2, { type: HalfFloatType });
    this.geo = sheet(waves[0], waves[1]);
    this.mat = new ShaderMaterial({
      uniforms: {
        ...shared,
        uDepth: { value: 0.1 },
        uBend: { value: 0.25 },
        uMask: { value: [1, 1, 1] },
      },
      vertexShader: /* glsl */ `
        uniform sampler2D uWaves; uniform vec4 uTank; uniform float uDepth; uniform float uBend;
        varying vec2 vOld; varying vec2 vNew;
        void main(){
          vec2 e = position.xy * uTank.xz;
          // A broad lamp averages over more of the surface with depth. Filter slopes
          // before focusing, so tiny capillary waves cannot fold the sheet into hot pixels.
          vec2 texels = vec2(textureSize(uWaves, 0)) / (2. * uTank.xz);
          float footprint = (.004 + .032 * uDepth) * min(texels.x, texels.y);
          vec4 w = textureLod(uWaves, uv, max(0., log2(footprint)));
          // Vertical light refracted by a sloped surface leans towards the crest by slope * (1 - 1/n) per metre of depth.
          vec2 s = w.yz / (1. + .5 * dot(w.yz, w.yz));
          vec2 p = e + s * uBend * uDepth;
          vOld = e; vNew = p;
          gl_Position = vec4(p / uTank.xz, 0., 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uMask; varying vec2 vOld; varying vec2 vNew;
        void main(){
          vec2 ox = dFdx(vOld), oy = dFdy(vOld), nx = dFdx(vNew), ny = dFdy(vNew);
          float a = abs(ox.x * oy.y - ox.y * oy.x), b = abs(nx.x * ny.y - nx.y * ny.x);
          float i = min(a / max(b, 1e-12), 9.);
          gl_FragColor = vec4(uMask * i, 1.);
        }`,
      blending: AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      side: 2,
    });
    const m = new Mesh(this.geo, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
  }

  setDepth(h: number) {
    this.depths.set(h * 0.18, h * 0.42, h * 0.7, h);
  }

  render(r: WebGLRenderer) {
    const t = this.tile,
      clear = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.map);
    r.clear();
    for (let i = 0; i < 4; i++) {
      this.map.viewport.set((i & 1) * t, (i >> 1) * t, t, t);
      this.map.scissor.set((i & 1) * t, (i >> 1) * t, t, t);
      this.map.scissorTest = true;
      r.setRenderTarget(this.map);
      this.mat.uniforms.uDepth.value = this.depths.getComponent(i);
      const channels: [number, [number, number, number]][] = this.dispersion
        ? [
            [0.2465, [1, 0, 0]],
            [0.25, [0, 1, 0]],
            [0.2545, [0, 0, 1]],
          ]
        : [[0.25, [1, 1, 1]]];
      for (const [bend, mask] of channels) {
        this.mat.uniforms.uBend.value = bend;
        this.mat.uniforms.uMask.value = mask;
        r.render(this.scene, this.cam);
      }
    }
    this.map.scissorTest = false;
    this.map.viewport.set(0, 0, t * 2, t * 2);
    r.autoClear = clear;
  }

  dispose() {
    this.map.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
