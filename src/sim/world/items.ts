import {
  Box3,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  Euler,
  Raycaster,
  Vector3,
  type BufferGeometry,
  type Material,
} from "three";
import { largestScale, PANE_GAP } from "../../domain/pieces";
import type { PlacedItem } from "../../domain/types";
import type { Fixed } from "../api";
import { cast, type Hit } from "./cast";
import { collisionSpheres } from "./collision";
import { isAway, shift, type Journey } from "./falling";
import { aquaMaterial, shadowMaterial, type AquaMesh, type AquaOptions } from "../gl/material";
import type { Shared } from "../gl/shared";
import { meshes, type Folder, type Library, type Mount, type ObjectEntry } from "./library";

/** Leaves lean with the current, more towards the tips, and shiver a little on their own. */
const SWAY = /* glsl */ `
{
  float w = aData.r * aData.r;
  vec3 f = aqFlowAt(vec3(aqBase.x, aqBase.y * .7 + .02, aqBase.z)) + aqFlowAt(aqBase) * .5;
  float ph = aData.g * 6.2831 + aqBase.x * 5. + aqBase.z * 7.;
  float sp = length(f);
  vec3 d = f * (.42 * uBend) + vec3(sin(uTime * (.7 + aData.g * .5) + ph), 0., cos(uTime * (.55 + aData.g * .4) + ph * 1.3)) * (.0035 + sp * .06) * uBend;
  d += vec3(sin(uTime * 2.6 + ph * 3. + aqBase.y * 30.), 0., cos(uTime * 2.2 + ph * 2.)) * sp * .03 * uBend;
  d *= uSway; float m = length(d); d *= min(1., .12 / max(m, 1e-4));
  #ifdef USE_INSTANCING
  // Leaves that are swept together on their way down are narrower than they are tall.
  mat3 im = mat3(instanceMatrix); vec3 even = vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]));
  vec3 ld = transpose(im) * d / even;
  #else
  vec3 ld = d;
  #endif
  // The authored flex increases along each blade. Lean the normal with that displacement.
  float arc = max(.025, length(position));
  vec2 lean = ld.xz * (2. * w / arc);
  aqN.y -= dot(aqN.xz, lean) * min(1., .55 / max(length(lean), .001));
  aqP += ld * w; aqP.y -= dot(ld.xz, ld.xz) * w * 2.;
  vec3 q = aqP;
  vec3 leafNormal = aqN;
  #ifdef USE_INSTANCING
  q = (instanceMatrix * vec4(q, 1.)).xyz;
  leafNormal = im * (aqN / even);
  #endif
  vec3 to = q;
  // Leaves that reach the surface lie down along it instead of standing in the air.
  // Ease the last part of an upright blade round a quarter circle rather than folding at a sharp corner.
  float radius = .018;
  float over = q.y - (uTank.y - .003 - .012 * aData.g - radius);
  if (uFloat < .5 && over > 0. && aPick.y < 1.) {
    vec2 dir = normalize(f.xz + vec2(cos(ph * 2.1), sin(ph * 1.7)) * .03 + 1e-5);
    float angle = min(over / radius, 1.5707963);
    float c = cos(angle), s = sin(angle);
    float outwards = radius * (1. - c) + max(0., over - radius * 1.5707963);
    float lift = radius * s - over + .002 * (1. - c) * sin(uTime * 1.3 + ph * 4.);
    to += vec3(dir.x * outwards, lift, dir.y * outwards) * (1. - aPick.y);
    float along = dot(leafNormal.xz, dir);
    vec2 across = leafNormal.xz + dir * (s * leafNormal.y + (c - 1.) * along);
    vec3 bent = vec3(across.x, c * leafNormal.y - s * along, across.y);
    leafNormal = mix(bent, leafNormal, aPick.y);
  }
  // Leaves that reach the glass bend along its inside, so none is drawn in front of the cut face of the bed.
  vec2 past = max(abs(to.xz) - (uTank.xz - .008), 0.);
  to.xz -= sign(to.xz) * past * past / (past + .006);
  // What floats rides on the waves, and tips with them.
  if (uFloat > .5 && aPick.y < .5) {
    vec4 wave = textureLod(uWaves, aqBase.xz / (2. * uTank.xz) + .5, 0.);
    to.y += wave.x;
    leafNormal.xz -= leafNormal.y * wave.yz;
  }
  #ifdef USE_INSTANCING
  aqP += transpose(im) * (to - q) / even;
  aqN = transpose(im) * leafNormal;
  #else
  aqP += to - q;
  aqN = leafNormal;
  #endif
}
`;
const VARYINGS = "varying float vPick; varying float vAo; varying float vNear; varying vec3 vRest;";
const SWAY_PARS =
  "uniform float uSway; uniform float uBend; uniform float uFloat; uniform sampler2D uWaves; attribute vec3 aPick; " +
  VARYINGS;
