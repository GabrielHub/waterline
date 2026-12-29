import {
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MultiplyBlending,
  PlaneGeometry,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { meshes, type Library } from "./library";
import { solidTexture, type Shared } from "../gl/shared";
import { STAND_HEIGHT } from "./stand";
import type { SceneSpec } from "../../domain/types";

export interface RoomInfo {
  id: string;
  name: string;
  description: string;
  sunDirection?: [number, number, number];
  keyColour?: string;
  standSuggestion?: string;
}

const black = solidTexture(0, 0, 0);
/** Light on walls is soft and the room is out of focus. Twice this would take four times the memory. */
const LIGHT_SIDE = 2048;

/** A room with baked light. Three light maps (day, evening, tank glow) are mixed live, so switching the lamp changes the walls. */
export class Room {
  readonly group = new Group();
  /** Strength and white balance of the baked day and evening light. */
  readonly day = { value: new Color(0, 0, 0) };
  readonly evening = { value: new Color(1, 1, 1) };
  readonly glow = { value: new Color(0, 0, 0) };
  /** Depth below the tank to which furniture gives way to the stand, m. */
  private readonly base = { value: 0 };
  /** Things nearer to the eye than this fade away, m. */
  readonly near = { value: 0 };
  envDay: Texture | null = null;
  envEvening: Texture | null = null;
  info: RoomInfo | null = null;
  private mats: Material[] = [];

  private lib: Library;
  private shared: Shared;

  constructor(lib: Library, shared: Shared) {
    this.lib = lib;
    this.shared = shared;
  }

  /** Furniture stays closed under an open stand, where it can be seen. A closed stand hides what it stands in. */
  setStand(style: SceneSpec["stand"]["style"]) {
    this.base.value = style === "frame" ? 0.03 : STAND_HEIGHT;
  }

  /** The room that was there stays until `prepare` is done with the new one. */
  async load(
    id: string,
    prepare: (things: Mesh[], pictures: Texture[]) => Promise<void>,
  ): Promise<void> {
    const dir = `rooms/${id}`;
    const light = (f: string) =>
      this.lib.texture(`${dir}/${f}`, false, {
        repeat: false,
        turned: false,
        side: 4096,
        most: LIGHT_SIDE,
      });
    const around = (f: string) =>
      this.lib.texture(`${dir}/${f}`, false, { repeat: false, most: LIGHT_SIDE });
    const [model, day, evening, glow, envDay, envEvening, info] = await Promise.all([
      // The room is metres away and out of focus. Its large pictures were a third of the first download.
      this.lib.model(dir, "room", true),
      light("day.webp"),
      light("evening.webp"),
      light("glow.webp"),
      around("env-day.webp"),
      around("env-evening.webp"),
      fetch(`${import.meta.env.BASE_URL}assets/${dir}/room.json`)
        .then((r) => (r.ok ? (r.json() as Promise<RoomInfo>) : null))
        .catch(() => null),
    ]);
    const next: Mesh[] = [],
      mats: Material[] = [];
    for (const src of model ? meshes(model) : []) {
      const base = (
        Array.isArray(src.material) ? src.material[0] : src.material
      ) as MeshStandardMaterial;
      let mat: MeshStandardMaterial;
      if (base.name.startsWith("mat:")) {
        mat = await this.lib.surface(base.name.slice(4).replace(/\.\d+$/, ""), [1, 1], true, true);
        // roomlib exports glTF V = 1 - metres. Undo that before tiling the shared
        // bottom-up maps, leaving the baked atlas and embedded glTF materials alone.
        for (const map of [mat.map, mat.normalMap, mat.roughnessMap]) {
          if (!map) continue;
          map.offset.y = map.repeat.y;
          map.repeat.y *= -1;
        }
        mat.side = base.side;
      } else mat = base.clone();
      const geometry = src.geometry as BufferGeometry;
      const lit = !!geometry.getAttribute("uv1");
      // The library files vertex colours under the name the animals use. In a room they are plain tints,
      // for example the leather of each book, and a missing colour attribute renders black.
      const tint = geometry.getAttribute("aData");
      if (tint) geometry.setAttribute("color", tint);
      mat.vertexColors = !!tint;
      mat.onBeforeCompile = (s) => {
        s.uniforms.tDay = { value: day ?? black };
        s.uniforms.tEve = { value: evening ?? black };
        s.uniforms.tGlow = { value: glow ?? black };
        s.uniforms.uDay = this.day;
        s.uniforms.uEve = this.evening;
        s.uniforms.uGlow = this.glow;
        s.uniforms.uTank = this.shared.uTank;
        s.uniforms.uBase = this.base;
        s.uniforms.uNear = this.near;
        s.vertexShader = s.vertexShader
          .replace(
            "#include <common>",
            `#include <common>\n${lit ? "attribute vec2 uv1;" : ""}\nvarying vec2 vLm; varying vec3 vRoom;`,
          )
          .replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>\nvLm = ${lit ? "uv1" : "vec2(0.)"};\nvRoom = (modelMatrix * vec4(position, 1.)).xyz;`,
          );
        s.fragmentShader = s.fragmentShader
          .replace(
            "#include <common>",
            /* glsl */ `#include <common>
varying vec2 vLm; varying vec3 vRoom; uniform sampler2D tDay; uniform sampler2D tEve; uniform sampler2D tGlow; uniform vec3 uDay; uniform vec3 uEve; uniform vec3 uGlow; uniform vec4 uTank; uniform float uBase; uniform float uNear;
vec3 aqDec(vec3 c){ return pow(c, vec3(2.2)) * 8.; }
/** A palm leaf or a chair between the eye and the tank on its stand, or where these stand. Through an open stand the furniture along the wall stays in sight. */
bool aqInTheWay(){
  float base = vRoom.z > 1. - uTank.z ? ${STAND_HEIGHT.toFixed(3)} : uBase;
  vec3 low = vec3(-uTank.x, -base, -uTank.z) - .004, high = uTank.xwz + .004, dir = vRoom - cameraPosition;
  vec3 a = (low - cameraPosition) / dir, b = (high - cameraPosition) / dir, near = min(a, b), far = max(a, b);
  float leaves = min(far.x, min(far.y, far.z));
  return leaves > 1. && leaves > max(near.x, max(near.y, near.z));
}
/** Grains of what stands right in front of the eye, more of them the nearer it is. The floor and its rugs stay. */
bool aqTooNear(){
  vec3 face = cross(dFdx(vRoom), dFdy(vRoom));
  if (vRoom.y < -${(STAND_HEIGHT - 0.01).toFixed(3)} && abs(face.y) > .5 * length(face)) return false;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  return grain > smoothstep(.9, 1., distance(vRoom, cameraPosition) / max(uNear, .001));
}
/** The inside of a sofa or chair that is cut open: hardly any light of any hour reaches it. */
bool aqHollow(vec3 light){
  if (vRoom.y > 0. || vRoom.y < -${(STAND_HEIGHT - 0.01).toFixed(3)} || vRoom.z < .5 - uTank.z) return false;
  return max(light.r, max(light.g, light.b)) < .14 && distance(vRoom, cameraPosition) < 3. * uNear;
}`,
          )
          .replace(
            "#include <clipping_planes_fragment>",
            "#include <clipping_planes_fragment>\nif (aqInTheWay() || aqTooNear()) discard;",
          )
          .replace(
            "#include <lights_fragment_maps>",
            `${lit ? "vec3 aqD = texture2D(tDay, vLm).rgb, aqE = texture2D(tEve, vLm).rgb, aqG = texture2D(tGlow, vLm).rgb;\nif (aqHollow(aqD + aqE + aqG)) discard;\nvec3 aqBaked = aqDec(aqD) * uDay + aqDec(aqE) * uEve + aqDec(aqG) * uGlow;\nirradiance += aqBaked;" : "irradiance += .25 * (uDay + uEve);"}
            #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
            float aqOcc = ${lit ? "clamp(dot(aqBaked, vec3(.333)) * 2.2 / max(uDay.g + uEve.g, .02), .04, 1.)" : "1."};
            radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * aqOcc;
            #ifdef USE_CLEARCOAT
            clearcoatRadiance += getIBLRadiance(geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness) * aqOcc;
            #endif
            #endif`,
          );
      };
      mat.customProgramCacheKey = () => `room:${lit}`;
      const m = new Mesh(src.geometry, mat);
      m.matrixAutoUpdate = false;
      mats.push(mat);
      next.push(m);
    }
    await prepare(
      next,
      [day, evening, glow].filter((t) => t !== null),
    );
    this.envDay = envDay;
    this.envEvening = envEvening;
    this.info = info;
    this.group.clear();
    for (const m of this.mats) m.dispose();
    this.mats = mats;
    if (next.length) this.group.add(...next);
  }
}

/** Soft dark patch that seats the stand on the floor and against the wall. */
export function contactShadow(w: number, d: number, strength = 0.75): Mesh {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 128, 128);
  g.filter = "blur(11px)";
  g.fillStyle = `rgba(0,0,0,${strength})`;
  g.fillRect(28, 28, 72, 72);
  const m = new Mesh(
    new PlaneGeometry(w * 1.78, d * 1.78),
    new MeshBasicMaterial({
      map: new CanvasTexture(c),
      blending: MultiplyBlending,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}
