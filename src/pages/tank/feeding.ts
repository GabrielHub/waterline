import type { Kb } from "../../data/kb";
import type { Species } from "../../data/schema";
import { pluralName } from "../../domain/names";
import type { TankDesign } from "../../domain/types";
import type { Food } from "./store";

interface Match {
  /** What the animals have in common: the food comes to where they feed, or it belongs to their diet. */
  by: "level" | "diet";
  takes: (species: Species) => boolean;
}

const isFish = ({ kind }: Species): boolean => kind === "fish";

const MATCH: Record<Food, Match> = {
  flakes: { by: "level", takes: (s) => isFish(s) && s.levels.includes("top") },
  pellets: { by: "level", takes: (s) => isFish(s) && s.levels.includes("mid") },
  wafer: { by: "level", takes: (s) => s.levels.includes("bottom") },
  // These drift through every level, so what counts is who eats them.
  bloodworms: {
    by: "diet",
    takes: (s) =>
      (isFish(s) && (s.diet === "carnivore" || s.diet === "omnivore")) ||
      s.foods.some((food) => /bloodworm/i.test(food)),
  },
};

export interface Takers {
  by: Match["by"];
  /** Plural names. */
  names: string[];
}

/** Animals of this tank that a food reaches or suits. Null when the tank has no animals. */
export function takersOf(food: Food, design: TankDesign, kb: Kb): Takers | null {
  const { by, takes } = MATCH[food];
  const kept = design.livestock.flatMap(({ speciesId, count }) =>
    count > 0 ? (kb.speciesById.get(speciesId) ?? []) : [],
  );
  if (kept.length === 0) return null;
  return { by, names: kept.filter(takes).map(({ name }) => pluralName(name)) };
}
