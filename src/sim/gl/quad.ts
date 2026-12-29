import {
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  type RenderTargetOptions,
  type WebGLRenderer,
} from "three";
import type { Uniforms } from "./shared";

const tri = new BufferGeometry();
tri.setAttribute(
  "position",
  new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
);
tri.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
const scene = new Scene();
const mesh = new Mesh(tri);
mesh.frustumCulled = false;
scene.add(mesh);
scene.matrixWorldAutoUpdate = false;

export const FULLSCREEN_VERTEX = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

/** A shader pass that covers its target. */
export function pass(
  fragmentShader: string,
  uniforms: Uniforms,
  extra: Partial<ShaderMaterial> = {},
): ShaderMaterial {
  const m = new ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
  Object.assign(m, extra);
  return m;
}

export function drawQuad(r: WebGLRenderer, m: ShaderMaterial, target: WebGLRenderTarget | null) {
  mesh.material = m;
  r.setRenderTarget(target);
  r.render(scene, cam);
}

/** Lets the graphics driver prepare a pass that is seldom drawn, so that nothing stalls when it is first needed. */
export function warm(r: WebGLRenderer, m: ShaderMaterial) {
  mesh.material = m;
  r.compile(scene, cam);
}

export function target(w: number, h: number, o: RenderTargetOptions = {}): WebGLRenderTarget {
  return new WebGLRenderTarget(w, h, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
    ...o,
  });
}
export const nearest = { minFilter: NearestFilter, magFilter: NearestFilter } as const;

export class PingPong {
  read: WebGLRenderTarget;
  write: WebGLRenderTarget;
  constructor(w: number, h: number, o: RenderTargetOptions = {}) {
    this.read = target(w, h, o);
    this.write = target(w, h, o);
  }
  swap() {
    [this.read, this.write] = [this.write, this.read];
  }
  dispose() {
    this.read.dispose();
    this.write.dispose();
  }
}
