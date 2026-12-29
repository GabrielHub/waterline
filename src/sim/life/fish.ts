import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshPhysicalMaterial,
  Vector3,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
} from "three";
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";
import { aquaMaterial, shadowMaterial, type AquaMesh, type AquaOptions } from "../gl/material";
import type { Shared } from "../gl/shared";
import { meshes, type Folder, type Library } from "../world/library";

const PARS = /* glsl */ `
attribute vec4 iSwim; attribute vec4 iTint; attribute float iBeat; varying vec4 vTint; varying float vPart; varying float vU;
uniform float uLong; uniform float uStroke;
float aqSpine(float u, float g, float lag){
  float e = .016 - .055 * u + .142 * u * u;
  float z = iSwim.y * (e + g * .022) * sin(iSwim.x - 5.8 * u - lag * g);
  float c = u - .38; z += iSwim.z * c * c * (.62 + .25 * g);
  return z + uLong * g * g * (.035 * sin(uTime * 1.9 + u * 7. + iTint.w * 20. - g * 2.2) + .02 * sin(uTime * 3.1 + aqP0y * 9. + iTint.w * 11.));
}`;

/** Body undulation with the amplitude growing to the tail, fins trailing behind the body, pectorals sculling. */
const SWIM = /* glsl */ `
{
  float u = aData.r, g = aData.g; int part = int(aData.b * 10. + .5); vTint = iTint; vPart = float(part); vU = u;
  if (part == 8 || part == 9) { float s = part == 8 ? 1. : -1.; float fl = sin(iBeat + iTint.w * 6.28 + s * .5) * (.2 + .8 * iSwim.w); aqP.z += sign(aqP.z + 1e-5) * g * .055 * fl; aqP.x -= g * .035 * (.5 + .5 * fl); }
  if (part == 6 || part == 7) aqP.z += sign(aqP.z + 1e-5) * g * .012 * sin(uTime * 2.3 + iTint.w * 9.);
  if (part == 10) { aqP.z += g * g * .03 * sin(uTime * 1.6 + aqP.x * 6. + iTint.w * 13.); aqP.y += g * g * .02 * sin(uTime * 1.3 + iTint.w * 7.); }
  float lag = part == 4 ? 1.25 : .7;
  float z0 = aqSpine(u, g, lag), z1 = aqSpine(u + .02, g, lag);
  float slope = -(z1 - z0) / .02;
  float a = atan(slope), c = cos(a), s = sin(a), w = aqP.z;
  aqP.x -= s * w; aqP.z = z0 + c * w;
  aqN = vec3(c * aqN.x - s * aqN.z, aqN.y, s * aqN.x + c * aqN.z);
}`;

const LIMBS = /* glsl */ `
{
  float u = aData.r, g = aData.g; int part = int(aData.b * 10. + .5); vTint = iTint; vPart = float(part); vU = u;
  float ph = aData.a * 6.2831 + iSwim.x;
  if (part == 2) { aqP.x += g * uStroke * iSwim.y * sin(ph); aqP.y += g * uStroke * .6 * iSwim.y * max(cos(ph), 0.); }
  if (part == 3) { aqP.x += g * .03 * sin(uTime * 7. + aData.a * 6.28 + u * 4.) * (.35 + .65 * iSwim.w); aqP.y += g * .01 * sin(uTime * 2. + aData.a * 9.); }
  if (part == 4) aqP.z += g * .09 * sin(iSwim.x - u * 4.) * iSwim.y + iSwim.z * g * .12;
  if (part == 5) { aqP.z += g * g * .07 * sin(uTime * 1.1 + aData.a * 6.28 + iTint.w * 9.); aqP.y += g * g * .05 * sin(uTime * .83 + aData.a * 4. + iTint.w * 5.); }
  if (part == 6) aqP.y += g * .012 * sin(uTime * 1.7 + aData.a * 6.28);
  if (part == 7) aqP.y += g * .006 * sin(uTime * 2.4 - u * 12.);
  if (part == 8) {
    // A wave runs back along the rim of a ray. At rest only the edge ripples.
    float beat = iSwim.x * .8 - aData.a * 9., lift = g * g * (.012 + .075 * iSwim.y);
    aqP.y += max(lift * sin(beat), -aqP.y * step(iSwim.y, .15));
    aqN = normalize(aqN + vec3(lift * 6. * cos(beat), 0., 0.));
  }
}`;

