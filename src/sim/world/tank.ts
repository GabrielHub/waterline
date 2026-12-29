import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  SrcAlphaFactor,
  Vector2,
  Vector3,
  type Material,
  type Matrix4,
  type Texture,
} from "three";
import type { TankSpec } from "../../domain/types";
import { AQ_ENV } from "../gl/env";
import { AQ_COMMON, AQ_REFRACT_VERTEX, type Shared, type Uniforms } from "../gl/shared";

export type FaceName = "front" | "back" | "left" | "right" | "top";
export interface Face {
  name: FaceName;
  quad: Mesh;
  point: Vector3;
  normal: Vector3;
}

export interface Dims {
  L: number;
  W: number;
  H: number;
  water: number;
  glass: number;
}
export function dimsOf(t: TankSpec): Dims {
  const L = t.lengthCm / 100,
    W = t.widthCm / 100,
    H = t.heightCm / 100;
  const glass = H > 0.55 ? 0.012 : H > 0.4 ? 0.01 : H > 0.32 ? 0.008 : 0.006;
  return { L, W, H, water: Math.max(0.05, H - t.waterGapCm / 100), glass };
}

const rect = (w: number, h: number) => new PlaneGeometry(w, h);

/** Panes, polished edges, seams, frame and the water surface of one aquarium. */
export class TankShell {
  readonly faces: Face[] = [];
  /** Opaque parts drawn with the room. */
  readonly solid = new Group();
  /** Reflections and other see-through layers drawn last. */
  readonly glassLayer = new Group();
  /** The surface seen from the air. */
  readonly surfaceTop: Mesh;
  /** The surface seen from below, drawn with the interior. */
  readonly surfaceUnder: Mesh;
  /** The inside of the panes, for the diver's view. */
  readonly inside = new Group();
  readonly dims: Dims;
  /** How much of the upper edges can be seen, 0 to 1. Words that float in the water stand clear of them. */
  readonly rim = { value: 1 };
  private owned: (Material | BufferGeometry)[] = [];

