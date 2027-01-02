import type { Species } from "../data/schema";
import type { PlantLevel } from "../domain/types";
import { stockingCopy } from "./stocking";

type Labels<K extends string> = Readonly<Record<K, string>>;
const small = <K extends string>(labels: Labels<K>): Labels<K> =>
  Object.fromEntries(
    Object.entries<string>(labels).map(([k, v]) => [k, v.charAt(0).toLowerCase() + v.slice(1)]),
  ) as Labels<K>;

/** A label as it stands in the middle of a sentence: names of places keep their capital. */
export const inSentence = (label: string): string =>
  /^(Lake|American|Asian)/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);

const zones: Labels<Species["levels"][number]> = {
  top: "Near the surface",
  mid: "In the middle",
  bottom: "At the bottom",
};

/** The one word for whatever several pages list, filter by or choose from. Labels start with a capital, `…Now` does not. */
export const names = {
  group: "Group",
  groups: {
    tetra: "Tetras",
    rasbora: "Rasboras",
    "danio-minnow": "Danios and minnows",
    barb: "Barbs and sharks",
    livebearer: "Livebearers",
    betta: "Bettas",
    gourami: "Gouramis",
    "dwarf-cichlid": "Dwarf cichlids",
    "american-cichlid": "American cichlids",
    "malawi-cichlid": "Lake Malawi cichlids",
    "tanganyika-cichlid": "Lake Tanganyika cichlids",
    "other-african-cichlid": "Other African cichlids",
    "asian-cichlid": "Asian cichlids",
    "angelfish-discus": "Angelfish and discus",
    corydoras: "Corydoras",
    pleco: "Plecos",
    loach: "Loaches",
    "small-catfish": "Small catfish",
    "large-catfish": "Large catfish",
    "algae-eater": "Algae eaters",
    rainbowfish: "Rainbowfish",
    killifish: "Killifish",
    goby: "Gobies",
    puffer: "Puffers",
    "goldfish-koi": "Goldfish and koi",
    "pencilfish-hatchetfish": "Pencilfish and hatchetfish",
    oddball: "Unusual fish",
    "monster-fish": "Very large fish",
    ray: "Rays",
    shrimp: "Shrimp",
    snail: "Snails",
    crab: "Crabs",
    crayfish: "Crayfish",
    clam: "Clams",
    amphibian: "Frogs, newts and axolotls",
    turtle: "Turtles",
  } satisfies Labels<Species["group"]>,

  zone: "Where they live",
  zones,
  zonesNow: small(zones),

  temper: "Temperament",
  tempers: {
    peaceful: "Peaceful",
    "semi-aggressive": "Can be pushy",
    aggressive: "Aggressive",
  } satisfies Labels<Species["temperament"]>,

  care: "Care level",
  cares: {
    easy: "Easy",
    moderate: "Moderate",
    advanced: "Advanced",
  } satisfies Labels<Species["difficulty"]>,

  plants: "Plants",
  plantLevels: {
    none: "None",
    light: "A few",
    moderate: "Many",
    heavy: "Dense",
  } satisfies Labels<PlantLevel>,
  /** Inside a sentence: "Your plan assumes a few plants." */
  plantLevelsNow: {
    none: "no plants",
    light: "a few plants",
    moderate: "many plants",
    heavy: "dense plants",
  } satisfies Labels<PlantLevel>,

  /** What shops call a tank. */
  sizes: {
    plain: (n: string) => `${n} gallons`,
    long: (n: string) => `${n}-gallon long`,
    high: (n: string) => `${n}-gallon high`,
    breeder: (n: string) => `${n}-gallon breeder`,
    /** Inside a sentence: "in a 20-gallon long tank". */
    inTank: (n: string, kind: "plain" | "long" | "high" | "breeder") =>
      `a ${n}-gallon ${kind === "plain" ? "" : `${kind} `}tank`,
  },
  /** "15.4 gal of water", as opposed to the size of the tank. */
  water: (volume: string) => `${volume} of water`,
  /** Why a tank holds less than its size says. */
  holds: (volume: string) => `Rocks, substrate and the gap at the top leave ${volume} of water.`,

  /** The stocking level in words: "104%, overstocked". */
  bands: stockingCopy.bands,
  bandsNow: small(stockingCopy.bands),
} as const;