const FRAG_PARS = "varying vec4 vTint; varying float vPart; varying float vU;";
const SKIN = /* glsl */ `
if (vPart > .5 && vPart < 1.5) { roughnessFactor = .06; metalnessFactor *= .3; }
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vTint.rgb, step(vPart, .5) + step(1.5, vPart));
diffuseColor.rgb *= .94 + .12 * vTint.w;
`;

export type Locomotion = "fish" | "shrimp" | "snail" | "crab" | "frog" | "axolotl" | "turtle";
export interface Shoal {
  asset: string;
  folder: Folder;
  count: number;
  tint: string | null;
  longFins: boolean;
  crawls: boolean;
  /** How far a limb swings, in body lengths. */
  stroke: number;
  /** How far the origin of the model lies below the middle of the body, in body lengths. */
  drop: number;
}
export interface Motion {
  position: Float32Array;
  forward: Float32Array;
  up: Float32Array;
  size: Float32Array;
  phase: Float32Array;
  amplitude: Float32Array;
  bend: Float32Array;
  pectoral: Float32Array;
  /** Added to the height, m, and out of sight while `wait` is above 0. */
  lift: Float32Array;
  wait: Float32Array;
}

interface Drawn {
  meshes: InstancedMesh[];
  /** Rowing phase of the pectoral fins, advanced a little each frame because its speed changes. */
  beat: InstancedBufferAttribute;
  swim: InstancedBufferAttribute;
  tint: InstancedBufferAttribute;
  start: number;
  count: number;
  drop: number;
}

/** About a quarter of the triangles over the same vertices, for reflections, shadows and slower machines. */
function lighter(geo: BufferGeometry): BufferGeometry | null {
  const index = geo.index;
  if (!index || index.count < 2700) return null;
  const p = geo.getAttribute("position"),
    flat = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) flat.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
  const goal = Math.floor(index.count / 12) * 3,
    [less] = MeshoptSimplifier.simplify(new Uint32Array(index.array), flat, 3, goal, 0.04);
  const out = new BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) out.setAttribute(name, a);
  out.setIndex(new BufferAttribute(less, 1));
  return out;
}

/** Draws every animal, one instanced batch per species. */
export class Animals {
  readonly group = new Group();
  readonly parts: AquaMesh[] = [];
  private drawn: Drawn[] = [];
  private simple: InstancedMesh[] = [];
  private detailed: InstancedMesh[] = [];
  /** Always draws the simple bodies. */
  lowDetail = false;
  private m = new Matrix4();
  private f = new Vector3();
  private u = new Vector3();
  private s = new Vector3();
  private p = new Vector3();

  private lib: Library;
  private shared: Shared;

  constructor(lib: Library, shared: Shared) {
    this.lib = lib;
    this.shared = shared;
  }

