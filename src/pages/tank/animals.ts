import { tank as copy } from "../../copy/tank";

/** Hunger as a word, because nobody feeds by percentage. */
export function hungerWord(hunger: number): string {
  const { full, peckish, hungry } = copy.animal.hunger;
  if (hunger < 0.35) return full;
  return hunger < 0.7 ? peckish : hungry;
}
