import type { TankDesign } from "../../domain/types";
import { FIRST_PICTURE } from "../../sim/api";
import type { SimEvents } from "../../sim/api";

/** What the visitor is waiting for, in the order a tank is built. */
const FILE_STAGES = ["room", "stand", "ground", "items", "animals"] as const;
type FileStage = (typeof FILE_STAGES)[number];
/** "light" comes once every file is here, while the simulator prepares the first picture. */
export type LoadingStage = FileStage | "light";

export interface LoadingState {
  /** 0..1, never goes back. */
  share: number;
  stage: LoadingStage;
  loaded: number;
  /** Files asked for and not here yet. */
  waiting: Readonly<Record<FileStage, number>>;
  /** The simulator lays the bed last, so once it asks for that, nothing else is still to come. */
  allAsked: boolean;
}

export const loadingStart: LoadingState = {
  share: 0,
  stage: "room",
  loaded: 0,
  waiting: { room: 0, stand: 0, ground: 0, items: 0, animals: 0 },
  allAsked: false,
};

/** Preparing the first picture takes about as long as the files, so these only fill this much. */
export const FILES_SHARE = 0.6;
const TEXTURES_PER_SURFACE = 3;
/** The model, three light maps and two panoramas. */
const ROOM_FILES = 6;
const ROOM_SURFACES = 10;

/**
 * The simulator only learns how much there is to load as it goes, so its total starts far too low.
 * This counts what the design will need, which keeps the first percentages honest.
 */
export function expectedFiles({ tank, scene, livestock }: TankDesign): number {
  // The stand, its fittings, the lamp and the substrate.
  const surfaces =
    4 + (tank.frame === "rimless" ? 0 : 1) + (scene.background.type === "material" ? 1 : 0);
  const models = new Set(scene.items.map((item) => `${item.kind}/${item.asset}`)).size;
  return (
    ROOM_FILES +
    (surfaces + ROOM_SURFACES) * TEXTURES_PER_SURFACE +
    models +
    livestock.filter((row) => row.count > 0).length
  );
}

function stageOf(label: string, { scene }: TankDesign): FileStage {
  if (label.startsWith("materials/")) {
    const material = label.split("/")[1];
    if (material === scene.substrate.asset) return "ground";
    return material === scene.stand.material || material === scene.stand.accent ? "stand" : "room";
  }
  if (label === "room" || label.startsWith("rooms/")) return "room";
  return scene.items.some((item) => item.asset === label) ? "items" : "animals";
}

/** The simulator reports each file twice: when it asks for it and when it has it. */
export function advance(
  state: LoadingState,
  { loaded, total, label }: SimEvents["progress"],
  design: TankDesign,
): LoadingState {
  if (label === FIRST_PICTURE) {
    const share = FILES_SHARE + (1 - FILES_SHARE) * (loaded / total);
    return { ...state, share: Math.max(state.share, share), stage: "light" };
  }
  const kind = stageOf(label, design);
  const change = loaded > state.loaded ? -1 : 1;
  const waiting = { ...state.waiting, [kind]: Math.max(0, state.waiting[kind] + change) };
  const next = FILE_STAGES.find((stage) => waiting[stage] > 0);
  const allAsked = state.allAsked || kind === "ground";
  const complete = allAsked && !next;
  const files = complete ? 1 : Math.min(1, loaded / Math.max(total, expectedFiles(design), 1));
  return {
    share: Math.max(state.share, files * FILES_SHARE),
    stage: complete ? "light" : (next ?? state.stage),
    loaded,
    waiting,
    allAsked,
  };
}
