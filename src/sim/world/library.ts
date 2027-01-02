import {
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshPhysicalMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  Vector2,
  type BufferGeometry,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface MaterialEntry {
  id: string;
  name: string;
  category: string;
  metersPerTile: number;
  normalScale: number;
  clearcoat: number;
  swatch: string;
}
/**
 * How a piece is held: on the rim, by suction cups, on the bed or on the water. The cups of equipment are measured from
 * the rim ("suction"), that of an ornament from the surface ("glass").
 */
export interface Mount {
  type:
    | "rim-hang"
    | "rim-rest"
    | "suction"
    | "glass"
    | "magnet"
    | "substrate"
    | "surface"
    | "suspended"
    | "hand";
  /** The point that touches the glass, in the item's own space. Its back faces -Z. */
  anchor: [number, number, number];
  /** Height of the tank rim that the model and its cable were made for. */
  rimY?: number;
  /** Distance of the glass behind an item that stands on the bed, for its hose. */
  wallZ?: number;
  waterY?: number;
  aboveRim?: number;
}
export interface ObjectEntry {
  id: string;
  name?: string;
  category?: string;
  size?: [number, number, number];
  height?: number;
  spread?: number;
  kind?: string;
  colliders?: [number, number, number, number][];
  /** Where water, air or heat leaves the item, in its own space. */
  ports?: {
    name: string;
    position: [number, number, number];
    direction?: [number, number, number];
  }[];
  mount?: Mount;
  affectsWater?: string;
  covers?: string[];
  aspect?: number;
  bodyHeight?: number;
  bodyWidth?: number;
  eye?: [number, number, number];
}
export type Folder = "fish" | "critters" | "plants" | "hardscape" | "decor" | "equipment";

const BASE = `${import.meta.env.BASE_URL}assets/`;
/** After this pause a file that could not be loaded is asked for again when something needs it. */
const FORGET = 10_000;
/** Longest side of the pictures that scripts/lite-assets.py writes to assets/lite. */
const LITE_SIDE = 1024;

/** Two more tries with a growing pause, so one dropped request does not leave a hole in the scene. */
async function again<T>(load: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++)
    try {
      return await load();
    } catch (e) {
      if (i === 2) throw e;
      await new Promise((r) => setTimeout(r, 400 * 3 ** i));
    }
}
const json = <T>(path: string) =>
  again(async () => {
    const r = await fetch(BASE + path);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return (await r.json()) as T;
  });

/** As it is in the file: the pictures hold plain numbers, and their colours are already right. */
const AS_IS = { premultiplyAlpha: "none", colorSpaceConversion: "none" } as const;

/** Scales a texture down before it reaches the graphics card. */
async function shrink(t: Texture | null | undefined, max: number) {
  const i = t?.image as ImageBitmap | HTMLImageElement | undefined;
  if (!t || !i) return;
  const k = max / Math.max(i.width, i.height);
  if (!(k < 1)) return;
  const small = await createImageBitmap(i, {
    resizeWidth: Math.max(1, Math.round(i.width * k)),
    resizeHeight: Math.max(1, Math.round(i.height * k)),
    resizeQuality: "high",
    ...AS_IS,
    ...(t.flipY ? { imageOrientation: "flipY" as const } : {}),
  });
  if ("close" in i) i.close();
  t.image = small;
  t.flipY = false;
  t.needsUpdate = true;
}

/** Loads and caches everything under public/assets. Missing files resolve to null so a scene never fails to open. */
export class Library {
  // The build packs the shapes in the models (scripts/pack-models.ts).
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private textures = new Map<string, Promise<Texture | null>>();
  private models = new Map<string, Promise<Group | null>>();
  private indexes = new Map<string, Promise<Map<string, ObjectEntry>>>();
  private mats = new Map<string, Promise<Map<string, MaterialEntry>>>();
  private light: Promise<ReadonlySet<string>> | null = null;
  private pending = 0;
  private done = 0;
  onProgress: (loaded: number, total: number, label: string) => void = () => {};
  /** Files that could not be loaded, each with what makes the library ask for it again. */
  private lost = new Map<string, () => void>();
  onLost: (count: number) => void = () => {};
  get missing(): number {
    return this.lost.size;
  }
  anisotropy = 8;
  /** Longest texture side for this machine. */
  maxTexture = 4096;

  /** Address of a file. Machines that would only shrink the pictures, and things far away, get a copy with small ones. */
  private async url(path: string, far: boolean): Promise<string> {
    if (this.maxTexture > LITE_SIDE && !far) return BASE + path;
    this.light ??= json<string[]>("lite/index.json")
      .catch(() => [])
      .then((names) => new Set(names));
    return `${BASE}${(await this.light).has(path) ? "lite/" : ""}${path}`;
  }

  /** Keeps a file for whoever needs it next. One that did not come is forgotten after a pause, or by `retry`. */
  private keep<T>(
    store: Map<string, Promise<T>>,
    key: string,
    file: Promise<T>,
    came: (x: T) => boolean,
  ): Promise<T> {
    store.set(key, file);
    void file.then((x) => {
      if (came(x)) {
        if (this.lost.delete(key)) this.onLost(this.lost.size);
        return;
      }
      const forget = () => {
        if (store.get(key) === file) store.delete(key);
      };
      this.lost.set(key, forget);
      this.onLost(this.lost.size);
      setTimeout(forget, FORGET);
    });
    return file;
  }

  /** Whatever could not be loaded is asked for again at the next need, without the usual pause. */
  retry() {
    for (const forget of this.lost.values()) forget();
    this.lost.clear();
    this.onLost(0);
  }