const DOWN = new Vector3(0, -1, 0);
/** Seconds in which what has landed belongs to the eye: dust runs out, grains roll and the thing comes to rest. */
const SETTLE = 0.6;
/** Selected, and held by a hand in the air, where leaves do not lie down on the water. */
const PICK = "vPick = aPick.x; vNear = aPick.z; vAo = aData.b; vRest = position;";
/** What stands right before the lens while an animal is followed thins out. Film algae grows on what faces the light; the selected item gets a soft rim. */
const LIVED_IN = /* glsl */ `
// Leaves at the edge of the picture stay as a frame. Only the middle, where the animal is, has to be free.
if (uVeil > 0. && aqIgn(gl_FragCoord.xy) > max(smoothstep(.72, 1., length(vToEye) / uVeil), smoothstep(.16, .5, length(vToEye.xy) / max(abs(vToEye.z), .001)))) discard;
if (vNear > 0. && aqIgn(gl_FragCoord.xy) > smoothstep(.35, 1., length(vToEye) / vNear)) discard;
// Keep the growth attached to each rock or leaf as it moves. Fade it out near the waterline.
if (uAlgae > 0.) {
  float aqUp = clamp((mat3(uW2T) * (vec4(nonPerturbedNormal, 0.) * viewMatrix).xyz).y * .5 + .5, 0., 1.);
  float cover = aqUp * .8 + aqNoise(vRest * 42.) * .37 + aqNoise(vRest * 170.) * .13;
  float film = smoothstep(.95 - uAlgae * .8, 1.25 - uAlgae * .5, cover)
             * smoothstep(0., .18, uAlgae) * smoothstep(0., .012, uTank.y - vTank.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.5, .72, .3) + vec3(.012, .03, .004), film);
  roughnessFactor = mix(roughnessFactor, .95, film);
}
totalEmissiveRadiance += vPick * (diffuseColor.rgb * .1 + (diffuseColor.rgb * 1.2 + vec3(.06, .15, .16)) * .6 * pow(1. - abs(dot(normalize(vToEye), nonPerturbedNormal)), 4.));
`;
const FRAG_PARS = "uniform float uAlgae; " + VARYINGS;

/** The green animation channel is constant on each leaf. Use it for slight pigment variation too. */
const LEAF = /* glsl */ `
  float maturity = vLeaf.x - .5;
  vec3 pigment = vec3(1.) + vec3(.38, .17, -.08) * maturity;
  diffuseColor.rgb *= pigment * (.74 + .26 * vAo) * (.92 + .18 * vLeaf.y);
  roughnessFactor = clamp(roughnessFactor + .04 - maturity * .08, .38, 1.);
`;

/** Preserve the baked grain along the branches. Mineral flecks fade once smaller than a pixel. */
const NATURAL = /* glsl */ `
  #ifdef USE_MAP
    vec3 localMean = texture2D(map, vMapUv, 1.6).rgb * diffuse;
    vec3 grain = clamp((diffuseColor.rgb - localMean) / max(localMean, vec3(.025)), -.42, .42);
    diffuseColor.rgb *= vec3(1.) + grain * mix(.24, .56, uTimber);
  #endif
  float footprint = max(length(dFdx(vRest)), length(dFdy(vRest)));
  float resolved = 1. - smoothstep(.00065, .0024, footprint);
  float flecks = (aqNoise(vRest * 530.) - .5) * resolved;
  float patina = aqNoise(vRest * 84.) - .5;
  diffuseColor.rgb *= 1. + .14 * patina + flecks * mix(.42, .13, uTimber);
  roughnessFactor = clamp(roughnessFactor - .13 * flecks + .09 * patina, .12, 1.);
`;

/** Cables and hoses are modelled for one tank height. The part up to the rim stretches to the real one. */
const CABLE_PARS = "uniform vec3 uCable; attribute vec2 aLift;";
const CABLE = /* glsl */ `
{ float k = position.z < uCable.z ? 1. : clamp((position.y - uCable.x) / max(.02, uCable.y - uCable.x), 0., 1.);
  aqP += vec3(0., aLift * k); }
`;

/** Lowest point of a cable inside the tank, where it leaves the item. */
function rootOf(g: BufferGeometry, wall: number): number {
  const p = g.getAttribute("position");
  let low = Infinity;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > wall) low = Math.min(low, p.getY(i));
  return Number.isFinite(low) ? low : 0;
}

/** Where a model touches level ground at scale 1, m: its outermost points all round, and how far it already reaches below. */
export interface Feet {
  points: readonly (readonly [x: number, z: number, depth?: number])[];
  below: number;
}
const DIRECTIONS = 12;
const sector = (x: number, z: number) =>
  Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * DIRECTIONS) % DIRECTIONS;
/** A piece on a steep or sculpted bed goes in no deeper than this share of its height. */
const MOST_SUNK = 0.3;

