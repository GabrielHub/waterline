import { useCallback, useSyncExternalStore } from "react";
import { arriving, settled } from "../../data/settled";

/** One row of public/assets/<folder>/index.json. Each folder fills the fields that apply to it. */
export interface AssetEntry {
  id: string;
  /** Width over height of the cut-out picture. */
  aspect?: number;
  /** Plants, metres. */
  height?: number;
  spread?: number;
  kind?: string;
  /** Hardscape, decor and equipment: x, y, z in metres. */
  size?: readonly number[];
  category?: string;
  /**
   * Equipment, and ornaments that do not stand on the bed: what holds it, and which height of it belongs at the rim of
   * the tank or on the water, metres. An ornament of type "glass" hangs below the surface by a suction cup, one of type
   * "surface" drifts on it.
   */
  mount?: {
    type: string;
    rimY?: number;
    waterY?: number;
    /** Where the glass touches it, and how far behind it the back glass stands when it is not held by it. */
    anchor?: readonly number[];
    wallZ?: number;
  };
  /** Plants: where the picture leaves the ground, left and right as shares of its width. */
  foot?: readonly number[];
  /** Hardscape and decor: height of the picture at even steps from left to right, as shares of its own. */
  crest?: readonly number[];
  /** Materials: average colour. */
  swatch?: string;
  name?: string;
  /** File name of a catalogue picture in the same folder. */
  thumb?: string;
  /** Hardscape, decor and equipment: what the piece is made of and does, in one or two sentences. */
  materialNote?: string;
  affectsWater?: "raises" | "neutral" | "lowers";
  /** Plants: names this model can stand for, closest first. */
  covers?: readonly string[];
}

const FOLDERS = [
  "fish",
  "critters",
  "plants",
  "hardscape",
  "decor",
  "equipment",
  "materials",
] as const;
export type AssetFolder = (typeof FOLDERS)[number];
type AssetIndex = ReadonlyMap<string, AssetEntry>;

/** Whether the list of a folder is still on its way, here, or could not be fetched. */
export type AssetStatus = "loading" | "ready" | "failed";

const EMPTY: AssetIndex = new Map();
const loaded = new Map<AssetFolder, AssetIndex>();
const status = new Map<AssetFolder, AssetStatus>();
const listeners = new Set<() => void>();

const isEntry = (row: unknown): row is AssetEntry =>
  typeof row === "object" && row !== null && "id" in row && typeof row.id === "string";

async function load(folder: AssetFolder): Promise<void> {
  status.set(folder, "loading");
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}assets/${folder}/index.json`);
    const rows: unknown = response.ok ? await response.json() : null;
    if (Array.isArray(rows))
      loaded.set(folder, new Map(rows.filter(isEntry).map((row) => [row.id, row])));
  } catch {
    // Without the index the figures fall back to drawings, which need nothing from the network.
  }
  status.set(folder, loaded.has(folder) ? "ready" : "failed");
  for (const notify of listeners) notify();
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** Starts the download for whoever shows the folder first, and again after one that failed. */
function follow(folder: AssetFolder, notify: () => void): () => void {
  const now = status.get(folder);
  if (now === undefined || now === "failed") void arriving(load(folder));
  return subscribe(notify);
}

/** Another try for a list that did not load. */
export function fetchAgain(folder: AssetFolder): void {
  void arriving(load(folder));
  for (const notify of listeners) notify();
}

/** What exists in an asset folder. Empty until loaded, and when it cannot be loaded. */
export const assetIndex = (folder: AssetFolder): AssetIndex => loaded.get(folder) ?? EMPTY;

export function useAssetIndex(folder: AssetFolder): AssetIndex {
  return useSyncExternalStore(
    useCallback((notify: () => void) => follow(folder, notify), [folder]),
    () => assetIndex(folder),
  );
}

export function useAssetStatus(folder: AssetFolder): AssetStatus {
  return useSyncExternalStore(
    useCallback((notify: () => void) => follow(folder, notify), [folder]),
    () => status.get(folder) ?? "loading",
  );
}

/** Fetches the lists that the open page did not ask for, so that the next page draws its pictures at once. */
export async function fetchAssetIndexesAhead(): Promise<void> {
  for (const folder of FOLDERS) {
    await settled();
    if (!status.has(folder)) await load(folder);
  }
}

/** A material as a plain surface, 512 px wide: grounds and heaps on a page. See scripts/flat-textures.mjs. */
export const flatUrl = (material: string) =>
  `${import.meta.env.BASE_URL}assets/materials/${material}/flat.webp`;

export const cutoutUrl = (folder: "fish" | "critters", id: string) =>
  `${import.meta.env.BASE_URL}assets/${folder}/${id}.webp`;
