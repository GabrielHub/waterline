import {
  AddEquation,
  AlwaysDepth,
  Box3,
  Color,
  CustomBlending,
  DepthStencilFormat,
  DepthTexture,
  FrontSide,
  Frustum,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  SrcColorFactor,
  UnsignedInt248Type,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  ZeroFactor,
  type Group,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from "three";
import type { AquaMesh } from "../gl/material";
import { Post } from "../gl/post";
import { target } from "../gl/quad";
import { WATER_IOR, type Shared, type Uniforms } from "../gl/shared";
import { volumeMaterial } from "../water/volume";
import type { Face, TankShell } from "../world/tank";
import type { Tier } from "./quality";

/** The parts of the scene the pipeline draws. */
export interface Stage {
  /** Everything in the air: room, stand, lamp, frame. */
  room: Scene;
  /** Everything in the water, below one root group that can be mirrored. */
  water: Scene;
  root: Group;
  shell: TankShell;
  /** Meshes that swap to a height-only material for the shadow pass. */
  casters: () => AquaMesh[];
  /** Hidden while only solid things matter. */
  soft: Object3D[];
  /** The group with parts that may rise above the waterline. */
  emergent: Object3D;
  /** Leaves only the parts that do stand out; false when there are none. */
  above: (on: boolean) => boolean;
  /** Hidden until the water is finished, then drawn over it: what flies in the air. */
  air: Object3D[];
  /** Loose grains and other tiny things left out of reflections. */
  fine: Object3D[];
  /** Switches planting and hardscape to their simple meshes. */
  far: (on: boolean) => void;
  /** True when the rear pane has no background and the room shows through. */
  seeThrough: boolean;
  /** The device cannot keep up even at the lowest quality. */
  slow: boolean;
}

const WALLS = ["right", "left", "front", "back"] as const;
type Wall = (typeof WALLS)[number];

/** Draws one frame: shadows, the mirror under the surface, room and tank with exact refraction, shafts of light, glass, lens. */
export class Pipeline {
  readonly post = new Post();
  readonly color = { value: null as Texture | null };
  readonly depth = { value: null as Texture | null };
  readonly mirror = { value: null as Texture | null };
  readonly res = { value: new Vector2(1, 1) };
  readonly dye = { value: null as Texture | null };
  dyeOn = false;
  /** Colour of what clouds the water. */
  readonly haze = { value: new Color(1, 1, 1) };
  /** Something has been stirred up from the bed. */
  siltOn = false;
  /** False while the lamp is off, when there are no shafts to draw. */
  lit = true;
  shafts = 1;
  private main: WebGLRenderTarget;
  private under: WebGLRenderTarget;
  private volume: WebGLRenderTarget;
  private shadow: WebGLRenderTarget;
  private mark: ShaderMaterial;
  private wipe: ShaderMaterial;
  private march: ShaderMaterial;
  private blend: ShaderMaterial;
  private veil: [ShaderMaterial, ShaderMaterial];
  private quads = new Scene();
  private screen = new PlaneGeometry(2, 2);
  private quad = new Mesh(this.screen);
  private flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private m = new Matrix4();
  private m2 = new Matrix4();
  private size = new Vector2(1, 1);
  private fill = new Color();

  private r: WebGLRenderer;
  private shared: Shared;
  private tier: Tier;

  constructor(r: WebGLRenderer, shared: Shared, tier: Tier, silt: Uniforms) {
    this.r = r;
    this.shared = shared;
    this.tier = tier;
    const depth = new DepthTexture(2, 2, UnsignedInt248Type);
    depth.format = DepthStencilFormat;
    depth.minFilter = depth.magFilter = NearestFilter;
    this.main = new WebGLRenderTarget(2, 2, {
      type: HalfFloatType,
      samples: tier.samples,
      stencilBuffer: true,
      depthTexture: depth,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
    });
    this.under = new WebGLRenderTarget(2, 2, {
      type: HalfFloatType,
      stencilBuffer: true,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
    });
    this.volume = target(2, 2);
    this.shadow = target(tier.shadow[0], tier.shadow[1], {
      format: RedFormat,
      depthBuffer: true,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
    });
    this.color.value = this.main.texture;
    this.depth.value = depth;
    this.mirror.value = this.under.texture;
    shared.uShadowMap.value = this.shadow.texture;
    shared.uShadowTexel.value.set(1 / tier.shadow[0], 1 / tier.shadow[1]);

    const place =
      "uniform float uFull; void main(){ gl_Position = uFull > .5 ? vec4(position.xy, 0., 1.) : projectionMatrix * modelViewMatrix * vec4(position, 1.); }";
    const uFull = { value: 0 };
    this.mark = new ShaderMaterial({
      uniforms: { uFull },
      vertexShader: place,
      fragmentShader: "void main(){ gl_FragColor = vec4(0.); }",
      colorWrite: false,
      depthWrite: false,
      side: FrontSide,
    });
    this.wipe = new ShaderMaterial({
      uniforms: { uFull, uFill: { value: this.fill } },
      vertexShader: place,
      fragmentShader:
        "uniform vec3 uFill; void main(){ gl_FragColor = vec4(uFill, 1.); gl_FragDepth = 1.; }",
      depthFunc: AlwaysDepth,
      side: FrontSide,
    });
    // Water between a pane and the open room behind the tank: first what it absorbs, then what it scatters.
    const veil = (result: string, multiply: boolean) =>
      new ShaderMaterial({
        uniforms: { ...shared },
        vertexShader:
          "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: /* glsl */ `
          uniform vec4 uTank; uniform vec3 uPlaneN; uniform vec3 uAbsorb; uniform vec3 uScatter; uniform float uScatterDensity; varying vec3 vW;
          void main(){
            vec3 d = refract(normalize(vW - cameraPosition), uPlaneN, ${(1 / WATER_IOR).toFixed(5)}) + vec3(1e-6);
            vec3 lo = vec3(-uTank.x, 0., -uTank.z), hi = uTank.xyz;
            vec3 t = max((lo - vW) / d, (hi - vW) / d);
            float len = max(min(min(t.x, t.y), t.z), 0.);
            gl_FragColor = vec4(${result}, 1.);
          }`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: multiply ? ZeroFactor : OneFactor,
        blendDst: multiply ? SrcColorFactor : OneFactor,
        side: FrontSide,
      });
    this.veil = [
      veil("exp(-(uAbsorb + uScatterDensity * .35) * len)", true),
      veil("uScatter * (1. - exp(-uScatterDensity * len))", false),
    ];
    this.march = volumeMaterial(
      shared,
      this.dye,
      this.haze,
      silt,
      tier.volumeSteps,
      tier.siltSteps,
      tier.contactSamples,
    );
    this.blend = new ShaderMaterial({
      uniforms: {
        uFull,
        tV: { value: this.volume.texture },
        tD: { value: depth },
        uRes: this.res,
        uLow: { value: new Vector2() },
        uNF: { value: new Vector2() },
        uK: { value: 1 },
      },
      vertexShader: place,
      fragmentShader: /* glsl */ `
        uniform sampler2D tV; uniform sampler2D tD; uniform vec2 uRes; uniform vec2 uLow; uniform vec2 uNF; uniform float uK;
        float lin(float z){ return uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); }
        void main(){
          vec2 uv = gl_FragCoord.xy / uRes; float d = lin(texture2D(tD, uv).r);
          vec2 g = uv * uLow - .5, b = floor(g), f = g - b; vec4 s = vec4(0.); float w = 0.;
          for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++) {
            vec2 o = vec2(float(i), float(j)), c = (b + o + .5) / uLow; vec2 q = (o - f) / 1.5;
            float k = exp(-dot(q, q)) * (1. / (1. + 40. * abs(lin(texture2D(tD, c).r) - d) / d)) + 1e-5;
            s += texture2D(tV, c) * k; w += k;
          }
          s /= w; gl_FragColor = vec4(s.rgb * uK, s.a * uK);
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      side: FrontSide,
    });
    this.quad.frustumCulled = false;
    this.quads.add(this.quad);
    this.quads.matrixWorldAutoUpdate = false;
  }

  resize(w: number, h: number) {
    this.size.set(w, h);
    this.main.setSize(w, h);
    this.under.setSize(
      Math.max(2, Math.round(w * this.tier.surfaceMirror)),
      Math.max(2, Math.round(h * this.tier.surfaceMirror)),
    );
    this.volume.setSize(
      Math.max(2, Math.round(w * this.tier.volumeScale)),
      Math.max(2, Math.round(h * this.tier.volumeScale)),
    );
    this.post.resize(w, h);
  }

  /** Renders into a multisampled target without paying for a resolve after every call. */
  private draw(
    scene: Scene,
    cam: PerspectiveCamera | OrthographicCamera,
    t: WebGLRenderTarget,
    resolve = false,
  ) {
    const n = t.samples;
    this.r.setRenderTarget(t);
    if (!resolve) t.samples = 0;
    this.r.render(scene, cam);
    t.samples = n;
  }

  private face(
    mat: ShaderMaterial,
    f: Face | null,
    cam: PerspectiveCamera,
    t: WebGLRenderTarget,
    resolve = false,
  ) {
    const q = this.quad;
    q.material = mat;
    q.geometry = f ? (f.quad.geometry as PlaneGeometry) : this.screen;
    if (f) q.matrixWorld.copy(f.quad.matrixWorld);
    this.mark.uniforms.uFull.value = f ? 0 : 1;
    this.draw(this.quads, cam, t, resolve);
  }

  private stencil(on: boolean, write: boolean, ref: number) {
    const gl = this.r.getContext(),
      s = this.r.state.buffers.stencil;
    s.setLocked(false);
    s.setTest(on);
    if (on) {
      s.setMask(write ? 0xff : 0);
      s.setFunc(write ? gl.ALWAYS : gl.EQUAL, ref, 0xff);
      s.setOp(gl.KEEP, gl.KEEP, write ? gl.REPLACE : gl.KEEP);
    }
    s.setLocked(on);
  }

  private root(stage: Stage, m: Matrix4 | null) {
    const g = stage.root;
    if (m) {
      g.matrix.copy(m);
      this.shared.uW2T.value.copy(m).invert();
    } else {
      g.matrix.identity();
      this.shared.uW2T.value.identity();
    }
    g.updateMatrixWorld(true);
  }

  /** Reflection across one wall, or across the waterline. */
  private reflect(wall: Wall | "surface", shell: TankShell): Matrix4 {
    const { L, W, water } = shell.dims,
      m = this.m;
    switch (wall) {
      case "right":
        return m.set(-1, 0, 0, L, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      case "left":
        return m.set(-1, 0, 0, -L, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      case "front":
        return m.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, W, 0, 0, 0, 1);
      case "back":
        return m.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -W, 0, 0, 0, 1);
      case "surface":
        return m.set(1, 0, 0, 0, 0, -1, 0, 2 * water, 0, 0, 1, 0, 0, 0, 0, 1);
    }
  }

  private walls(face: Face["name"] | null, stage: Stage, mirrored: boolean, eye: Vector3): Wall[] {
    if (mirrored && this.tier.id === "medium") return [];
    if (this.tier.mirrors === "ends") {
      if (face !== "front" || mirrored) return [];
      // The end the eye sees more of matters most.
      return stage.slow ? [eye.x > 0 ? "left" : "right"] : ["left", "right"];
    }
    // A pane the eye can look through from outside never shows its own reflection to it.
    return this.reflecting(face, stage).filter((w) => !this.open.includes(w));
  }
  private open: string[] = [];

  private reflecting(face: Face["name"] | null, stage: Stage): Wall[] {
    if (face === "front") return ["left", "right"];
    if (face === null) return stage.seeThrough ? [...WALLS] : ["left", "right", "front"];
    if (face === "top") return this.tier.id === "medium" ? [] : ["left", "right", "front"];
    if (this.tier.mirrors !== "all") return ["front"];
    return WALLS.filter((w) => w !== face && (w !== "back" || stage.seeThrough));
  }

  private interior(
    stage: Stage,
    face: Face | null,
    cam: PerspectiveCamera,
    t: WebGLRenderTarget,
    mirrored: boolean,
  ) {
    const s = this.shared;
    s.uClip.value = 1;
    s.uRefract.value = face ? 1 : 0;
    if (face) {
      s.uPlaneP.value.copy(face.point);
      s.uPlaneN.value.copy(face.normal);
    }
    const under = stage.shell.surfaceUnder;
    // Seen from outside, the underside of the surface only shows to an eye below the waterline.
    under.visible = !mirrored && face?.name !== "top" && cam.position.y < stage.shell.dims.water;
    // Reflections come first: they lie behind the glass, and fins, bubbles and windows must blend over them.
    this.simple(stage, true);
    for (const w of this.walls(face?.name ?? null, stage, mirrored, cam.position)) {
      const m = this.reflect(w, stage.shell);
      if (mirrored)
        m.multiply(
          this.m2.set(1, 0, 0, 0, 0, -1, 0, 2 * stage.shell.dims.water, 0, 0, 1, 0, 0, 0, 0, 1),
        );
      this.root(stage, m);
      this.draw(stage.water, cam, t);
    }
    this.simple(stage, mirrored);
    this.root(stage, mirrored ? this.reflect("surface", stage.shell) : null);
    this.draw(stage.water, cam, t);
    this.simple(stage, false);
    under.visible = true;
    this.root(stage, null);
  }

  private simple(stage: Stage, on: boolean) {
    stage.far(on);
    for (const o of stage.fine) o.visible = !on;
  }

  /** Heights seen from the lamp, for soft shadows and shafts. */
  private shadows(stage: Stage) {
    const list = stage.casters(),
      hidden: Object3D[] = [];
    this.root(stage, null);
    if (this.tier.id === "medium") stage.far(true);
    for (const o of [...stage.soft, stage.shell.surfaceUnder])
      if (o.visible) {
        o.visible = false;
        hidden.push(o);
      }
    for (const c of list) {
      if (c.shadow) c.mesh.material = c.shadow;
      else if (c.mesh.visible) {
        c.mesh.visible = false;
        hidden.push(c.mesh);
      }
    }
    this.r.setClearColor(0x000000, 0);
    this.r.setRenderTarget(this.shadow);
    this.r.clear();
    this.r.render(stage.water, this.flat);
    for (const c of list) c.mesh.material = c.main;
    for (const o of hidden) o.visible = true;
    if (this.tier.id === "medium") stage.far(false);
    this.shared.uShadowOn.value = 1;
  }

  private frustum = new Frustum();
  private box = new Box3();
  private onScreen(f: Face): boolean {
    const g = f.quad.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    return this.frustum.intersectsBox(
      this.box.copy(g.boundingBox!).applyMatrix4(f.quad.matrixWorld),
    );
  }

  /** Panes the eye can see into from outside. */
  visible(shell: TankShell, eye: Vector3): Face[] {
    return shell.faces.filter((f) => this.v.copy(eye).sub(f.point).dot(f.normal) > 0.0005);
  }
  private v = new Vector3();

  render(stage: Stage, cam: PerspectiveCamera, time: number, out: WebGLRenderTarget | null) {
    const { r, shared: s, main, under } = this,
      { shell } = stage;
    r.autoClear = false;
    r.info.reset();
    this.shadows(stage);

    const eye = cam.position,
      inside =
        Math.abs(eye.x) < shell.dims.L / 2 &&
        Math.abs(eye.z) < shell.dims.W / 2 &&
        eye.y < shell.dims.water &&
        eye.y > 0;
    const open = inside ? [] : this.visible(shell, eye);
    this.open = open.map((f) => f.name);
    this.frustum.setFromProjectionMatrix(
      this.m2.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    );
    const faces: (Face | null)[] = inside ? [null] : open.filter((f) => this.onScreen(f));
    this.fill
      .copy(s.uAmbTop.value)
      .multiplyScalar(0.02)
      .add(
        this.v2
          .setRGB(s.uScatter.value.x, s.uScatter.value.y, s.uScatter.value.z)
          .multiplyScalar(0.06),
      );
    const blend = this.blend.uniforms,
      march = this.march.uniforms;
    (blend.uNF.value as Vector2).set(cam.near, cam.far);
    (march.uInvVP.value as Matrix4).multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
    shell.inside.visible = inside;

    // What the underside of the surface reflects.
    const mirrorSurface = eye.y < shell.dims.water;
    if (mirrorSurface) {
      this.res.value.set(under.width, under.height);
      r.setClearColor(this.fill, 1);
      r.setRenderTarget(under);
      r.clear();
      faces.forEach((f, i) => {
        if (f) {
          this.stencil(true, true, i + 1);
          this.face(this.mark, f, cam, under);
          this.stencil(true, false, i + 1);
        }
        const inner = shell.inside.visible;
        shell.inside.visible = false;
        this.interior(stage, f, cam, under, true);
        shell.inside.visible = inner;
        this.stencil(false, false, 0);
      });
      this.root(stage, null);
    }
    this.res.value.copy(this.size);

    r.setClearColor(inside ? this.fill : 0x000000, 1);
    r.setRenderTarget(main);
    r.clear();
    if (!inside) {
      this.draw(stage.room, cam, main);
      s.uClip.value = -1;
      s.uRefract.value = 0;
      if (stage.above(true)) {
        const off = stage.root.children.filter((c) => c.visible && c !== stage.emergent);
        for (const c of off) c.visible = false;
        this.root(stage, null);
        this.draw(stage.water, cam, main);
        for (const c of off) c.visible = true;
      }
      stage.above(false);
    }
    faces.forEach((f, i) => {
      if (f) {
        this.stencil(true, true, i + 1);
        this.face(this.mark, f, cam, main);
        this.stencil(true, false, i + 1);
        this.wipe.colorWrite = !stage.seeThrough;
        this.face(this.wipe, f, cam, main);
        if (stage.seeThrough) {
          s.uPlaneN.value.copy(f.normal);
          for (const v of this.veil) this.face(v, f, cam, main);
        }
      }
      this.interior(stage, f, cam, main, false);
      this.stencil(false, false, 0);
    });
    // Resolve colour and depth once; the next passes read them while drawing on into the multisampled buffer.
    this.draw(this.empty, cam, main, true);

    const shafts = this.lit || this.dyeOn || this.siltOn;
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.volume);
    r.clear();
    (march.uRes.value as Vector2).set(this.volume.width, this.volume.height);
    march.tDepth.value = main.depthTexture;
    march.tScene.value = main.texture;
    march.uFocal.value = cam.projectionMatrix.elements[5] * 0.5;
    march.uDyeOn.value = this.dyeOn ? 1 : 0;
    march.uShaft.value = this.shafts;
    s.uClip.value = 1;
    for (const f of shafts ? faces : []) {
      s.uRefract.value = f ? 1 : 0;
      if (f) s.uPlaneN.value.copy(f.normal);
      this.face(this.march, f, cam, this.volume);
    }
    const top = faces.findIndex((f) => f?.name === "top");
    shell.surfaceTop.visible = top >= 0;
    s.uRefract.value = 0;
    if (top >= 0) {
      this.stencil(true, false, top + 1);
      shell.glassLayer.visible = false;
      this.draw(this.glass(shell), cam, main);
      shell.glassLayer.visible = true;
      this.stencil(false, false, 0);
    }
    (blend.uLow.value as Vector2).set(this.volume.width, this.volume.height);
    (shafts ? faces : []).forEach((f, i) => {
      if (f) this.stencil(true, false, i + 1);
      this.blend.uniforms.uK.value = f?.name === "top" ? 0.9 : 1;
      this.face(this.blend, f, cam, main);
      this.stencil(false, false, 0);
    });
    shell.surfaceTop.visible = false;
    shell.glassLayer.visible = !inside;
    const air = inside ? [] : stage.air;
    this.draw(this.glass(shell), cam, main, !air.length);
    if (air.length) {
      const off = stage.root.children.filter((c) => c.visible);
      for (const c of off) c.visible = false;
      for (const a of air) a.visible = true;
      this.root(stage, null);
      this.draw(stage.water, cam, main, true);
      for (const a of air) a.visible = false;
      for (const c of off) c.visible = true;
    }

    this.post.underwater = inside ? 1 : 0;
    this.post.render(r, main, cam, out, time);
  }
  private v2 = new Color();
  private empty = new Scene();
  private glassScene = new Scene();
  private held: TankShell | null = null;

  private glass(shell: TankShell): Scene {
    if (this.held !== shell) {
      this.glassScene.clear();
      this.glassScene.add(shell.glassLayer, shell.surfaceTop);
      this.held = shell;
    }
    return this.glassScene;
  }

  dispose() {
    this.main.depthTexture?.dispose();
    for (const t of [this.main, this.under, this.volume, this.shadow]) t.dispose();
    for (const m of [this.mark, this.wipe, this.march, this.blend, ...this.veil]) m.dispose();
    this.post.dispose();
  }
}