  async set(shoals: Shoal[]): Promise<void> {
    const models = await Promise.all(shoals.map((s) => this.lib.model(s.folder, s.asset)));
    await MeshoptSimplifier.ready;
    this.clear();
    let start = 0;
    shoals.forEach((shoal, si) => {
      const model = models[si];
      const swim = new InstancedBufferAttribute(new Float32Array(shoal.count * 4), 4);
      const tint = new InstancedBufferAttribute(new Float32Array(shoal.count * 4), 4);
      const beat = new InstancedBufferAttribute(new Float32Array(shoal.count), 1);
      const c = new Color(shoal.tint ?? "#ffffff");
      for (let i = 0; i < shoal.count; i++) {
        const r = Math.abs(Math.sin((i + 1) * 78.233 + si * 12.9898) * 43758.5453) % 1;
        tint.setXYZW(i, c.r, c.g, c.b, r);
      }
      const out: InstancedMesh[] = [];
      const all = model ? meshes(model) : [],
        far = (m: Mesh) => /lod1/.test(`${m.name}${m.parent?.name ?? ""}`),
        twins = new Set(all.filter(far).map((m) => m.name.replace(/_?lod1/, "")));
      for (const src of all) {
        const b = (
          Array.isArray(src.material) ? src.material[0] : src.material
        ) as MeshStandardMaterial;
        const fins = /fin/.test(`${src.name}${b.name}`);
        const see = fins || b.transparent;
        const mat = new MeshPhysicalMaterial({
          map: b.map,
          normalMap: b.normalMap,
          roughnessMap: b.roughnessMap,
          metalnessMap: b.metalnessMap,
          color: b.color,
          roughness: b.roughness,
          metalness: b.metalness,
          normalScale: b.normalScale,
          side: see ? DoubleSide : b.side,
          transparent: see,
          forceSinglePass: true,
          depthWrite: !fins,
          alphaTest: see ? 0.02 : 0,
          envMapIntensity: 1.6,
          specularIntensity: 0.9,
        });
        if (!fins && !shoal.crawls) {
          mat.iridescence = 0.3;
          mat.iridescenceIOR = 1.7;
          mat.iridescenceThicknessMinimum = 180;
          mat.iridescenceThicknessMaximum = 420;
        }
        const o: AquaOptions = {
          key: shoal.crawls ? "limbs" : "swim",
          vertexPars: `#define aqP0y position.y\n${PARS}`,
          deform: shoal.crawls ? LIMBS : SWIM,
          fragmentPars: FRAG_PARS,
          surface: SKIN,
          translucency: fins ? 0.55 : shoal.crawls ? 0.5 : 0.1,
          transmitTint: [1.05, 1, 0.92],
          uniforms: {
            uLong: { value: shoal.longFins ? 1 : 0.12 },
            uStroke: { value: shoal.stroke },
          },
          shadowTaps: 8,
        };
        aquaMaterial(mat, this.shared, o);
        const geo = (src.geometry as BufferGeometry).clone();
        geo.setAttribute("iSwim", swim);
        geo.setAttribute("iTint", tint);
        geo.setAttribute("iBeat", beat);
        // Fins let most of the light through, so only the body casts a shadow.
        const shadow = fins ? null : shadowMaterial(mat, this.shared, o);
        const add = (g: BufferGeometry, group?: InstancedMesh[]) => {
          const mesh = new InstancedMesh(g, mat, shoal.count);
          mesh.frustumCulled = false;
          if (see) mesh.renderOrder = fins ? 4 : 3;
          this.group.add(mesh);
          this.parts.push({ mesh, main: mat as Material, shadow });
          group?.push(mesh);
          out.push(mesh);
        };
        const twin = twins.has(src.name.replace(/_?lod0/, "")),
          less = fins || twin || far(src) ? null : lighter(geo);
        add(geo, far(src) ? this.simple : twin || less ? this.detailed : undefined);
        if (less) add(less, this.simple);
      }
      this.drawn.push({
        meshes: out,
        swim,
        tint,
        beat,
        start,
        count: shoal.count,
        drop: shoal.drop,
      });
      start += shoal.count;
    });
    this.setFar(false);
  }

  /** Swaps to the simple bodies for reflections and slower machines. */
  setFar(on: boolean) {
    const far = on || this.lowDetail;
    for (const m of this.simple) m.visible = far;
    for (const m of this.detailed) m.visible = !far;
  }

  update(a: Motion, dt: number) {
    const { m, f, u, s, p } = this;
    for (const d of this.drawn) {
      for (let i = 0; i < d.count; i++) {
        const k = d.start + i,
          o = k * 3,
          z = a.wait[k] > 0 ? 0 : a.size[k];
        f.set(a.forward[o], a.forward[o + 1], a.forward[o + 2]);
        u.set(a.up[o], a.up[o + 1], a.up[o + 2]);
        s.crossVectors(f, u).normalize();
        u.crossVectors(s, f);
        p.set(a.position[o], a.position[o + 1] + a.lift[k], a.position[o + 2]).addScaledVector(
          u,
          -d.drop * z,
        );
        m.makeBasis(f.multiplyScalar(z), u.multiplyScalar(z), s.multiplyScalar(z));
        m.setPosition(p);
        for (const mesh of d.meshes) mesh.setMatrixAt(i, m);
        d.swim.setXYZW(i, a.phase[k], a.amplitude[k], a.bend[k], a.pectoral[k]);
        d.beat.setX(i, (d.beat.getX(i) + dt * (4 + 7 * a.pectoral[k])) % (Math.PI * 2));
      }
      for (const mesh of d.meshes) mesh.instanceMatrix.needsUpdate = true;
      d.swim.needsUpdate = true;
      d.beat.needsUpdate = true;
    }
  }

  clear() {
    for (const p of this.parts) {
      this.group.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.main.dispose();
      p.shadow?.dispose();
    }
    this.parts.length = 0;
    this.simple.length = 0;
    this.detailed.length = 0;
    this.drawn = [];
  }
}
