// Packs the shapes inside GLB files (EXT_meshopt_compression). The build runs it on its own copy of the
// models, so the files in public/assets stay as Blender wrote them.
//   node scripts/pack-models.ts <folder>   packs every .glb below the folder, in place
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { MeshoptEncoder } from "meshoptimizer";

const EXT = "EXT_meshopt_compression";
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 } as const;
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as const;

interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: keyof typeof BYTES;
  type: keyof typeof PARTS;
  count: number;
}
interface View {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
  target?: number;
  extensions?: Record<string, unknown>;
}
interface Gltf {
  accessors?: Accessor[];
  bufferViews?: View[];
  buffers: { byteLength: number; extensions?: Record<string, unknown> }[];
  images?: { bufferView?: number }[];
  meshes?: {
    primitives: { attributes: Record<string, number>; indices?: number; mode?: number }[];
  }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

const pad = (n: number, to = 4) => Math.ceil(n / to) * to;

/** Values of an accessor, packed tightly, each vertex padded to a multiple of 4 bytes. */
function unpack(g: Gltf, bin: Uint8Array, a: Accessor): { data: Uint8Array; stride: number } {
  const v = g.bufferViews![a.bufferView!];
  const size = BYTES[a.componentType] * PARTS[a.type];
  const from = v.byteStride ?? size;
  const stride = a.type === "SCALAR" ? size : pad(size);
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const data = new Uint8Array(a.count * stride);
  for (let i = 0; i < a.count; i++)
    data.set(bin.subarray(start + i * from, start + i * from + size), i * stride);
  return { data, stride };
}

/** Null when a file has nothing to gain or uses a feature this does not handle. */
export function pack(file: Uint8Array): Uint8Array | null {
  const head = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (head.getUint32(0, true) !== 0x46546c67) return null;
  const length = head.getUint32(12, true);
  const g = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + length))) as Gltf;
  if (g.extensionsUsed?.includes(EXT) || g.buffers.length !== 1) return null;
  const bin = file.subarray(28 + length);
  const accessors = g.accessors ?? [];
  const primitives = (g.meshes ?? []).flatMap((m) => m.primitives);
  if (primitives.some((p) => (p.mode ?? 4) !== 4 || p.indices === undefined)) return null;
  const uses = new Map<number, number>();
  for (const p of primitives)
    for (const a of [...Object.values(p.attributes), p.indices!])
      uses.set(a, (uses.get(a) ?? 0) + 1);

  const views: View[] = [];
  const chunks: Uint8Array[] = [];
  let packed = 0;
  let plain = 0;
  const store = (bytes: Uint8Array): number => {
    const at = packed;
    const full = new Uint8Array(pad(bytes.length));
    full.set(bytes);
    chunks.push(full);
    packed += full.length;
    return at;
  };
  const add = (
    data: Uint8Array,
    count: number,
    stride: number,
    mode: "ATTRIBUTES" | "TRIANGLES",
    filter?: string,
  ): number => {
    const small = MeshoptEncoder.encodeGltfBuffer(data, count, stride, mode);
    views.push({
      buffer: 1,
      byteOffset: plain,
      byteLength: count * stride,
      ...(mode === "ATTRIBUTES" ? { byteStride: stride, target: 34962 } : { target: 34963 }),
      extensions: {
        [EXT]: {
          buffer: 0,
          byteOffset: store(small),
          byteLength: small.length,
          byteStride: stride,
          count,
          mode,
          ...(filter ? { filter } : {}),
        },
      },
    });
    plain += pad(count * stride);
    return views.length - 1;
  };

  const seen = new Set<number>();
  for (const p of primitives) {
    const ids = Object.values(p.attributes);
    const index = accessors[p.indices!];
    const raw = unpack(g, bin, index).data;
    const size = BYTES[index.componentType];
    const read = new DataView(raw.buffer);
    let triangles = Uint32Array.from({ length: index.count }, (_, i) =>
      size === 4
        ? read.getUint32(i * 4, true)
        : size === 2
          ? read.getUint16(i * 2, true)
          : read.getUint8(i),
    );
    // Vertices in the order the triangles need them pack best. Shared ones have to stay where they are.
    const own = [...ids, p.indices!].every((a) => uses.get(a) === 1);
    let order: Uint32Array | null = null;
    let count = accessors[ids[0]].count;
    if (own) {
      const [remap, unique] = MeshoptEncoder.reorderMesh(triangles, true, true);
      order = remap;
      count = unique;
    } else triangles = triangles.slice();
    if (!seen.has(p.indices!)) {
      seen.add(p.indices!);
      const wide = count > 65535;
      const out = wide ? triangles : Uint16Array.from(triangles);
      index.componentType = wide ? 5125 : 5123;
      index.bufferView = add(new Uint8Array(out.buffer), index.count, wide ? 4 : 2, "TRIANGLES");
      delete index.byteOffset;
    }
    for (const [name, id] of Object.entries(p.attributes)) {
      if (seen.has(id)) continue;
      seen.add(id);
      const a = accessors[id];
      const { data, stride } = unpack(g, bin, a);
      let sorted = data;
      if (order) {
        sorted = new Uint8Array(count * stride);
        for (let i = 0; i < order.length; i++)
          if (order[i] !== 0xffffffff)
            sorted.set(data.subarray(i * stride, (i + 1) * stride), order[i] * stride);
        a.count = count;
      }
      const real = a.componentType === 5126;
      // 15 bits place a point to a tenth of a millimetre in a room, and far finer in a fish.
      const bits = name.startsWith("COLOR") ? 12 : 15;
      const mode = name === "POSITION" ? "SharedVector" : "Separate";
      const bytes = real
        ? MeshoptEncoder.encodeFilterExp(
            new Float32Array(sorted.buffer),
            a.count,
            stride,
            bits,
            mode,
          )
        : sorted;
      a.bufferView = add(bytes, a.count, stride, "ATTRIBUTES", real ? "EXPONENTIAL" : undefined);
      delete a.byteOffset;
    }
  }
  if (accessors.some((_, i) => !seen.has(i))) return null;
  for (const image of g.images ?? []) {
    if (image.bufferView === undefined) continue;
    const v = g.bufferViews![image.bufferView];
    const from = v.byteOffset ?? 0;
    const at = store(bin.subarray(from, from + v.byteLength));
    views.push({ buffer: 0, byteOffset: at, byteLength: v.byteLength });
    image.bufferView = views.length - 1;
  }
  g.bufferViews = views;
  g.buffers = [
    { byteLength: packed },
    { byteLength: plain, extensions: { [EXT]: { fallback: true } } },
  ];
  g.extensionsUsed = [...(g.extensionsUsed ?? []), EXT];
  g.extensionsRequired = [...(g.extensionsRequired ?? []), EXT];

  const text = new TextEncoder().encode(JSON.stringify(g));
  const json = new Uint8Array(pad(text.length)).fill(0x20);
  json.set(text);
  const out = new Uint8Array(28 + json.length + packed);
  const view = new DataView(out.buffer);
  const words = [0x46546c67, 2, out.length, json.length, 0x4e4f534a];
  words.forEach((w, i) => view.setUint32(i * 4, w, true));
  out.set(json, 20);
  view.setUint32(20 + json.length, packed, true);
  view.setUint32(24 + json.length, 0x004e4942, true);
  let at = 28 + json.length;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out.length < file.length ? out : null;
}

/** Packs every model below a folder and reports the bytes before and after. */
export async function packFolder(
  folder: string,
): Promise<{ files: number; from: number; to: number }> {
  await MeshoptEncoder.ready;
  const names = await readdir(folder, { recursive: true });
  let files = 0;
  let from = 0;
  let to = 0;
  for (const name of names.filter((n) => n.endsWith(".glb"))) {
    const path = join(folder, name);
    const before = await readFile(path);
    const after = pack(before);
    from += before.length;
    to += (after ?? before).length;
    if (!after) continue;
    files++;
    await writeFile(path, after);
  }
  return { files, from, to };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { files, from, to } = await packFolder(process.argv[2]);
  console.log(
    `${files} models packed: ${(from / 1e6).toFixed(1)} MB became ${(to / 1e6).toFixed(1)} MB`,
  );
}
