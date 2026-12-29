import { behaviour } from "../../copy/behaviour.ts";

/** Codes stored in LifeSim.mood. */
export const Mood = {
  resting: 0,
  schooling: 1,
  exploring: 2,
  hovering: 3,
  patrolling: 4,
  foraging: 5,
  grazing: 6,
  feeding: 7,
  hiding: 8,
  startled: 9,
  chasing: 10,
  fleeing: 11,
  displaying: 12,
  breathing: 13,
  sleeping: 14,
  walking: 15,
  swimming: 16,
  curious: 17,
} as const;

export type MoodKey = keyof typeof Mood;

const words: string[] = [];
for (const key of Object.keys(Mood) as MoodKey[]) words[Mood[key]] = behaviour.moods[key];

export const moodWord = (code: number): string => words[code] ?? "";