/** Finds the feet of a model from its lowest vertices. */
export function feetOf(shapes: readonly BufferGeometry[]): Feet {
  let low = Infinity,
    high = -Infinity;
  for (const g of shapes) {
    if (!g.boundingBox) g.computeBoundingBox();
    low = Math.min(low, g.boundingBox!.min.y);
    high = Math.max(high, g.boundingBox!.max.y);
  }
  const line = Math.max(0, low) + (high - low) * 0.05,
    far = new Array<number>(DIRECTIONS).fill(-1),
    points = new Array<[number, number, number] | null>(DIRECTIONS).fill(null);
  for (const g of shapes) {
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > line) continue;
      const x = p.getX(i),
        z = p.getZ(i),
        d = Math.hypot(x, z),
        side = sector(x, z);
      if (d <= far[side]) continue;
      far[side] = d;
      points[side] = [x, z, 0];
    }
  }
  // In a group of stones the deepest part is often in the middle. Measure how far
  // each outer foot reaches into the bed so a small stone downhill cannot hover.
  for (const g of shapes) {
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) >= 0) continue;
      const x = p.getX(i),
        z = p.getZ(i),
        side = sector(x, z);
      if (Math.hypot(x, z) < far[side] * 0.5) continue;
      const foot = points[side]!;
      foot[2] = Math.max(foot[2], -p.getY(i));
    }
  }
  return { points: points.filter((p) => p !== null), below: Math.max(0, -low) };
}

/** How far a piece has to sink so that none of its feet stands clear of a bed that slopes, m. */
export function sinkOf(
  { points, below }: Feet,
  at: { x: number; z: number; rotY: number; scale: number; height: number },
  floor: (x: number, z: number) => number,
): number {
  const cos = Math.cos(at.rotY) * at.scale,
    sin = Math.sin(at.rotY) * at.scale,
    bed = floor(at.x, at.z);
  let lowest = bed;
  for (const [x, z, depth = below] of points)
    lowest = Math.min(
      lowest,
      floor(at.x + x * cos + z * sin, at.z - x * sin + z * cos) + depth * at.scale,
    );
  return Math.min(bed - lowest, at.height * MOST_SUNK);
}

type Detail = "near" | "far" | "both";
interface Part {
  mesh: InstancedMesh;
  aqua: AquaMesh;
  pick: InstancedBufferAttribute;
  detail: Detail;
  /** Extra height and depth for a cable, per item. */
  lift: InstancedBufferAttribute | null;
  /** Rises above the waterline somewhere: once all is in its place, and with what is on its way now. */
  tall: boolean;
  out: boolean;
}
interface Batch {
  sources: { mesh: Mesh; detail: Detail }[];
  parts: Part[];
  items: PlacedItem[];
  capacity: number;
}

export const FOLDER: Record<PlacedItem["kind"], Folder> = {
  plant: "plants",
  hardscape: "hardscape",
  decor: "decor",
  equipment: "equipment",
};

/** Everything the user has put in the tank, drawn as instanced batches. */
export class Items {
  readonly group = new Group();
  readonly parts: AquaMesh[] = [];
  private batches = new Map<string, Batch>();
  private entries = new Map<string, ObjectEntry>();
  private loading = new Map<string, Promise<void>>();
  /** Of stone, wood and ornaments. Everything else hangs, floats or grows from one point. */
  private feet = new Map<string, Feet>();
  items: PlacedItem[] = [];
  /** Id of the piece that only shows where the one in the hand would go. */
  ghost: string | null = null;
  /** Taken out of the design but still in somebody's hand, with the place where each one stood. */
  leaving: { item: PlacedItem; from: Matrix4 }[] = [];
  /** Everything that is not where the design has it yet. */
  readonly journeys = new Map<string, Journey>();
  selected: string | null = null;
  /** 0..1 how much the selected item shows that it is. */
  glow = 1;
  /** What comes down nearer than this to the eye of a diver thins out, m. */
  veil = 0;
  floor: (x: number, z: number) => number = () => 0;
  onChange: () => void = () => {};
  /** Uses the simple meshes everywhere, for slower machines. */
  lowDetail = false;
  private far = false;

  private lib: Library;
  private shared: Shared;

  constructor(lib: Library, shared: Shared) {
    this.lib = lib;
    this.shared = shared;
  }

  /** Everything that is in the tank, without the one that only shows a place. */
  get real(): PlacedItem[] {
    return this.ghost ? this.items.filter((i) => i.id !== this.ghost) : this.items;
  }

  entry(i: { kind: PlacedItem["kind"]; asset: string }): ObjectEntry | undefined {
    return this.entries.get(`${i.kind}/${i.asset}`);
  }

  /** Takes over a design. `placed` runs when all is in its place and nothing has been drawn yet. */
  async set(items: PlacedItem[], placed: () => void = () => {}): Promise<void> {
    await Promise.all(
      [...new Set(items.map((i) => `${i.kind}/${i.asset}`))].map((k) => this.prepare(k)),
    );
    this.items = items;
    this.layout(false);
    placed();
    this.onChange();
  }

  prepare(key: string): Promise<void> {
    let p = this.loading.get(key);
    if (!p) {
      p = this.build(key);
      this.loading.set(key, p);
    }
    return p;
  }

