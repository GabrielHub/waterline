import type { Plant } from "../../data/schema";

export interface PlantPhoto {
  /** Id inside public/assets/plants. */
  asset: string;
  /** False when the picture shows a close relative. Captions have to say so. */
  exact: boolean;
  /** Common name of the plant in the picture. */
  shows: string;
}

/**
 * Which picture stands for which plant: the asset, the name of what it shows, the plants it is, and the
 * relatives that look so alike in a tank that a photo helps more than a drawing. A plant with another
 * leaf shape or colour is left out and gets its drawing, even within the same genus.
 */
const PICTURES: readonly [asset: string, shows: string, is: string, like?: string][] = [
  [
    "alternanthera-reineckii",
    "Alternanthera reineckii",
    "alternanthera-reineckii-pink",
    "alternanthera-reineckii-mini",
  ],
  [
    "amazon-sword",
    "Amazon sword",
    "amazon-sword",
    "amazon-sword-narrow black-amazon-sword mini-radican-sword echinodorus-tropica",
  ],
  ["anubias-barteri", "Anubias barteri", "anubias-barteri", "anubias-nana anubias-glabra"],
  ["anubias-nana-petite", "Anubias nana Petite", "anubias-nana-petite"],
  ["aponogeton-crispus", "Aponogeton crispus", "aponogeton-crispus", "aponogeton-rigidifolius"],
  ["bacopa-caroliniana", "Bacopa caroliniana", "bacopa-caroliniana", "bacopa-monnieri"],
  ["banana-plant", "banana plant", "banana-plant"],
  ["bolbitis", "African water fern", "african-water-fern", "mini-bolbitis"],
  ["bucephalandra", "Bucephalandra", "bucephalandra", "bucephalandra-wavy-green"],
  ["cabomba", "Cabomba caroliniana", "cabomba-caroliniana", "cabomba-aquatica"],
  ["christmas-moss", "Christmas moss", "christmas-moss", "mini-christmas-moss"],
  ["crypt-parva", "Cryptocoryne parva", "cryptocoryne-parva"],
  [
    "crypt-wendtii-brown",
    "Cryptocoryne wendtii Brown",
    "cryptocoryne-wendtii-brown",
    "cryptocoryne-wendtii-tropica cryptocoryne-beckettii cryptocoryne-petchii cryptocoryne-undulata cryptocoryne-wendtii-mi-oya",
  ],
  [
    "crypt-wendtii-green",
    "Cryptocoryne wendtii Green",
    "cryptocoryne-wendtii-green",
    "cryptocoryne-lutea cryptocoryne-pontederiifolia",
  ],
  ["duckweed", "duckweed", "duckweed", "giant-duckweed"],
  [
    "dwarf-hairgrass",
    "dwarf hairgrass",
    "dwarf-hairgrass dwarf-hairgrass-parvula",
    "dwarf-hairgrass-mini",
  ],
  [
    "dwarf-sagittaria",
    "dwarf sagittaria",
    "dwarf-sagittaria",
    "sagittaria-platyphylla chain-sword-broadleaf",
  ],
  ["frogbit", "Amazon frogbit", "amazon-frogbit"],
  ["hornwort", "hornwort", "hornwort"],
  ["hygrophila-polysperma", "dwarf hygrophila", "hygrophila-polysperma"],
  ["java-fern", "Java fern", "java-fern", "java-fern-philippine"],
  ["java-fern-narrow", "narrow-leaf Java fern", "java-fern-narrow", "java-fern-needle-leaf"],
  ["java-moss", "Java moss", "java-moss", "stringy-moss willow-moss taiwan-moss singapore-moss"],
  [
    "ludwigia-super-red",
    "Ludwigia Super Red",
    "ludwigia-super-red",
    "ludwigia-repens ludwigia-palustris",
  ],
  ["monte-carlo", "Monte Carlo", "monte-carlo", "hc-cuba pearl-weed"],
  ["moss-ball", "moss ball", "marimo"],
  ["pogostemon-stellatus", "Pogostemon stellatus", "pogostemon-stellatus"],
  ["red-root-floater", "red root floater", "red-root-floater"],
  ["red-tiger-lotus", "red tiger lotus", "red-tiger-lotus", "nymphaea-rubra"],
  ["rotala-rotundifolia", "Rotala rotundifolia", "rotala-rotundifolia"],
  ["salvinia", "Salvinia", "salvinia-minima", "giant-salvinia"],
  [
    "vallisneria",
    "straight vallisneria",
    "vallisneria-spiralis",
    "vallisneria-asiatica vallisneria-giant vallisneria-nana",
  ],
  ["water-lettuce", "water lettuce", "water-lettuce"],
  ["water-sprite", "water sprite", "water-sprite"],
  ["water-wisteria", "water wisteria", "water-wisteria"],
];

const byPlant = new Map(
  PICTURES.flatMap(([asset, shows, is, like = ""]) => {
    const row = (exact: boolean) => (id: string) => [id, { asset, exact, shows }] as const;
    return [...is.split(" ").map(row(true)), ...like.split(" ").filter(Boolean).map(row(false))];
  }),
);

/** The picture for a plant, or null when none comes close and a drawing says more. */
export const plantPhoto = (plant: Pick<Plant, "id">): PlantPhoto | null =>
  byPlant.get(plant.id) ?? null;

/** Every plant named above, so that a test can check them against the library. */
export const PHOTOGRAPHED: readonly string[] = [...byPlant.keys()];
