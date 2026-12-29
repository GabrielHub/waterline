import type { PlacedItem, TankDesign } from "../domain/types";
import type { Species } from "../data/schema";

/** What the outside view shows, and where in the window. */
export interface View {
  /**
   * "tank" is all of it with its lamp. "room" and "stand" step back until what is around or under it can be seen.
   * "surface" is close by and level with the water, which goes from one side of the window to the other.
   */
  show: "tank" | "room" | "stand" | "surface";
  /** What something else covers at the sides of the window, px. The tank stands in the rest, "surface" over the bottom. */
  covered?: { top?: number; right?: number; bottom?: number; left?: number };
  /** Where the water line of "surface" is, px from the top of the window. */
  line?: number;
  /** Letters that float in the water of "surface". They sink when the view gets on without them. */
  words?: Words | null;
}

/** A picture of some words, and where it is in the window, px. */
export interface Words {
  picture: HTMLCanvasElement;
  left: number;
  width: number;
  height: number;
  /** Foot of the line that floats, from the top of the picture, and the height of its capitals. */
  baseline: number;
  capital: number;
}

/** The only surface the React UI uses to talk to the 3D simulator. Implemented by src/sim/engine.ts. */

export type Quality = "auto" | "low" | "medium" | "high" | "ultra";
export type CameraMode = "orbit" | "dive" | "follow" | "drift";
export type Tool =
  | { type: "none" }
  | { type: "feed"; food: "flakes" | "pellets" | "wafer" | "bloodworms" }
  /** Touch the water: ripples outside, a gentle current inside. */
  | { type: "touch" }
  /** Release a drop of coloured ink that the current carries away. */
  | { type: "ink"; colour: string }
  | ({ type: "place" } & Pick<PlacedItem, "kind" | "asset" | "plantId">)
  | { type: "arrange" }
  | { type: "sculpt"; brush: "raise" | "lower" | "smooth"; radiusCm: number };

/** A value of a placed item that cannot be changed where it stands. */
export type Fixed = "y" | "tiltX" | "tiltZ";

export interface SimStats {
  fps: number;
  quality: Exclude<Quality, "auto">;
  fish: number;
  triangles: number;
}
export interface FishInfo {
  instance: number;
  speciesId: string;
  mood: string;
  /** 0..1 */ hunger: number;
  screen: [number, number];
}

export interface Impact {
  where: "surface" | "bed";
  /** 0 a shrimp .. 1 the largest stone */ size: number;
  /** 0 soft .. 1 granite */ hard: number;
  /** 0 none .. 1 a jar full of air */ air: number;
  /** -1 left .. 1 right in the picture */ pan: number;
}

/** The label of `progress` once every file is there. */
export const FIRST_PICTURE = "first picture";

export interface SimEvents {
  /** A file, by its label, or steps on the way to the first picture. */
  progress: { loaded: number; total: number; label: string };
  ready: undefined;
  /**
   * A placed item was selected, or null. Screen is the CSS pixel position of its centre. Fixed lists what its place
   * decides: equipment keeps its height and stands straight, floating plants stay at the surface.
   */
  select: {
    item: PlacedItem;
    screen: [number, number];
    fixed?: readonly Fixed[];
    /** The pointer has hold of it and moves it. */
    held?: boolean;
  } | null;
  /** The user added, moved, turned, scaled or removed items in the 3D view. */
  items: PlacedItem[];
  sculpt: number[];
  /** Hovered or tapped animal, or null. */
  fish: FishInfo | null;
  follow: { speciesId: string } | null;
  stats: SimStats;
  /** How many files of the scene could not be loaded. It is shown without them until `retry` brings them. */
  missing: number;
  /** Heights heard by the audio layer: 0..1 levels. */
  ambience: { surface: number; bubbles: number; underwater: number };
  /** Something went through the surface or landed on the bed, for a sound to go with it. */
  impact: Impact;
  /** A fingertip meets the glass or the surface of the water. */
  touch: "glass" | "surface";
}

export interface WaterLook {
  /** 0 clear .. 1 dark tea */ tannins: number;
  /** 0 clear .. 1 milky */ cloudiness: number;
  /** 0 none .. 1 pea soup */ greenWater: number;
  /** 0 clean .. 1 furry glass and rocks */ algae: number;
}

export interface SimController {
  setDesign(design: TankDesign, species: (id: string) => Species | undefined): void;
  setQuality(q: Quality): void;
  setCamera(mode: CameraMode, target?: { speciesId?: string; instance?: number }): void;
  /** Frames the outside view. The camera travels there, or cuts with reduced motion. */
  setView?(view: View): void;
  setTool(tool: Tool): void;
  select(itemId: string | null): void;
  /** Something that is still falling is announced as selected when it has landed. This announces it now, for a key press. */
  hurry(): void;
  transformSelected(
    patch: Partial<Pick<PlacedItem, "rotY" | "scale" | "y" | "tiltX" | "tiltZ">>,
  ): void;
  duplicateSelected(): void;
  deleteSelected(): void;
  setWater(look: Partial<WaterLook>): void;
  setLamp(on: boolean): void;
  /** Asks again for the files that could not be loaded. */
  retry?(): void;
  setPaused(paused: boolean): void;
  /** Resolves when the design that was given last stands in the picture. */
  built?(): Promise<void>;
  /** Animation strength for people who ask for reduced motion. */
  setReducedMotion(on: boolean): void;
  screenshot(width?: number): Promise<Blob>;
  on<K extends keyof SimEvents>(event: K, fn: (data: SimEvents[K]) => void): () => void;
  dispose(): void;
}