  private async build(key: string) {
    const [kind, asset] = key.split("/") as [PlacedItem["kind"], string];
    const folder = FOLDER[kind];
    const [idx, model] = await Promise.all([this.lib.index(folder), this.lib.model(folder, asset)]);
    const e = idx.get(asset);
    if (e) this.entries.set(key, e);
    // The library decides when it asks for the file again.
    if (!model) {
      this.loading.delete(key);
      return;
    }
    const all = meshes(model);
    const lod1 = all.filter((m) => /lod1/.test(m.name) || /lod1/.test(m.parent?.name ?? ""));
    if (kind === "hardscape" || kind === "decor")
      this.feet.set(key, feetOf((lod1.length ? lod1 : all).map((m) => m.geometry)));
    const variantOf = (m: Mesh) => /v(\d)/.exec(`${m.name} ${m.parent?.name ?? ""}`)?.[1] ?? "0";
    const variants = new Map<string, Batch["sources"]>();
    for (const mesh of all) {
      const v = kind === "plant" ? variantOf(mesh) : "0";
      const twin = lod1.some((l) => kind !== "plant" || variantOf(l) === v);
      const named = /lod0|v\d$/.test(mesh.name) || /lod0|v\d$/.test(mesh.parent?.name ?? "");
      const detail: Detail = lod1.includes(mesh) ? "far" : twin && named ? "near" : "both";
      variants.set(v, [...(variants.get(v) ?? []), { mesh, detail }]);
    }
    for (const [v, list] of variants)
      this.batches.set(`${key}#${v}`, this.batch(kind, asset, list, 16));
  }

  /** Swaps to the simple meshes for reflections and distant views. */
  setFar(far: boolean) {
    this.far = far || this.lowDetail;
    for (const b of this.batches.values()) for (const p of b.parts) p.mesh.visible = this.shows(p);
  }

  /** Leaves only what stands out of the water, for the picture above the surface. False when nothing does. */
  setAbove(on: boolean): boolean {
    let any = false;
    for (const b of this.batches.values())
      for (const p of b.parts) {
        p.mesh.visible = this.shows(p) && (!on || (p.out && p.mesh.count > 0));
        any ||= p.mesh.visible;
      }
    return any;
  }

  private shows(p: Part): boolean {
    return p.detail === "both" || p.detail === (this.far ? "far" : "near");
  }

