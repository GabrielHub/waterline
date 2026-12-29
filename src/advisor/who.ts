import type { Kb } from "../data/kb";
import type { Species } from "../data/schema";
import { stockRows } from "../domain/stocking";
import type { TankDesign } from "../domain/types";
import type { Named } from "./mentions";
import type { Topic } from "./types";
import type { Query } from "./understand";

const ONE_ANIMAL = /\b(he|she|him|her|his|hes|shes)\b/;
/** What people say of an animal that they have just asked about, whether it lives here or not. */
const JUST_NAMED = /\b(they|them|their|theyre|it|its|these|those|this one|that one|one|ones)\b/;

/** An animal that nobody typed the name of. */
export const unsaid = (item: Species, count: number | null = null): Named<Species> => ({
  item,
  count,
  vague: false,
  generic: false,
  approximate: false,
  text: item.id,
  start: 0,
  end: 0,
});

/**
 * The animals a question is about: those it names. Then the only kind in the tank, or the only one that the word fits:
 * "he" is the single betta among the snails, and "my fish" the betta too. Then those of the question before. Empty when
 * nobody can tell.
 */
export function whoIsMeant(
  { text, animals }: Pick<Query, "text" | "animals">,
  design: TankDesign,
  kb: Kb,
  topic: Topic | null,
): Named<Species>[] {
  if (animals.length) return [...animals];
  const kept = stockRows(design, kb);
  const before = (topic?.animals ?? []).flatMap(({ id, count }) => {
    const species = kb.speciesById.get(id);
    return species ? [unsaid(species, count)] : [];
  });
  const lives = (species: Species): boolean => kept.some((k) => k.species.id === species.id);
  const single = kept.filter((k) => k.count === 1);
  if (ONE_ANIMAL.test(text) && single.length === 1) return [unsaid(single[0].species)];
  // "How big do they get", after "can I add neon tetras" to the tank of a betta, is about the neon tetras.
  if (before.length && JUST_NAMED.test(text) && !before.every((a) => lives(a.item))) return before;
  if (kept.length === 1) return [unsaid(kept[0].species)];
  const fish = kept.filter((k) => k.species.kind === "fish");
  if (/\bfish\b/.test(text) && fish.length === 1) return [unsaid(fish[0].species)];
  return before;
}
