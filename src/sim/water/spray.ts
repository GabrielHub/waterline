import {
  CustomBlending,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from "three";
import { AQ_ENV } from "../gl/env";
import { AQ_COMMON, type Shared, type Uniforms } from "../gl/shared";
import { upload } from "../gl/upload";
import type { Waves } from "./waves";

const UP = new Vector3(0, 1, 0);

/** Drops thrown up by whatever goes through the surface. They fall back and each makes its own little ring. */
export class Drops {
  readonly mesh: InstancedMesh;
  count = 0;
  private p: Float32Array;
  private max: number;
  private m = new Matrix4();
  private q = new Quaternion();
  private at = new Vector3();
  private way = new Vector3();
  private size = new Vector3();

  constructor(shared: Shared, env: Uniforms, max: number) {
    this.max = max;
    this.p = new Float32Array(max * 7);
    this.mesh = new InstancedMesh(
      new IcosahedronGeometry(1, 1),
      new ShaderMaterial({
        uniforms: { ...shared, ...env },
        vertexShader: /* glsl */ `${AQ_COMMON} varying vec3 vN; varying vec3 vP;
          void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
        // Clear water in air: what is behind shines through the middle, the rim and one bright spot show its shape.
        fragmentShader: /* glsl */ `${AQ_COMMON} ${AQ_ENV} uniform vec3 uLamp; uniform vec3 uAmbTop; varying vec3 vN; varying vec3 vP;
          void main(){ if (vP.y < uTank.y) discard;
            // From below, the underside of the surface hides what flies above it.
            if (cameraPosition.y < uTank.y) { vec3 o = cameraPosition, way = vP - o; vec2 q = abs((o + way * (uTank.y - o.y) / way.y).xz); if (q.x < uTank.x && q.y < uTank.z) discard; }
            vec3 v = normalize(vP - cameraPosition), n = normalize(vN); float c = clamp(-dot(v, n), 0., 1.), f = .04 + .96 * pow(1. - c, 4.);
            vec3 r = reflect(v, n), t = refract(v, n, 1. / AQ_IOR);
            float hot = pow(max(dot(r, vec3(0., 1., 0.)), 0.), 160.) * .9 + pow(max(dot(t, normalize(vec3(uSlope.x, .8, uSlope.y))), 0.), 6.) * .5;
            vec3 col = aqEnv(t, 2.) * (1. - f) * .7 + aqEnv(r, 2.) * f + uAmbTop * .25 + uLamp * hot * .6 + uAmbTop * .3;
            // What is behind a drop cannot be drawn in it, so its middle lets the eye through and only rim and glints stand out.
            col = mix(vec3(dot(col, vec3(.3, .5, .2))), col, .25) * 1.25; float a = clamp(.1 + .8 * f + hot * .8 + .4 * (1. - smoothstep(.2, .62, c)), 0., 1.);
            gl_FragColor = vec4(col * a, a); }`,
        transparent: true,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
      max,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Clear as they are, they are drawn when all behind them is finished, and only then.
    this.mesh.visible = false;
  }

  get limit(): number {
    return this.max;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number) {
    if (this.count >= this.max) return;
    this.p.set([x, y, z, vx, vy, vz, r], this.count++ * 7);
  }

  update(dt: number, water: number, rim: number, halfL: number, halfW: number, waves: Waves) {
    const { p, m, q, at, way, size } = this;
    for (let i = 0; i < this.count; i++) {
      const o = i * 7,
        r = p[o + 6];
      p[o + 4] -= 9.81 * dt;
      for (let k = 0; k < 3; k++) p[o + k] += p[o + 3 + k] * dt;
      // The glass stops what flies sideways, below the rim.
      if (p[o + 1] < rim) {
        if (Math.abs(p[o]) > halfL - r) {
          p[o] = Math.sign(p[o]) * (halfL - r);
          p[o + 3] = 0;
        }
        if (Math.abs(p[o + 2]) > halfW - r) {
          p[o + 2] = Math.sign(p[o + 2]) * (halfW - r);
          p[o + 5] = 0;
        }
      }
      const over = Math.abs(p[o]) > halfL + 0.02 || Math.abs(p[o + 2]) > halfW + 0.02;
      if ((p[o + 1] < water && p[o + 4] < 0) || (over && p[o + 1] < rim)) {
        if (!over) waves.splat(p[o], p[o + 2], 0.004 + r * 1.6, Math.max(-0.3, p[o + 4] * r * 95));
        this.count--;
        p.copyWithin(o, this.count * 7, this.count * 7 + 7);
        i--;
        continue;
      }
      way.set(p[o + 3], p[o + 4], p[o + 5]);
      const v = way.length(),
        long = 1 + Math.min(0.9, v * 0.45);
      q.setFromUnitVectors(UP, v > 1e-4 ? way.divideScalar(v) : UP);
      const thin = r / Math.sqrt(long);
      m.compose(at.set(p[o], p[o + 1], p[o + 2]), q, size.set(thin, r * long, thin));
      this.mesh.setMatrixAt(i, m);
    }
    this.mesh.count = this.count;
    upload(this.mesh.instanceMatrix, this.count);
  }
}
