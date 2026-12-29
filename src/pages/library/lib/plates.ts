import type { Article, Problem } from "../../../data";

/* Pictures for the lists that are read rather than looked at. Each is a file under public/assets. */

/** What stands beside the letter of a glossary: a term that begins with it, by its id. */
export const TERM_PLATES: Readonly<Record<string, string>> = {
  "air-stone": "devices/air-stone",
  "breeder-box": "devices/breeder-box",
  "canister-filter": "devices/canister",
  "dragon-stone": "hardscape/dragon-a",
  epiphyte: "plants/anubias-nana-petite",
  "floating-plant": "plants/frogbit",
  "gravel-vacuum": "devices/gravel-vacuum",
  "hang-on-back-filter": "devices/hob-filter",
  "catappa-leaf": "hardscape/almond-leaves",
  jumper: "fish/marbled-hatchetfish",
  "labyrinth-fish": "fish/betta-male",
  moulting: "critters/crystal-red-shrimp",
  neocaridina: "critters/cherry-shrimp",
  omnivore: "fish/platy",
  powerhead: "devices/wave-pump",
  "quarantine-tank": "devices/tank",
  "rimless-tank": "devices/tank-rimless",
  "sponge-filter": "devices/sponge-filter",
  "test-strip": "devices/test-strips",
  "undergravel-filter": "devices/undergravel-filter",
};

/** What the trouble is with, or what tells of it. */
export const PROBLEM_PLATES: Readonly<Record<Problem["category"], string>> = {
  "water-quality": "devices/test-kit",
  disease: "fish/dwarf-gourami",
  parasite: "fish/clown-loach",
  behaviour: "fish/tiger-barb",
  algae: "critters/nerite-snail",
  "plant-deficiency": "plants/amazon-sword",
  pest: "critters/ramshorn-snail",
  equipment: "devices/heater",
};

export const GUIDE_PLATES: Readonly<Record<Article["category"], string>> = {
  "getting-started": "devices/tank-kit",
  water: "devices/drop-checker",
  "fish-care": "fish/pearl-gourami",
  plants: "plants/java-fern",
  equipment: "devices/canister",
  aquascaping: "hardscape/manzanita-branch",
  maintenance: "devices/gravel-vacuum",
  health: "fish/goldfish-oranda",
  "special-tanks": "fish/betta-male",
  "ethics-safety": "devices/adapter",
  costs: "devices/timer",
};

export const plateUrl = (file: string): string => `${import.meta.env.BASE_URL}assets/${file}.webp`;
