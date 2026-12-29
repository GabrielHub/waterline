import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedMesh,
  InstancedBufferAttribute,
  Matrix4,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector3,
} from "three";
import { AQ_ENV } from "../gl/env";
import {
  AQ_COMMON,
  AQ_LIGHT_FRAGMENT,
  AQ_REFRACT_VERTEX,
  type Shared,
  type Uniforms,
} from "../gl/shared";
import { upload } from "../gl/upload";
import type { Flow } from "./flow";
import type { Waves } from "./waves";
import type { Food } from "../behaviour";

export interface Emitter {
  x: number;
  y: number;
  z: number;
  /** bubbles per second */ rate: number;
  /** metres */ size: number;
  spread: number;
}

/** Air on its way up: size-dependent speed, a wobbling path, and a ring on the surface when it bursts. */
export class Bubbles {
  readonly mesh: InstancedMesh;
  emitters: Emitter[] = [];
  private p: Float32Array;
  private shape: InstancedBufferAttribute;
  private n = 0;
  private debt = 0;
  private v = new Float32Array(3);
  private m = new Matrix4();
  burst = 0;

  private max: number;

  constructor(shared: Shared, env: Uniforms, max: number) {
    this.max = max;
    this.p = new Float32Array(max * 6);
    this.shape = new InstancedBufferAttribute(new Float32Array(max * 2), 2);
    const geo = new IcosahedronGeometry(1, 2);
    geo.setAttribute("iShape", this.shape);
    const mat = new ShaderMaterial({
      uniforms: { ...shared, ...env },
      vertexShader: /* glsl */ `${AQ_COMMON} ${AQ_REFRACT_VERTEX} attribute vec2 iShape; varying vec3 vN; varying vec3 vP; varying vec3 vC; varying float vPath;
        void main(){ vec3 q = position; float wob = sin(uTime * 30. + iShape.y * 40.) * iShape.x; q.y *= 1. - iShape.x * .8 + wob * .25; q.xz *= 1. + iShape.x * .35 - wob * .12;
          vec4 w = modelMatrix * instanceMatrix * vec4(q, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vec3 a = aqApparent(w.xyz, cameraPosition, vC, vPath); gl_Position = projectionMatrix * viewMatrix * vec4(a, 1.); }`,
      fragmentShader: /* glsl */ `#define AQ_SHADOW_TAPS 1\n ${AQ_COMMON} ${AQ_LIGHT_FRAGMENT} ${AQ_ENV} varying vec3 vN; varying vec3 vP; varying vec3 vC; varying float vPath;
        void main(){ vec3 v = normalize(vP - vC), n = normalize(vN); float c = clamp(-dot(v, n), 0., 1.); float rim = 1. - smoothstep(.4, .74, c); vec3 r = reflect(v, n);
          vec3 up = aqEnv(r, 3.) * .6 + uLamp * .32 * smoothstep(.15, .95, r.y); float hot = pow(max(dot(n, normalize(vec3(uSlope.x, 1., uSlope.y) - v)), 0.), 90.) * 1.6 + pow(max(dot(n, normalize(-vec3(uSlope.x, 1., uSlope.y) - v)), 0.), 40.) * .5;
          vec3 col = up * rim + uLamp * hot * .8; float a = rim * .75 + .05; gl_FragColor = vec4(aqThroughWater(col, vPath) * (rim * .9 + .1) , a * .8); }`,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.count = 0;
  }

  spawn(x: number, y: number, z: number, r: number) {
    if (this.n >= this.max) return;
    const o = this.n++ * 6;
    this.p[o] = x;
    this.p[o + 1] = y;
    this.p[o + 2] = z;
    this.p[o + 3] = r;
    this.p[o + 4] = Math.random() * 6.28;
    this.p[o + 5] = 0;
  }

  update(dt: number, waterY: number, flow: Flow, waves: Waves) {
    for (const e of this.emitters) {
      this.debt += e.rate * dt;
      while (this.debt > 1) {
        this.debt--;
        const a = Math.random() * 6.28,
          d = Math.sqrt(Math.random()) * e.spread;
        this.spawn(
          e.x + Math.cos(a) * d,
          e.y,
          e.z + Math.sin(a) * d,
          e.size * (0.45 + 0.9 * Math.random() ** 2),
        );
      }
      if (e.rate > 12)
        for (let k = 0; k < 3; k++)
          flow.push({
            x: e.x,
            y: e.y + (waterY - e.y) * (0.15 + k * 0.32),
            z: e.z,
            radius: 0.022 + e.spread,
            vx: 0,
            vy: 0.1 + Math.min(0.12, e.rate / 1200),
            vz: 0,
            grip: 0.25,
          });
    }
    this.burst = 0;
    const { p, v, m } = this;
    for (let i = 0; i < this.n; i++) {
      const o = i * 6,
        r = p[o + 3];
      p[o + 5] = Math.min(1, p[o + 5] + dt * 6);
      p[o + 4] += dt * (14 + 2200 * r);
      flow.sample(p[o], p[o + 1], p[o + 2], v);
      const rise = (0.09 + Math.min(0.16, r * 105)) * p[o + 5],
        sway = Math.min(0.035, r * 26);
      p[o] += (v[0] + Math.cos(p[o + 4]) * sway) * dt;
      p[o + 1] += (v[1] * 0.6 + rise) * dt;
      p[o + 2] += (v[2] + Math.sin(p[o + 4] * 0.9) * sway) * dt;
      if (p[o + 1] > waterY - r) {
        waves.splat(
          p[o],
          p[o + 2],
          0.004 + r * 2,
          (Math.random() < 0.5 ? -1 : 1) * (0.012 + r * 14),
        );
        this.burst += r * 400;
        this.n--;
        p.copyWithin(o, this.n * 6, this.n * 6 + 6);
        i--;
        continue;
      }
      m.makeScale(r, r, r).setPosition(p[o], p[o + 1], p[o + 2]);
      this.mesh.setMatrixAt(i, m);
      this.shape.setXY(i, Math.min(0.55, Math.max(0, (r - 0.0006) * 420)), (p[o + 4] * 0.01) % 1);
    }
    this.mesh.count = this.n;
    upload(this.mesh.instanceMatrix, this.n);
    upload(this.shape, this.n);
  }
}

/** Fine drifting particles. They make the current visible and catch the caustics. */
export class Dust {
  readonly points: Points;
  private pos: Float32Array;
  private v = new Float32Array(3);

  private max: number;
  private count: number;

  constructor(shared: Shared, count: number) {
    this.max = this.count = count;
    this.pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = Math.random() - 0.5;
      this.pos[i * 3 + 1] = Math.random();
      this.pos[i * 3 + 2] = Math.random() - 0.5;
      seed[i] = Math.random();
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute("aSeed", new BufferAttribute(seed, 1));
    const mat = new ShaderMaterial({
      uniforms: { ...shared, uPx: { value: 1000 } },
      vertexShader: /* glsl */ `#define texture2D texture\n#define AQ_SHADOW_TAPS 1\n ${AQ_COMMON} ${AQ_LIGHT_FRAGMENT} ${AQ_REFRACT_VERTEX} attribute float aSeed; uniform float uPx; varying vec3 vCol; varying float vA;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec3 t = (uW2T * w).xyz; vec3 c; float len; vec3 a = aqApparent(w.xyz, cameraPosition, c, len); gl_Position = projectionMatrix * viewMatrix * vec4(a, 1.);
          float d = max(length(a - cameraPosition), .05); float s = (.0002 + .0005 * aSeed * aSeed) * uPx / d;
          // Spread subpixel flecks over a soft footprint and conserve their projected area.
          gl_PointSize = clamp(s, 2.4, 9.);
          vA = min(1., s * s / (gl_PointSize * gl_PointSize));
          vCol = aqThroughWater(aqLampAt(t, aSeed) * .22 + uAmbTop * .3, len) * (.4 + .6 * abs(sin(uTime * (.4 + aSeed) + aSeed * 40.))); }`,
      fragmentShader: `varying vec3 vCol; varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = (1. - smoothstep(.3, 1., d)) * vA * .5; gl_FragColor = vec4(vCol * a, a * .3); }`,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.points = new Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
  }

  setPixelScale(px: number) {
    (this.points.material as ShaderMaterial).uniforms.uPx.value = px;
  }

  /** Spreads the motes through a tank. The full number belongs to 170 litres; a smaller tank holds fewer. */
  scale(L: number, H: number, W: number) {
    this.count = Math.ceil(this.max * Math.min(1, (L * H * W) / 0.17));
    this.points.geometry.setDrawRange(0, this.count);
    for (let i = 0; i < this.count; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * L;
      this.pos[i * 3 + 1] = Math.random() * H;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * W;
    }
  }

  update(dt: number, L: number, H: number, W: number, flow: Flow) {
    // Advance every mote each frame so a fast current doesn't make them hop across the gravel.
    const { pos: p, v } = this;
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      flow.sample(p[o], p[o + 1], p[o + 2], v);
      p[o] += (v[0] + Math.sin(i + p[o + 1] * 20) * 0.0012) * dt;
      p[o + 1] += (v[1] - 0.0008) * dt;
      p[o + 2] += (v[2] + Math.cos(i * 1.7 + p[o] * 20) * 0.0012) * dt;
      if (Math.abs(p[o]) > L / 2 || Math.abs(p[o + 2]) > W / 2 || p[o + 1] < 0 || p[o + 1] > H) {
        p[o] = (Math.random() - 0.5) * L;
        p[o + 1] = Math.random() * H;
        p[o + 2] = (Math.random() - 0.5) * W;
      }
    }
    this.points.geometry.getAttribute("position").needsUpdate = true;
  }
}

const FOOD = {
  flakes: {
    n: 26,
    size: 0.0042,
    sink: 0.012,
    floats: 6,
    colours: [
      [0.62, 0.16, 0.05],
      [0.66, 0.36, 0.07],
      [0.26, 0.32, 0.08],
    ],
  },
  pellets: { n: 16, size: 0.0021, sink: 0.045, floats: 1.2, colours: [[0.35, 0.18, 0.08]] },
  wafer: { n: 1, size: 0.013, sink: 0.09, floats: 0, colours: [[0.16, 0.2, 0.08]] },
  bloodworms: { n: 20, size: 0.006, sink: 0.016, floats: 0.4, colours: [[0.5, 0.02, 0.02]] },
} as const;
export type FoodKind = keyof typeof FOOD;

interface Morsel extends Food {
  age: number;
  spin: number;
  rest: number;
  colour: readonly [number, number, number];
  /** Still above the water. */
  air: boolean;
}

export class FoodCloud {
  readonly mesh: InstancedMesh;
  readonly list: Morsel[] = [];
  private col: InstancedBufferAttribute;
  private v = new Float32Array(3);
  private m = new Matrix4();
  private r = new Matrix4();
  private sc = new Vector3();

  private max: number;

  constructor(shared: Shared, max = 220) {
    this.max = max;
    const geo = new PlaneGeometry(1, 0.7, 3, 2);
    const p = geo.getAttribute("position");
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(i * 2.4) * 0.14);
    geo.computeVertexNormals();
    this.col = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    geo.setAttribute("iCol", this.col);
    this.mesh = new InstancedMesh(
      geo,
      new ShaderMaterial({
        uniforms: { ...shared },
        side: 2,
        blending: NormalBlending,
        vertexShader: `#define AQ_SHADOW_TAPS 1\n ${AQ_COMMON} ${AQ_REFRACT_VERTEX} attribute vec3 iCol; varying vec3 vCol; varying vec3 vT; varying vec3 vN; varying float vPath; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vT = (uW2T * w).xyz; vN = normalize(mat3(instanceMatrix) * normal); vCol = iCol; vec3 c; vec3 a = aqApparent(w.xyz, cameraPosition, c, vPath); gl_Position = projectionMatrix * viewMatrix * vec4(a, 1.); }`,
        fragmentShader: `#define AQ_SHADOW_TAPS 1\n ${AQ_COMMON} ${AQ_LIGHT_FRAGMENT} varying vec3 vCol; varying vec3 vT; varying vec3 vN; varying float vPath; void main(){ if (uClip * (vT.y - uTank.y) > 0.) discard; vec3 l = aqLampAt(vT, .3) * (.35 + .65 * abs(vN.y)) * .32 + aqAmbientAt(vT, vec3(0., 1., 0.)) * .35; vec3 c = vCol * l; gl_FragColor = vec4(uClip > -.5 ? aqThroughWater(c, vPath) : c, 1.); }`,
      }),
      max,
    );
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** Some of it has not reached the water yet. */
  get falling(): boolean {
    return this.list.some((f) => f.air);
  }

  /** Lets go of it a hand's breadth above the water, or with `still` right on it. */
  drop(kind: FoodKind, x: number, z: number, waterY: number, L: number, W: number, still: boolean) {
    const f = FOOD[kind];
    for (let i = 0; i < f.n && this.list.length < this.max; i++) {
      const a = Math.random() * 6.28,
        d = Math.sqrt(Math.random()) * (kind === "wafer" ? 0 : 0.035);
      const px = Math.max(-L / 2 + 0.01, Math.min(L / 2 - 0.01, x + Math.cos(a) * d)),
        pz = Math.max(-W / 2 + 0.01, Math.min(W / 2 - 0.01, z + Math.sin(a) * d));
      this.list.push({
        x: px,
        y: still ? waterY - 0.001 : waterY + 0.05 + Math.random() * 0.05,
        air: !still,
        z: pz,
        vx: 0,
        vy: 0,
        vz: 0,
        size: f.size * (0.6 + 0.8 * Math.random()),
        kind: Object.keys(FOOD).indexOf(kind),
        alive: true,
        age: -Math.random() * f.floats,
        spin: Math.random() * 6.28,
        rest: 0,
        colour: f.colours[i % f.colours.length],
      });
    }
  }

  /** Afloat at first, then on its way down with the current, at last on the bed. */
  private swim(
    f: Morsel,
    k: (typeof FOOD)[FoodKind],
    dt: number,
    waterY: number,
    floor: (x: number, z: number) => number,
    flow: Flow,
  ) {
    const { v } = this;
    f.age += dt;
    flow.sample(f.x, Math.min(f.y, waterY - 0.01), f.z, v);
    const afloat = f.age < k.floats * 0.5 && f.y > waterY - 0.004,
      bed = floor(f.x, f.z) + f.size * 0.2;
    f.vx += (v[0] - f.vx) * Math.min(1, dt * 5);
    f.vz += (v[2] - f.vz) * Math.min(1, dt * 5);
    f.vy = afloat ? 0 : v[1] - k.sink * (0.7 + 0.3 * Math.sin(f.spin * 2));
    if (f.y <= bed && f.vy < 0) {
      f.y = bed;
      f.vx = f.vy = f.vz = 0;
      f.rest += dt;
    } else {
      f.x += (f.vx + (afloat ? 0 : Math.sin(f.spin) * 0.006)) * dt;
      f.y = Math.min(waterY - 0.001, f.y + f.vy * dt);
      f.z += (f.vz + (afloat ? 0 : Math.cos(f.spin * 1.3) * 0.006)) * dt;
      f.spin += dt * 1.8;
    }
  }

  update(
    dt: number,
    waterY: number,
    floor: (x: number, z: number) => number,
    L: number,
    W: number,
    flow: Flow,
    waves: Waves,
  ) {
    const kinds = Object.values(FOOD),
      { m, r, list } = this;
    for (let i = list.length - 1; i >= 0; i--)
      if (!list[i].alive || list[i].rest > 90) list.splice(i, 1);
    list.forEach((f, i) => {
      const k = kinds[f.kind];
      if (f.air) {
        // Flakes flutter, everything else simply falls.
        f.vy = Math.max(f.kind === 0 ? -0.35 : -2, f.vy - 9.8 * dt);
        f.y += f.vy * dt;
        f.spin += dt * 9;
        if (f.y < waterY) {
          f.air = false;
          f.y = waterY - 0.001;
          f.vy = 0;
          waves.splat(f.x, f.z, 0.005, -0.03 - k.size * 6);
        }
      } else this.swim(f, k, dt, waterY, floor, flow);
      f.x = Math.max(-L / 2 + 0.004, Math.min(L / 2 - 0.004, f.x));
      f.z = Math.max(-W / 2 + 0.004, Math.min(W / 2 - 0.004, f.z));
      const flat = !f.air && (f.rest > 0 || f.age < k.floats * 0.5);
      m.makeRotationX(flat ? -1.5 : f.spin)
        .multiply(r.makeRotationZ(f.spin * 0.7))
        .scale(this.sc.set(f.size, f.size * (f.kind === 3 ? 0.18 : 1), f.size))
        .setPosition(f.x, f.y, f.z);
      this.mesh.setMatrixAt(i, m);
      this.col.setXYZ(i, ...f.colour);
    });
    this.mesh.count = list.length;
    upload(this.mesh.instanceMatrix, list.length);
    upload(this.col, list.length);
  }
}