  private async track<T>(label: string, p: Promise<T>): Promise<T | null> {
    this.pending++;
    this.onProgress(this.done, this.pending, label);
    try {
      return await p;
    } catch {
      return null;
    } finally {
      this.done++;
      this.onProgress(this.done, this.pending, label);
    }
  }

  /** The picture is decoded off the main thread, where a large one would hold up everything that moves. */
  private async picture(address: string, turned: boolean, side: number, most: number) {
    const r = await fetch(address);
    if (!r.ok) throw new Error(`${address}: ${r.status}`);
    const own = address.startsWith(`${BASE}lite/`) ? Math.min(side, LITE_SIDE) : side;
    const image = await createImageBitmap(await r.blob(), {
      ...AS_IS,
      imageOrientation: turned ? "flipY" : "from-image",
      // Said here it happens while decoding. A finished picture is scaled on the main thread.
      ...(own > most ? { resizeWidth: most, resizeQuality: "high" as const } : {}),
    });
    const t = new Texture(image);
    t.flipY = false;
    return t;
  }

  /**
   * `turned` pictures begin at the bottom, as three.js counts. The light maps of the rooms begin at the top. `side` is
   * the width of the file, `most` the width it may have on the graphics card.
   */
  texture(
    path: string,
    srgb: boolean,
    { repeat = true, far = false, turned = true, side = 1024, most = this.maxTexture } = {},
  ): Promise<Texture | null> {
    const key = `${path}|${srgb}|${far}`;
    return (
      this.textures.get(key) ??
      this.keep(
        this.textures,
        key,
        this.track(
          path,
          again(async () => this.picture(await this.url(path, far), turned, side, most)).then(
            (x) => {
              x.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
              if (repeat) x.wrapS = x.wrapT = RepeatWrapping;
              x.anisotropy = this.anisotropy;
              x.minFilter = LinearMipmapLinearFilter;
              x.needsUpdate = true;
              return x;
            },
          ),
        ),
        (x) => x !== null,
      )
    );
  }

  private list<T extends { id: string }>(folder: string): Promise<Map<string, T>> {
    return json<T[]>(`${folder}/index.json`)
      .catch(() => [])
      .then((a) => new Map(a.map((e) => [e.id, e])));
  }

  index(folder: Folder): Promise<Map<string, ObjectEntry>> {
    return (
      this.indexes.get(folder) ??
      this.keep(this.indexes, folder, this.list<ObjectEntry>(folder), (x) => x.size > 0)
    );
  }

  materials(): Promise<Map<string, MaterialEntry>> {
    const key = "materials";
    return (
      this.mats.get(key) ??
      this.keep(this.mats, key, this.list<MaterialEntry>(key), (x) => x.size > 0)
    );
  }

  /**
   * GLB scene with animation data moved from the vertex colour to `aData`, so it does not tint the surface.
   * `far` is for things that are never seen up close.
   */
  model(folder: string, id: string, far = false): Promise<Group | null> {
    const key = `${folder}/${id}`;
    return (
      this.models.get(key) ??
      this.keep(
        this.models,
        key,
        this.track(
          id,
          again(async () => this.gltf.loadAsync(await this.url(`${key}.glb`, far))).then(
            async (g) => {
              const maps = new Set<Texture | null>();
              for (const o of meshes(g.scene))
                for (const x of (Array.isArray(o.material)
                  ? o.material
                  : [o.material]) as MeshStandardMaterial[])
                  for (const t of [x.map, x.normalMap, x.roughnessMap, x.metalnessMap, x.aoMap])
                    maps.add(t);
              await Promise.all([...maps].map((t) => shrink(t, this.maxTexture)));
              g.scene.updateMatrixWorld(true);
              g.scene.traverse((o) => {
                if (!(o instanceof Mesh)) return;
                const geo = o.geometry as BufferGeometry;
                geo.applyMatrix4(o.matrixWorld);
                const c = geo.getAttribute("color");
                if (c) {
                  geo.setAttribute("aData", c);
                  geo.deleteAttribute("color");
                }
              });
              return g.scene;
            },
          ),
        ),
        (x) => x !== null,
      )
    );
  }

  /** Tiling surface material by id. `repeat` is in tiles per UV unit, `far` as for models. */
  async surface(
    id: string,
    repeat: [number, number] = [1, 1],
    tilesPerMetre = false,
    far = false,
  ): Promise<MeshPhysicalMaterial> {
    const e = (await this.materials()).get(id);
    const [map, normal, orm] = e
      ? await Promise.all([
          this.texture(`materials/${id}/albedo.webp`, true, { far }),
          this.texture(`materials/${id}/normal.webp`, false, { far }),
          this.texture(`materials/${id}/orm.webp`, false, { far }),
        ])
      : [null, null, null];
    const k = tilesPerMetre && e ? 1 / e.metersPerTile : 1;
    const tiled = (t: Texture | null) => {
      if (!t) return null;
      const c = t.clone();
      c.repeat.set(repeat[0] * k, repeat[1] * k);
      c.needsUpdate = true;
      return c;
    };
    const packed = tiled(orm);
    const m = new MeshPhysicalMaterial({
      map: tiled(map),
      normalMap: tiled(normal),
      roughnessMap: packed,
      metalnessMap: packed,
      aoMap: packed,
      roughness: 1,
      metalness: packed ? 1 : 0,
      color: e ? 0xffffff : 0x8a7a66,
      clearcoat: e?.clearcoat ?? 0,
      clearcoatRoughness: 0.12,
    });
    if (!e) m.roughness = 0.6;
    const s = e?.normalScale ?? 1;
    m.normalScale = new Vector2(s, s);
    m.name = `mat:${id}`;
    return m;
  }
}

export const meshes = (root: Object3D): Mesh[] => {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) out.push(o);
  });
  return out;
};
