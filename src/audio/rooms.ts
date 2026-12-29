import type { SceneSpec } from "../domain/types";

/** What the room around the tank sounds like. Levels run from 0 (absent) to 1. */
export interface RoomTone {
  /** Still air, and the cutoff in Hz that sets how heavy it feels. */
  air: number;
  airHz: number;
  /** A longcase clock, one beat a second. */
  clock: number;
  /** Rain on a glass roof. */
  rain: number;
  /** Small garden birds, and a blackbird that sings later in the day. */
  songbirds: number;
  blackbird: number;
  /** A city far below the window. */
  city: number;
  /** Wind in leaves. */
  breeze: number;
  /** A small wood fire. */
  fire: number;
  /** Reverberation time in seconds, and how bright the walls are: 0 carpet and books, 1 bare glass. */
  decay: number;
  bright: number;
}

const STILL: RoomTone = {
  air: 0.4,
  airHz: 300,
  clock: 0,
  rain: 0,
  songbirds: 0,
  blackbird: 0,
  city: 0,
  breeze: 0,
  fire: 0,
  decay: 0.5,
  bright: 0.45,
};

const ROOMS: readonly { match: RegExp; tone: RoomTone }[] = [
  // First match wins: a Japanese garden room should not get the rain on glass.
  {
    match: /japan|\btea\b|\bzen\b|tatami|courtyard/,
    tone: {
      ...STILL,
      air: 0.25,
      breeze: 0.8,
      songbirds: 0.35,
      blackbird: 0.2,
      decay: 0.4,
      bright: 0.4,
    },
  },
  {
    match: /study|library|antique|office/,
    tone: { ...STILL, air: 0.5, airHz: 260, clock: 1, breeze: 0.12, decay: 0.55, bright: 0.3 },
  },
  {
    match: /conservatory|orangery|greenhouse|sunroom|garden/,
    tone: {
      ...STILL,
      air: 0.25,
      airHz: 420,
      rain: 0.8,
      songbirds: 0.8,
      blackbird: 0.5,
      breeze: 0.2,
      decay: 1.05,
      bright: 0.85,
    },
  },
  {
    match: /lounge|\bloft\b|city|\bnight\b|penthouse|apartment/,
    tone: { ...STILL, air: 0.35, airHz: 200, city: 1, decay: 0.45, bright: 0.3 },
  },
  {
    match: /gallery|marble|museum|\bhall\b|atrium/,
    tone: { ...STILL, air: 0.45, airHz: 240, decay: 1.9, bright: 0.6 },
  },
  {
    match: /cabin|lodge|hearth|cottage|chalet/,
    tone: { ...STILL, air: 0.3, airHz: 240, fire: 1, breeze: 0.4, decay: 0.45, bright: 0.3 },
  },
];

/** Room ids come from the asset pipeline. An id that matches no profile gets quiet, still air. */
export function roomTone(roomId: string, time: SceneSpec["time"]): RoomTone {
  const tone = ROOMS.find((r) => r.match.test(roomId.toLowerCase()))?.tone ?? STILL;
  if (time === "day") return { ...tone, blackbird: tone.blackbird * 0.3 };
  if (time === "evening") return { ...tone, songbirds: tone.songbirds * 0.15 };
  return { ...tone, songbirds: 0, blackbird: 0, city: tone.city * 0.75, breeze: tone.breeze * 0.7 };
}
