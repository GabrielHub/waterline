import type { Impact, SimEvents } from "../sim/api";
import type { RoomTone } from "./rooms";

/** How loud the tank is, 0..1 each, as reported by the simulator. */
export type AmbienceLevels = SimEvents["ambience"];
/** What went into the water or landed on the bed, as reported by the simulator. */
export type Blow = Omit<Impact, "where">;
export type OneShot = "drop" | "feed" | "glassTap" | "splash" | "thud";

export const PROCESSOR = "waterline-ambience";
/** Continuous controls are audio parameters, so the simulator can update them every frame without messages. */
export const PARAMS = ["surface", "bubbles", "underwater", "pad"] as const;
export type Param = (typeof PARAMS)[number];

export interface SynthSetup {
  seed: number;
  room: RoomTone;
  levels: AmbienceLevels;
}

export type SynthMessage =
  | { type: "play"; shot: OneShot; blow?: Blow }
  | { type: "room"; tone: RoomTone };