  private batch(
    kind: PlacedItem["kind"],
    asset: string,
    sources: Batch["sources"],
    capacity: number,
  ): Batch {
    const parts = sources.map(({ mesh: src, detail }) => {
      const base = (
        Array.isArray(src.material) ? src.material[0] : src.material
      ) as MeshStandardMaterial;
      const plant = kind === "plant",
        category = this.entries.get(`${kind}/${asset}`)?.category,
        natural = kind === "hardscape" && (category === "rock" || category === "wood");
      const glass = !plant && base instanceof MeshPhysicalMaterial && base.transmission > 0;
      const mat = new MeshPhysicalMaterial({
        map: base.map,
        normalMap: base.normalMap,
        roughnessMap: base.roughnessMap,
        metalnessMap: plant || natural ? null : base.metalnessMap,
        aoMap: base.aoMap ?? null,
        color: base.color,
        emissive: base.emissive,
        emissiveIntensity: base.emissiveIntensity,
        roughness: base.roughness,
        metalness: plant || natural ? 0 : base.metalness,
        normalScale: base.normalScale,
        side: plant ? DoubleSide : base.side,
        // The heater markings and the net are transparent between the printed lines and threads.
        transparent: base.transparent,
        depthWrite: base.depthWrite,
        opacity: base.opacity,
        alphaTest: plant ? 0.42 : base.alphaTest,
        specularIntensity: plant ? 0.17 : natural ? 0.22 : 0.45,
        name: base.name,
      });
      if (plant || natural) {
        // Preserve veins and fibres viewed at a grazing angle. The ORM maps share one texture.
        const samples = Math.max(1, Math.min(4, this.lib.anisotropy));
        for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.aoMap])
          if (t) t.anisotropy = samples;
        if (plant) mat.alphaToCoverage = true;
        if (plant || category === "wood") mat.normalScale.multiplyScalar(1.16);
      }
      if (glass) {
        mat.transparent = true;
        mat.opacity = 0.22;
        mat.roughness = 0.05;
        mat.specularIntensity = 1;
        mat.depthWrite = false;
        mat.forceSinglePass = true;
      }
      if (/emitter/.test(base.name)) {
        mat.emissive.set(1, 1, 1);
        mat.emissiveIntensity = 4;
      }
      const stiff = /anubias|buceph|java-fern|moss|crypt/.test(asset)
        ? 0.35
        : /vallisneria|cabomba|sagittaria|hairgrass|sprite/.test(asset)
          ? 1.5
          : 1;
      const geo = (src.geometry as BufferGeometry).clone();
      const mount = this.entries.get(`${kind}/${asset}`)?.mount;
      const wall = mount?.wallZ ?? mount?.anchor[2] ?? 0;
      const cable = !!mount && /cable/.test(`${src.name} ${src.parent?.name ?? ""}`);
      const lift = cable ? new InstancedBufferAttribute(new Float32Array(capacity * 2), 2) : null;
      if (lift) geo.setAttribute("aLift", lift);
      const opts: AquaOptions = {
        key: plant ? "plant" : natural ? "hardscape" : cable ? "cable" : "object",
        vertexPars: SWAY_PARS + (plant ? "varying vec2 vLeaf;" : cable ? CABLE_PARS : ""),
        deform: (plant ? SWAY + "vLeaf = aData.gr;" : cable ? CABLE : "") + PICK,
        fragmentPars:
          FRAG_PARS +
          (plant
            ? "varying vec2 vLeaf;\n#define AQ_AO (.35 + .65 * vAo)"
            : natural
              ? "uniform float uTimber;"
              : ""),
        surface: (plant ? LEAF : natural ? NATURAL : "") + LIVED_IN,
        translucency: plant ? 0.85 : 0,
        uniforms: {
          uCable: { value: new Vector3(cable ? rootOf(geo, wall) : 0, mount?.rimY ?? 1, wall) },
          uBend: { value: stiff },
          uTimber: { value: category === "wood" ? 1 : 0 },
          uFloat: { value: this.entries.get(`${kind}/${asset}`)?.kind === "floating" ? 1 : 0 },
        },
      };
      aquaMaterial(mat, this.shared, opts);
      const pick = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      geo.setAttribute("aPick", pick);
      const mesh = new InstancedMesh(geo, mat, capacity);
      mesh.count = 0;
      mesh.frustumCulled = false;
      if (glass) mesh.renderOrder = 3;
      const aqua: AquaMesh = {
        mesh,
        main: mat as Material,
        shadow: glass ? null : shadowMaterial(mat, this.shared, opts),
      };
      this.group.add(mesh);
      this.parts.push(aqua);
      const part: Part = { mesh, aqua, pick, detail, lift, tall: false, out: false };
      mesh.visible = this.shows(part);
      return part;
    });
    return { sources, parts, items: [], capacity };
  }

  /** What cannot be changed about an item: gear is held by the glass or the bed, floating plants by the water. */
  fixed(i: PlacedItem): readonly Fixed[] {
    const e = this.entry(i);
    if (e?.mount && e.size && e.mount.type !== "hand") return ["y", "tiltX", "tiltZ"];
    return e?.kind === "floating" ? ["y"] : [];
  }

  /** Where an item is drawn. Kept inside the glass when a layout is carried over to a smaller tank. */
  matrixOf(i: PlacedItem, out = new Matrix4()): Matrix4 {
    const e = this.entry(i),
      t = this.shared.uTank.value;
    if (e?.mount && e.size && e.mount.type !== "hand") return this.mounted(i, e.size, e.mount, out);
    // Half of the footprint after turning. Leaves may brush the glass; pipes may hang over the back edge.
    const [sx, , sz] = e?.size ?? [(e?.spread ?? 0) * 0.5, 0, (e?.spread ?? 0) * 0.5],
      c = Math.abs(Math.cos(i.rotY)),
      s = Math.abs(Math.sin(i.rotY)),
      most = this.mostOf(i, e),
      reach = (half: number, own: number) =>
        Math.max(0, half - PANE_GAP - (own * Math.min(i.scale, most)) / 2);
    const rx = reach(t.x, c * sx + s * sz),
      rz = i.kind === "equipment" ? reach(t.z, 0.02) : reach(t.z, s * sx + c * sz);
    const x = Math.min(rx, Math.max(-rx, i.x)),
      z = Math.min(rz, Math.max(-rz, i.z)),
      bed = this.floor(x, z);
    const tall = i.kind === "equipment" && e?.size ? (t.y - bed) / (e.size[1] * 1.08) : Infinity;
    const scale = Math.min(i.scale, tall, most),
      feet = this.feet.get(`${i.kind}/${i.asset}`),
      sunk = feet
        ? sinkOf(
            feet,
            { x, z, rotY: i.rotY, scale, height: (e?.size?.[1] ?? 0.1) * scale },
            this.floor,
          )
        : 0;
    return out.compose(
      new Vector3(
        x,
        e?.kind === "floating" ? t.y : bed - sunk + (this.perches.get(i.id) ?? i.y),
        z,
      ),
      new Quaternion().setFromEuler(new Euler(i.tiltX, i.rotY, i.tiltZ, "YXZ")),
      new Vector3(scale, scale, scale),
    );
  }

  /**
   * The largest size at which stone, wood and ornaments stay between the panes. Wood may rise out of the water, and an
   * ornament ends at the rim at the latest.
   */
  private mostOf({ kind, rotY }: PlacedItem, e: ObjectEntry | undefined): number {
    if (!e?.size || (kind !== "hardscape" && kind !== "decor")) return Infinity;
    const { x, z, w } = this.shared.uTank.value;
    return largestScale(e.size, rotY, [
      2 * (x - PANE_GAP),
      kind === "decor" ? w - this.floor(0, 0) : Infinity,
      2 * (z - PANE_GAP),
    ]);
  }

  /** An ornament that floats lies on the water wherever it was put, with its water line on that of the tank. */
  private afloat(i: PlacedItem, size: number[], { waterY = 0 }: Mount, out: Matrix4): Matrix4 {
    const { x: L, y: water, z: W } = this.shared.uTank.value,
      scale = Math.min(i.scale, this.mostOf(i, this.entry(i))),
      c = Math.abs(Math.cos(i.rotY)),
      s = Math.abs(Math.sin(i.rotY)),
      within = (v: number, half: number, own: number) => {
        const l = Math.max(0, half - PANE_GAP - (own * scale) / 2);
        return Math.min(l, Math.max(-l, v));
      };
    return out.compose(
      new Vector3(
        within(i.x, L, c * size[0] + s * size[2]),
        water - waterY * scale,
        within(i.z, W, s * size[0] + c * size[2]),
      ),
      new Quaternion().setFromEuler(new Euler(0, i.rotY, 0)),
      new Vector3(scale, scale, scale),
    );
  }

  /** Equipment hangs from the rim, sticks to the glass or stands by it, as it does in a real tank. */
  private mounted(i: PlacedItem, size: number[], mount: Mount, out: Matrix4): Matrix4 {
    const { x: L, y: water, z: W, w: H } = this.shared.uTank.value,
      type = mount.type,
      rim = mount.rimY ?? 0,
      turn = new Quaternion().setFromEuler(new Euler(0, i.rotY, 0));
    // A feeding ring is held by the glass. An ornament on the surface drifts free of it.
    if (type === "surface" && i.kind === "decor") return this.afloat(i, size, mount, out);
    if (type === "rim-rest" || type === "suspended") {
      const wide = type === "rim-rest";
      return out.compose(
        new Vector3(wide ? 0 : i.x, wide ? H - rim : H + (mount.aboveRim ?? 0.28), 0),
        turn,
        new Vector3(wide ? L / 0.45 : 1, 1, wide ? W / 0.225 : 1),
      );
    }
    const nx = Math.sin(i.rotY),
      nz = Math.cos(i.rotY),
      // Its back faces the glass on the left or right instead of the one behind.
      sideways = Math.abs(nx) > Math.abs(nz),
      facing = (sideways ? nx : nz) < 0 ? -1 : 1,
      [deep, wide] = sideways ? [L, W] : [W, L],
      clampTo = (v: number, limit: number) => {
        const l = Math.max(0, limit);
        return Math.min(l, Math.max(-l, v));
      };
    const bedAt = (scale: number): [number, number, number] => {
      const along = clampTo(sideways ? i.z : i.x, wide - 0.004 - (size[0] * scale) / 2);
      let depth = -facing * (deep + mount.anchor[2] * scale);
      if (type === "substrate") {
        const back = deep + (mount.wallZ ?? -size[2] / 2) * scale,
          front = deep - 0.006 - (size[2] * scale) / 2,
          own = (sideways ? i.x : i.z) * facing;
        depth = facing * Math.min(front, Math.max(-back, own));
      }
      const [x, z] = sideways ? [depth, along] : [along, depth];
      return [x, z, this.floor(clampTo(x, L - 0.01), clampTo(z, W - 0.01))];
    };
    const bed = bedAt(i.scale)[2],
      room =
        type === "rim-hang"
          ? (H - bed - 0.015) / rim
          : type === "surface"
            ? Infinity
            : (water - bed) / (size[1] * 1.04),
      scale = Math.min(i.scale, room, this.mostOf(i, this.entry(i))),
      [x, z, floor] = bedAt(scale);
    const y =
      type === "rim-hang"
        ? H - rim * scale
        : type === "surface"
          ? water - (mount.waterY ?? 0) * scale
          : type === "substrate"
            ? floor
            : Math.max(
                floor + 0.004,
                // A leaf on a suction cup hangs a little below the surface, wherever the rim is.
                type === "glass" ? water - (mount.waterY ?? 0) * scale : H - rim * scale,
              );
    return out.compose(new Vector3(x, y, z), turn, new Vector3(scale, scale, scale));
  }

  /** How much further up and back a cable has to reach than it was made for, in the item's own scale. Null when it cannot. */
  private slack(i: PlacedItem, m: Matrix4): [number, number] | null {
    const mount = this.entry(i)?.mount;
    if (!mount?.rimY || mount.type === "rim-hang") return [0, 0];
    const { x: L, z: W, w: H } = this.shared.uTank.value,
      e = m.elements,
      scale = Math.hypot(e[0], e[1], e[2]) || 1,
      up = (H - e[13]) / scale - mount.rimY,
      nx = Math.sin(i.rotY),
      nz = Math.cos(i.rotY),
      sideways = Math.abs(nx) > Math.abs(nz),
      facing = (sideways ? nx : nz) < 0 ? -1 : 1,
      wall = -((sideways ? L : W) + (sideways ? e[12] : e[14]) * facing) / scale;
    if (up < -0.12) return null;
    return [up, mount.type === "substrate" ? wall - (mount.wallZ ?? wall) : 0];
  }

  private perches = new Map<string, number>();
  private down = new Raycaster();

  /** Ferns, anubias and moss sit on the stone or wood below them, or on the bed when there is none. */
  private settle(i: PlacedItem) {
    const kind = this.entry(i)?.kind;
    if (kind !== "epiphyte" && kind !== "moss") return;
    const at = this.matrixOf(i).elements,
      bed = this.floor(at[12], at[14]);
    const under = (from: number): number | null => {
      this.down.set(new Vector3(at[12], bed + from, at[14]), DOWN);
      const p = this.meet(this.down, i.id, true);
      return p && p.y > bed ? p.y - bed : null;
    };
    const near = under(i.y + 0.03);
    if (near !== null && Math.abs(near - i.y) < 0.03) {
      // Deeper is how it was set. Higher would leave it in the water above a stone that has sunk in a little.
      if (i.y > near) this.perches.set(i.id, near - 0.004);
      return;
    }
    this.perches.set(i.id, Math.max(0, (under(0.6) ?? 0.004) - 0.004));
  }

  private box = new Box3();

  private fill(batches: [string, Batch][]) {
    const m = new Matrix4();
    for (const [key, b] of batches) {
      if (b.items.length > b.capacity) {
        const cap = Math.ceil(b.items.length * 1.6);
        const [kind, rest] = [key.slice(0, key.indexOf("/")), key.slice(key.indexOf("/") + 1)];
        const full = b.parts;
        for (const p of full) {
          this.group.remove(p.mesh);
          this.parts.splice(this.parts.indexOf(p.aqua), 1);
        }
        // Their programs go with the last material that uses them, so the larger ones have to be drawn first.
        setTimeout(() => {
          for (const p of full) {
            p.mesh.geometry.dispose();
            p.mesh.dispose();
            p.aqua.main.dispose();
            p.aqua.shadow?.dispose();
          }
        }, 1000);
        const items = b.items;
        const grown = this.batch(kind as PlacedItem["kind"], rest.split("#")[0], b.sources, cap);
        b.parts = grown.parts;
        b.capacity = cap;
        b.items = items;
      }
      const line = this.shared.uTank.value.y - 0.01;
      for (const p of b.parts) {
        const g = p.mesh.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        p.mesh.count = b.items.length;
        p.tall = false;
        b.items.forEach((i, n) => {
          this.placeOf(i, m);
          if (p.lift) {
            const slack = this.slack(i, m);
            p.lift.setXY(n, slack?.[0] ?? 0, slack?.[1] ?? 0);
            if (!slack) m.makeScale(0, 0, 0);
          }
          p.mesh.setMatrixAt(n, m);
          p.pick.setXYZ(n, i.id === this.selected ? this.glow : 0, 0, 0);
          // Rooted plants bend over at the surface, so of the plants only floating ones stand out.
          p.tall ||=
            i.kind === "plant"
              ? this.entry(i)?.kind === "floating"
              : this.box.copy(g.boundingBox!).applyMatrix4(m).max.y > line;
        });
        p.out = p.tall;
        p.mesh.instanceMatrix.needsUpdate = true;
        p.pick.needsUpdate = true;
        if (p.lift) p.lift.needsUpdate = true;
        p.mesh.boundingSphere = null;
      }
    }
  }

  /** Puts every item in place. Water, fish and camera are told only when the change is final, because that takes longer. */
  layout(world = true) {
    for (const b of this.batches.values()) b.items = [];
    this.seats.clear();
    for (const i of [...this.items, ...this.leaving.map((l) => l.item)]) {
      const key = `${i.kind}/${i.asset}`;
      const variants = [...this.batches.keys()].filter((k) => k.startsWith(`${key}#`));
      if (!variants.length) continue;
      const batch = this.batches.get(variants[i.seed % variants.length])!;
      this.seats.set(i.id, { batch, n: batch.items.length });
      batch.items.push(i);
    }
    this.perches.clear();
    const all = [...this.batches];
    const planted = all.filter(([, b]) => b.items[0]?.kind === "plant");
    this.fill(all.filter(([, b]) => b.items[0]?.kind !== "plant"));
    for (const [, b] of planted) for (const i of b.items) this.settle(i);
    this.fill(planted);
    this.pose();
    if (world) this.onChange();
  }

  /** Where each item is among the drawn copies of its model. */
  private seats = new Map<string, { batch: Batch; n: number }>();
  /** The place of an item in the design, or for one that has left the design the place it had. */
  private placeOf(i: PlacedItem, out: Matrix4): Matrix4 {
    const gone = this.leaving.find((l) => l.item === i);
    return gone ? out.copy(gone.from) : this.matrixOf(i, out);
  }

  private posed = new Matrix4();
  /** Draws what is under way where it is now. With `home` it is drawn in its place in the design instead. */
  pose(home = false) {
    if (!this.journeys.size) return;
    const m = this.posed,
      touched = new Set<Batch>();
    for (const [id, j] of this.journeys) {
      const seat = this.seats.get(id);
      if (!seat) continue;
      const { batch, n } = seat;
      if (!touched.has(batch)) for (const p of batch.parts) p.out = p.tall;
      touched.add(batch);
      this.placeOf(batch.items[n], m);
      if (!home) shift(m, j);
      const dry = !home && j.phase !== "wait" && j.body.stuff !== "float";
      for (const p of batch.parts) {
        p.mesh.setMatrixAt(n, m);
        // Leaves lie down on the water while the foot goes under, not all at once.
        const air = dry ? 1 + Math.min(0, j.foot + j.y) / Math.max(0.05, j.body.height * 0.8) : 0;
        if (batch.items[n].kind === "plant")
          p.pick.setY(n, j.phase === "bed" || j.phase === "held" ? 0 : Math.max(0, air));
        p.pick.setZ(
          n,
          home || j.phase === "held"
            ? 0
            : this.veil * (j.phase === "bed" ? Math.min(1, Math.abs(j.y) / 0.004) : 1),
        );
        p.out ||=
          !home &&
          j.phase !== "wait" &&
          j.phase !== "bed" &&
          j.foot + j.y + j.body.height * 1.1 > -0.01;
      }
    }
    for (const b of touched)
      for (const p of b.parts) {
        p.mesh.instanceMatrix.needsUpdate = true;
        p.mesh.boundingSphere = null;
        p.pick.needsUpdate = true;
      }
  }

  pick(ray: Raycaster): { item: PlacedItem; distance: number } | null {
    let best: { item: PlacedItem; distance: number } | null = null;
    for (const b of this.batches.values())
      for (const p of b.parts) {
        if (!p.mesh.count) continue;
        const hit = cast(ray, p.mesh, (n) => this.leaving.some((l) => l.item === b.items[n]));
        if (hit && (!best || hit.distance < best.distance))
          best = { item: b.items[hit.n], distance: hit.distance };
      }
    return best;
  }

  /** Point on stone or wood under the pointer, for plants that grow on things. */
  surfaceUnder(ray: Raycaster, skip: string): Vector3 | null {
    // A stone that is still falling will not be there when the plant is.
    this.pose(true);
    const point = this.meet(ray, skip, false);
    this.pose();
    return point;
  }

  /** The same for stone and wood as they are drawn right now. */
  private meet(ray: Raycaster, skip: string, coarse: boolean): Vector3 | null {
    let best: Hit | null = null;
    for (const b of this.batches.values())
      for (const p of b.parts) {
        const [first] = b.items;
        if (!p.mesh.count || !first || first.kind === "plant" || first.kind === "equipment")
          continue;
        // Nothing grows on what floats or hangs over the bed.
        if (this.entry(first)?.mount) continue;
        if (p.detail === (coarse ? "near" : "far")) continue;
        const hit = cast(ray, p.mesh, (n) => {
          const item = b.items[n];
          return !item || item.id === skip || this.leaving.some((l) => l.item === item);
        });
        if (hit && (!best || hit.distance < best.distance)) best = hit;
      }
    return best?.point ?? null;
  }

  /** Shows the selected item as such, a little or in full. */
  light(glow: number) {
    this.glow = glow;
    const seat = this.selected ? this.seats.get(this.selected) : undefined;
    for (const p of seat?.batch.parts ?? []) {
      p.pick.setX(seat!.n, glow);
      p.pick.needsUpdate = true;
    }
  }

  /** Falling, but not merely held for a moment. */
  onItsWay(id: string): boolean {
    const j = this.journeys.get(id);
    return isAway(j) && j!.phase !== "held";
  }

  /** On its way, or landed so lately that there is still something to see around it. */
  isSettling(id: string): boolean {
    const j = this.journeys.get(id);
    return this.onItsWay(id) || (j?.phase === "bed" && j.rest < SETTLE);
  }

  /** Where a thing touches the ground, for those that stand on it. */
  footOf(i: PlacedItem): Feet | undefined {
    return this.feet.get(`${i.kind}/${i.asset}`);
  }

  /** Spheres (x, y, z, r) in tank space: solids for fish and water, and planted volumes. */
  volumes(): { solid: Float32Array; plants: Float32Array } {
    const solid: number[] = [],
      plants: number[] = [],
      m = new Matrix4(),
      v = new Vector3();
    for (const i of this.real) {
      if (isAway(this.journeys.get(i.id))) continue;
      const e = this.entry(i);
      this.matrixOf(i, m);
      if (i.kind === "plant") {
        const h = (e?.height ?? 0.15) * i.scale,
          r = Math.max(0.03, ((e?.spread ?? 0.12) * i.scale) / 2);
        for (let y = r * 0.6; y < h; y += r * 1.3) {
          v.set(0, y / i.scale, 0).applyMatrix4(m);
          plants.push(v.x, v.y, v.z, r);
        }
      } else if (e) {
        // The lamp and lid rest above the water. Their broad bounds can extend below it.
        if (e.mount?.type === "rim-rest" || e.mount?.type === "suspended") continue;
        const batch = this.seats.get(i.id)?.batch;
        const spheres = batch ? collisionSpheres(e, batch.sources) : (e.colliders ?? []);
        // Mounted equipment shrinks to fit a shallow tank.
        const scale = m.getMaxScaleOnAxis();
        for (const c of spheres) {
          v.set(c[0], c[1], c[2]).applyMatrix4(m);
          solid.push(v.x, v.y, v.z, c[3] * scale);
        }
      }
    }
    return { solid: new Float32Array(solid), plants: new Float32Array(plants) };
  }

  /** World position and direction of a named port, such as a filter outflow. */
  ports(name: RegExp): { position: Vector3; direction: Vector3; item: PlacedItem }[] {
    const out: { position: Vector3; direction: Vector3; item: PlacedItem }[] = [],
      m = new Matrix4();
    for (const i of this.real)
      for (const p of this.entry(i)?.ports ?? [])
        if (name.test(p.name) && !this.onItsWay(i.id)) {
          this.matrixOf(i, m);
          out.push({
            position: new Vector3(...p.position).applyMatrix4(m),
            direction: new Vector3(...(p.direction ?? [0, 1, 0])).transformDirection(m),
            item: i,
          });
        }
    return out;
  }
}