  constructor(
    spec: TankSpec,
    shared: Shared,
    env: Uniforms,
    scene: {
      tColor: { value: Texture | null };
      tDepth: { value: Texture | null };
      tMirror: { value: Texture | null };
      uRes: { value: Vector2 };
    },
    frameMaterial: Material | null,
    grid: [number, number],
  ) {
    const d = (this.dims = dimsOf(spec));
    const { L, W, H, water, glass: g } = d;
    const mask = this.own(
      new ShaderMaterial({
        vertexShader:
          "void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
        fragmentShader: "void main(){ gl_FragColor = vec4(0.); }",
        side: FrontSide,
      }),
    );
    const face = (
      name: FaceName,
      w: number,
      h: number,
      p: [number, number, number],
      n: [number, number, number],
      rx: number,
      ry: number,
    ) => {
      const quad = new Mesh(this.own(rect(w, h)), mask);
      quad.position.set(...p);
      quad.rotation.set(rx, ry, 0);
      quad.frustumCulled = false;
      quad.updateMatrixWorld(true);
      this.faces.push({ name, quad, point: new Vector3(...p), normal: new Vector3(...n) });
    };
    face("front", L, water, [0, water / 2, W / 2], [0, 0, 1], 0, 0);
    face("back", L, water, [0, water / 2, -W / 2], [0, 0, -1], 0, Math.PI);
    face("left", W, water, [-L / 2, water / 2, 0], [-1, 0, 0], 0, -Math.PI / 2);
    face("right", W, water, [L / 2, water / 2, 0], [1, 0, 0], 0, Math.PI / 2);
    face("top", L, W, [0, water, 0], [0, 1, 0], -Math.PI / 2, 0);

    // The inner face has a much weaker reflection where water meets glass.
    const reflect = this.own(
      new ShaderMaterial({
        uniforms: { ...shared, ...env, uTint: { value: spec.glass === "standard" ? 1.1 : 0.9 } },
        vertexShader: `varying vec3 vP; varying vec3 vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `${AQ_ENV} uniform float uTint; uniform vec4 uTank; varying vec3 vP; varying vec3 vN;
        void main(){ vec3 v = normalize(vP - cameraPosition); vec3 n = normalize(vN); float c = clamp(-dot(v, n), 0., 1.);
          float f = .04 * uTint + (1. - .04 * uTint) * pow(1. - c, 5.);
          float inner = mix(.004, f, smoothstep(uTank.y - .001, uTank.y + .001, vP.y));
          float total = f + (1. - f) * (1. - f) * inner / max(1. - f * inner, .0001);
          vec3 r = aqEnv(reflect(v, n), .55);
          gl_FragColor = vec4(min(r, vec3(6.)), total); }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    const pane = (w: number, h: number, p: [number, number, number], ry: number) => {
      const m = new Mesh(this.own(rect(w, h)), reflect);
      m.position.set(...p);
      m.rotation.y = ry;
      m.renderOrder = 20;
      this.glassLayer.add(m);
    };
    pane(L + 2 * g, H, [0, H / 2, W / 2 + g], 0);
    pane(L + 2 * g, H, [0, H / 2, -W / 2 - g], Math.PI);
    pane(W + 2 * g, H, [-L / 2 - g, H / 2, 0], -Math.PI / 2);
    pane(W + 2 * g, H, [L / 2 + g, H / 2, 0], Math.PI / 2);

    // Polished edges carry lamp light along the pane and glow with the colour of the glass.
    const tint =
      spec.glass === "standard"
        ? new Color(0.28, 0.62, 0.5)
        : spec.glass === "low-iron"
          ? new Color(0.62, 0.8, 0.82)
          : new Color(0.82, 0.88, 0.9);
    const edge = this.own(
      new ShaderMaterial({
        uniforms: { ...shared, ...env, uTintC: { value: tint }, uRim: this.rim },
        vertexShader: `varying vec3 vP; varying vec3 vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `${AQ_COMMON} ${AQ_ENV} uniform vec3 uTintC; uniform vec3 uLamp; uniform float uRim; varying vec3 vP; varying vec3 vN;
        void main(){ vec3 v = normalize(vP - cameraPosition), n = normalize(vN); float c = clamp(-dot(v, n), 0., 1.); float f = .04 + .96 * pow(1. - c, 5.);
          float streak = aqNoise(vP * vec3(60., 9., 60.)) * .5 + .5; vec3 thru = aqEnv(refract(v, n, 1. / 1.52), 3.) * uTintC * (.35 + .4 * streak);
          vec3 glow = uLamp * uTintC * uTintC * .05 * streak; gl_FragColor = vec4(mix(thru + glow, aqEnv(reflect(v, n), 1.), f), .92 * (vP.y > uTank.y ? uRim : 1.)); }`,
        transparent: true,
        blending: CustomBlending,
        blendSrc: SrcAlphaFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    const strip = (
      sx: number,
      sy: number,
      sz: number,
      x: number,
      y: number,
      z: number,
      m: Material = edge,
      to: Group = this.glassLayer,
    ) => {
      const b = new Mesh(this.own(new BoxGeometry(sx, sy, sz)), m);
      b.position.set(x, y, z);
      b.renderOrder = 15;
      to.add(b);
      return b;
    };
    const e = 0.0012;
    if (spec.frame === "rimless") {
      for (const s of [-1, 1]) {
        strip(L + 2 * g, e, g, 0, H - e / 2, s * (W / 2 + g / 2));
        strip(g, e, W, s * (L / 2 + g / 2), H - e / 2, 0);
      }
    }
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        strip(e, H, g, sx * (L / 2 + g - e / 2), H / 2, sz * (W / 2 + g / 2));

    // Silicone in the corners and along the floor.
    const silicone = this.own(new MeshStandardMaterial({ color: 0x0b0e0e, roughness: 0.35 }));
    const mat = this.own(new MeshStandardMaterial({ color: 0x0a0b0b, roughness: 0.95 }));
    strip(L + 2 * g + 0.004, 0.005, W + 2 * g + 0.004, 0, -g - 0.0025, 0, mat, this.solid);
    strip(L + 2 * g, g, W + 2 * g, 0, -g / 2, 0, silicone, this.solid);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        strip(
          0.0022,
          H - 0.002,
          0.0022,
          sx * (L / 2 - 0.0008),
          H / 2,
          sz * (W / 2 - 0.0008),
          silicone,
          this.solid,
        );

    if (spec.frame !== "rimless" && frameMaterial) {
      const h = 0.022,
        t = 0.006,
        o = g + t;
      for (const y of [H - h / 2 + 0.004, -g + h / 2 - 0.006]) {
        for (const s of [-1, 1]) {
          strip(
            L + 2 * o,
            h,
            t + g * 0.6,
            0,
            y,
            s * (W / 2 + o - (t + g * 0.6) / 2),
            frameMaterial,
            this.solid,
          );
          strip(
            t + g * 0.6,
            h,
            W + 2 * o,
            s * (L / 2 + o - (t + g * 0.6) / 2),
            y,
            0,
            frameMaterial,
            this.solid,
          );
        }
      }
      if (spec.frame === "brass")
        for (const sx of [-1, 1])
          for (const sz of [-1, 1])
            strip(
              0.012,
              H,
              0.012,
              sx * (L / 2 + g + 0.001),
              H / 2,
              sz * (W / 2 + g + 0.001),
              frameMaterial,
              this.solid,
            );
    }

    const plane = this.own(new PlaneGeometry(L, W, grid[0], grid[1]));
    plane.rotateX(-Math.PI / 2);
    const waveVertex = /* glsl */ `
      ${AQ_COMMON} ${AQ_REFRACT_VERTEX}
      uniform sampler2D uWaves; varying vec3 vP; varying vec2 vS; varying vec3 vC; varying float vPath; varying vec4 vClip;
      void main(){ vec2 q = vec2(uv.x, 1. - uv.y); vec4 w = texture2D(uWaves, q); vS = q;
        // The film climbs the glass by about two millimetres.
        vec2 m = (.5 - abs(q - .5)) * 2. * uTank.xz; float climb = .0022 * (exp(-m.x / .0022) + exp(-m.y / .0022));
        vec4 p = modelMatrix * vec4(position + vec3(0., w.x + climb, 0.), 1.); vP = p.xyz;
        vec3 a = aqApparent(p.xyz, cameraPosition, vC, vPath); gl_Position = projectionMatrix * viewMatrix * vec4(a, 1.); vClip = gl_Position; }`;
    const projection = { value: null as Matrix4 | null };
    this.surfaceTop = new Mesh(
      plane,
      this.own(
        new ShaderMaterial({
          uniforms: {
            ...shared,
            ...env,
            tColor: scene.tColor,
            tDepth: scene.tDepth,
            uRes: scene.uRes,
            uProj: projection,
          },
          vertexShader: waveVertex,
          fragmentShader: /* glsl */ `
        ${AQ_COMMON} ${AQ_ENV} uniform sampler2D uWaves; uniform sampler2D tColor; uniform sampler2D tDepth; uniform mat4 uProj; uniform vec2 uRes; varying vec3 vP; varying vec2 vS;
        vec2 proj(vec3 p){ vec4 c = uProj * viewMatrix * vec4(p, 1.); return c.xy / c.w * .5 + .5; }
        float eyeZ(vec2 uv){ return uProj[3][2] / (texture2D(tDepth, uv).r * 2. - 1. + uProj[2][2]); }
        void main(){ vec2 s = texture2D(uWaves, vS).yz; vec3 n = normalize(vec3(-s.x, 1., -s.y)); vec3 v = normalize(vP - cameraPosition);
          float c = clamp(-dot(v, n), 0., 1.); float f = .02 + .98 * pow(1. - c, 5.);
          // aqApparent places the submerged hit one water path beyond the interface.
          // Recover that distance so floating leaves barely bend and the bed bends more.
          vec2 uv = gl_FragCoord.xy / uRes;
          float facing = max(-(mat3(viewMatrix) * v).z, .01);
          float dep = clamp(eyeZ(uv) / facing - distance(vP, cameraPosition), 0., uTank.y * 1.5);
          vec3 flatRay = refract(v, vec3(0., 1., 0.), 1. / AQ_IOR);
          vec2 off = proj(vP + refract(v, n, 1. / AQ_IOR) * dep) - proj(vP + flatRay * dep);
          vec2 margin = (.5 - abs(vS - .5)) * 2. * uTank.xz;
          off *= smoothstep(0., .012, min(margin.x, margin.y));
          vec2 sampleUv = clamp(uv + off, .001, .999);
          // Reject foreground hits on the frame or lamp.
          float behind = eyeZ(sampleUv) - facing * distance(vP, cameraPosition);
          vec3 below = texture2D(tColor, mix(uv, sampleUv, smoothstep(0., .012, behind))).rgb;
          vec3 r = reflect(v, n); r.y = abs(r.y);
          gl_FragColor = vec4(mix(below, aqSky(vP, r, .65, .16), f), 1.); }`,
        }),
      ),
    );
    this.surfaceTop.onBeforeRender = (_r, _s, cam) => {
      projection.value = cam.projectionMatrix;
    };
    this.surfaceTop.position.y = water;
    this.surfaceTop.renderOrder = 5;
    this.surfaceTop.frustumCulled = false;

    // From below the surface is a mirror outside Snell's window; inside it, the lamp and the room show through.
    this.surfaceUnder = new Mesh(
      plane,
      this.own(
        new ShaderMaterial({
          uniforms: {
            ...shared,
            ...env,
            tMirror: scene.tMirror,
            uRes: scene.uRes,
            uMirrorOn: { value: 1 },
          },
          vertexShader: waveVertex,
          fragmentShader: /* glsl */ `
        ${AQ_COMMON} ${AQ_ENV} uniform sampler2D uWaves; uniform sampler2D tMirror; uniform vec2 uRes; uniform vec3 uLamp; uniform vec3 uAbsorb; uniform vec3 uScatter; uniform vec3 uAmbTop; uniform float uScatterDensity; uniform float uMirrorOn;
        varying vec3 vP; varying vec2 vS; varying vec3 vC; varying float vPath;
        void main(){ vec2 s = texture2D(uWaves, vS).yz; vec3 v = normalize(vP - vC); if (v.y < -.02) discard; vec3 n = normalize(vec3(s.x, -1., s.y));
          float ci = clamp(-dot(v, n), 0., 1.); float k = 1. - AQ_IOR * AQ_IOR * (1. - ci * ci); float f = 1.; vec3 sky = vec3(0.);
          if (k > 0.) { float ct = sqrt(k); float rs = (AQ_IOR * ci - ct) / (AQ_IOR * ci + ct), rp = (AQ_IOR * ct - ci) / (AQ_IOR * ct + ci); f = clamp(.5 * (rs*rs + rp*rp), 0., 1.); vec3 t = AQ_IOR * v + (AQ_IOR * ci - ct) * n; t.y = abs(t.y); sky = aqSky(vP, normalize(t), 1., .1); }
          // Resolve the reflection in camera axes, including when looking through an end pane.
          vec2 uv = gl_FragCoord.xy / uRes;
          vec3 bend = reflect(v, n) - reflect(v, vec3(0., -1., 0.));
          bend.y *= -1.;
          vec2 off = (mat3(viewMatrix) * bend).xy * vec2(uRes.y / uRes.x, 1.) * .16;
          vec3 mir = uMirrorOn > .5 ? texture2D(tMirror, clamp(uv + off, .002, .998)).rgb : uAmbTop * .6;
          // The mirrored picture already holds the water of its whole path; only light from the air still has to cross it.
          sky = sky * exp(-(uAbsorb + uScatterDensity * .35) * vPath) + uScatter * (1. - exp(-uScatterDensity * vPath));
          vec3 c = mix(sky, mir, f);
          gl_FragColor = vec4(c, 1.); }`,
          side: DoubleSide,
        }),
      ),
    );
    this.surfaceUnder.position.y = water;
    this.surfaceUnder.frustumCulled = false;

    // Bright and dark line where the water meets the pane.
    const men = this.own(
      new ShaderMaterial({
        uniforms: { ...env, uLamp: shared.uLamp },
        vertexShader: `varying vec2 vQ; void main(){ vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `uniform vec3 uLamp; varying vec2 vQ; void main(){ vec2 t = (vQ.y - vec2(.62,.28)) / vec2(.14,.16); vec2 bands = exp(-t*t); gl_FragColor = vec4(uLamp * .09 * bands.x, dot(bands, vec2(.25,.55))); }`,
        transparent: true,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        depthWrite: false,
      }),
    );
    const line = (w: number, p: [number, number, number], ry: number) => {
      const m = new Mesh(this.own(rect(w, 0.005)), men);
      m.position.set(...p);
      m.rotation.y = ry;
      m.renderOrder = 12;
      this.glassLayer.add(m);
    };
    line(L, [0, water + 0.0006, W / 2 - 0.0002], 0);
    line(W, [-L / 2 + 0.0002, water + 0.0006, 0], -Math.PI / 2);
    line(W, [L / 2 - 0.0002, water + 0.0006, 0], Math.PI / 2);

    // Diver's view out through the glass.
    const out = this.own(
      new ShaderMaterial({
        uniforms: { ...shared, ...env },
        vertexShader: `varying vec3 vP; varying vec3 vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `${AQ_COMMON} ${AQ_ENV} uniform vec3 uAbsorb; uniform vec3 uScatter; uniform float uScatterDensity; varying vec3 vP; varying vec3 vN;
        void main(){ vec3 v = normalize(vP - cameraPosition), n = normalize(vN); float ci = clamp(-dot(v, n), 0., 1.); float k = 1. - AQ_IOR * AQ_IOR * (1. - ci * ci); if (k <= 0.) discard;
          float ct = sqrt(k); float rs = (AQ_IOR * ci - ct) / (AQ_IOR * ci + ct), rp = (AQ_IOR * ct - ci) / (AQ_IOR * ct + ci); float tr = 1. - clamp(.5 * (rs*rs + rp*rp), 0., 1.);
          vec3 c = aqEnv(normalize(AQ_IOR * v + (AQ_IOR * ci - ct) * n), 1.5); float len = distance(vP, cameraPosition);
          c = c * exp(-(uAbsorb + uScatterDensity * .35) * len) + uScatter * (1. - exp(-uScatterDensity * len)); gl_FragColor = vec4(c, tr); }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    const win = (w: number, p: [number, number, number], ry: number) => {
      const m = new Mesh(this.own(rect(w, water)), out);
      m.position.set(...p);
      m.rotation.y = ry;
      m.renderOrder = 2;
      this.inside.add(m);
    };
    win(L, [0, water / 2, W / 2], Math.PI);
    win(W, [-L / 2, water / 2, 0], Math.PI / 2);
    win(W, [L / 2, water / 2, 0], -Math.PI / 2);
    if (spec.shape === "rectangle" || spec.shape === "cube")
      this.backWindow = () => win(L, [0, water / 2, -W / 2], 0);
  }

  /** Adds a see-through rear pane when no background is fitted. */
  backWindow: () => void = () => {};

  private own<T extends Material | BufferGeometry>(x: T): T {
    this.owned.push(x);
    return x;
  }
  dispose() {
    for (const o of this.owned) o.dispose();
  }
}
