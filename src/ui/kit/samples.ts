/** Sample records for the /ui-kit page, so it can be checked while the knowledge base is empty. */
import { fixtureData, makeSpecies } from "../../data/fixtures";
import { createKb } from "../../data/kb";
import { defaultDesign } from "../../domain/defaults";
import type { Species } from "../../data/schema";
import type { Issue, Livestock, TankDesign, TankSpec } from "../../domain/types";

const data = fixtureData();
const extra = [
  makeSpecies({
    id: "sterbas-corydoras",
    name: "Sterba's corydoras",
    scientific: "Corydoras sterbai",
    group: "corydoras",
    bodyShape: "stocky",
    sizeCm: 6.5,
    levels: ["bottom"],
    minGroup: 6,
    look: { primary: "#4a4034", secondary: "#f0e4c8", pattern: "spots", fins: "short" },
  }),
  makeSpecies({
    id: "cherry-shrimp",
    name: "Cherry shrimp",
    scientific: "Neocaridina davidi",
    kind: "shrimp",
    group: "shrimp",
    bodyShape: "invert",
    sizeCm: 3,
    levels: ["bottom"],
    minGroup: 10,
    look: { primary: "#c4281f", secondary: "#e2705e", pattern: "plain", fins: "none" },
  }),
  makeSpecies({
    id: "nerite-snail",
    name: "Nerite snail",
    scientific: "Vittina natalensis",
    kind: "snail",
    group: "snail",
    bodyShape: "invert",
    sizeCm: 2.5,
    levels: ["bottom"],
    look: { primary: "#b9803a", secondary: "#6d6a5e", pattern: "vertical-bars", fins: "none" },
  }),
  makeSpecies({
    id: "vampire-crab",
    name: "Vampire crab",
    scientific: "Geosesarma dennerle",
    kind: "crab",
    group: "crab",
    bodyShape: "invert",
    sizeCm: 4,
    levels: ["bottom"],
    look: { primary: "#5d3f86", secondary: "#d9c9e6", pattern: "two-tone", fins: "none" },
  }),
  makeSpecies({
    id: "electric-blue-crayfish",
    name: "Electric blue crayfish",
    scientific: "Procambarus alleni",
    kind: "crayfish",
    group: "crayfish",
    bodyShape: "invert",
    sizeCm: 12,
    levels: ["bottom"],
    look: { primary: "#2456b5", secondary: "#8fb4e8", pattern: "plain", fins: "none" },
  }),
  makeSpecies({
    id: "asian-clam",
    name: "Asian clam",
    scientific: "Corbicula fluminea",
    kind: "clam",
    group: "clam",
    bodyShape: "invert",
    sizeCm: 3,
    levels: ["bottom"],
    look: { primary: "#c9ad62", secondary: "#8a6f35", pattern: "plain", fins: "none" },
  }),
  makeSpecies({
    id: "african-dwarf-frog",
    name: "African dwarf frog",
    scientific: "Hymenochirus boettgeri",
    kind: "amphibian",
    group: "amphibian",
    bodyShape: "stocky",
    sizeCm: 4,
    levels: ["bottom"],
    look: { primary: "#7d7a4e", secondary: "#4d4a2c", pattern: "spots", fins: "none" },
  }),
  makeSpecies({
    id: "axolotl",
    name: "Axolotl",
    scientific: "Ambystoma mexicanum",
    kind: "amphibian",
    group: "amphibian",
    bodyShape: "eel",
    sizeCm: 24,
    levels: ["bottom"],
    look: { primary: "#eec3bd", secondary: "#c9525c", pattern: "plain", fins: "none" },
  }),
  makeSpecies({
    id: "red-eared-slider",
    name: "Red-eared slider",
    scientific: "Trachemys scripta elegans",
    kind: "turtle",
    group: "turtle",
    bodyShape: "invert",
    sizeCm: 25,
    levels: ["top"],
    look: { primary: "#54693f", secondary: "#8a9a4e", pattern: "plain", fins: "none" },
  }),
  makeSpecies({
    id: "motoro-stingray",
    name: "Motoro stingray",
    scientific: "Potamotrygon motoro",
    group: "ray",
    bodyShape: "flat",
    sizeCm: 50,
    levels: ["bottom"],
    look: { primary: "#8a6a3d", secondary: "#e0a24c", pattern: "spots", fins: "none" },
  }),
  makeSpecies({
    id: "fire-eel",
    name: "Fire eel",
    scientific: "Mastacembelus erythrotaenia",
    group: "oddball",
    bodyShape: "eel",
    sizeCm: 60,
    levels: ["bottom"],
    look: { primary: "#3b2a25", secondary: "#c43f22", pattern: "lateral-stripe", fins: "short" },
  }),
  makeSpecies({
    id: "rubber-lip-pleco",
    name: "Rubber lip pleco",
    scientific: "Chaetostoma milesi",
    group: "goby",
    bodyShape: "flat",
    sizeCm: 13,
    levels: ["bottom"],
    look: { primary: "#6b5c44", secondary: "#c2b28a", pattern: "spots", fins: "short" },
  }),
  makeSpecies({
    id: "paradise-fish",
    name: "Paradise fish",
    scientific: "Macropodus opercularis",
    group: "oddball",
    bodyShape: "standard",
    sizeCm: 9,
    look: { primary: "#c9553a", secondary: "#3f7fb0", pattern: "vertical-bars", fins: "flowing" },
  }),
  makeSpecies({
    id: "pacu",
    name: "Pacu",
    scientific: "Piaractus brachypomus",
    group: "monster-fish",
    bodyShape: "deep",
    sizeCm: 60,
    look: { primary: "#6d7473", secondary: "#b7442c", pattern: "two-tone", fins: "short" },
  }),
  makeSpecies({
    id: "blood-parrot",
    name: "Blood parrot cichlid",
    scientific: "Amphilophus hybrid",
    group: "asian-cichlid",
    bodyShape: "stocky",
    sizeCm: 18,
    look: { primary: "#dd5a24", secondary: "#f0a064", pattern: "plain", fins: "short" },
  }),
  makeSpecies({
    id: "leopard-danio-like",
    name: "Dadio",
    scientific: "Laubuka dadiburjori",
    group: "goby",
    bodyShape: "slender",
    sizeCm: 4,
    look: { primary: "#c9b06a", secondary: "#3b4a63", pattern: "lateral-stripe", fins: "short" },
  }),
  makeSpecies({
    id: "ghost-glass-tetra",
    name: "Glass bloodfin",
    scientific: "Prionobrama filigera",
    group: "goby",
    bodyShape: "slender",
    sizeCm: 6,
    look: { primary: "#a9b8b4", secondary: "#c4392c", pattern: "translucent", fins: "long" },
  }),
];
/** The fixtures leave most animals grey, which would hide what the drawings look like. */
const LOOKS: Record<string, Species["look"]> = {
  oscar: { primary: "#3a3b30", secondary: "#d9551f", pattern: "marbled", fins: "short" },
  discus: { primary: "#c9743a", secondary: "#4fa6b8", pattern: "vertical-bars", fins: "short" },
  "bronze-corydoras": {
    primary: "#a98b62",
    secondary: "#5b7f66",
    pattern: "two-tone",
    fins: "short",
  },
  "panda-corydoras": {
    primary: "#ebcfb8",
    secondary: "#1e1b1e",
    pattern: "two-tone",
    fins: "short",
  },
  "yoyo-loach": { primary: "#d9d3a8", secondary: "#3a3a36", pattern: "marbled", fins: "short" },
  "marbled-hatchetfish": {
    primary: "#bfb48b",
    secondary: "#33291f",
    pattern: "marbled",
    fins: "short",
  },
  "common-goldfish": { primary: "#e0762a", secondary: "#f2b36b", pattern: "plain", fins: "long" },
};
const known = new Set(extra.map((s) => s.id));
data.species = [
  ...data.species
    .filter((s) => !known.has(s.id))
    .map((s) => ({ ...s, look: LOOKS[s.id] ?? s.look })),
  ...extra,
];

export const sampleKb = createKb(data);
export const drawnOnly = extra;

function tank(
  name: string,
  spec: Partial<TankSpec>,
  livestock: Livestock[],
  bare = false,
): TankDesign {
  const base = defaultDesign();
  return {
    ...base,
    id: name,
    name,
    tank: { ...base.tank, ...spec },
    livestock,
    scene: { ...base.scene, items: bare ? [] : base.scene.items },
  };
}

export const community = tank("Community", {}, defaultDesign().livestock);
export const neons = tank("Thirty neons", {}, [{ speciesId: "neon-tetra", count: 30 }]);
export const oscar = tank(
  "One oscar",
  { lengthCm: 60, widthCm: 30, heightCm: 36, frame: "black", glass: "standard" },
  [{ speciesId: "oscar", count: 1 }],
  true,
);
export const empty = tank("Empty", { frame: "brass" }, []);
export const crowded = tank(
  "Crowded",
  { lengthCm: 60, widthCm: 30, heightCm: 36 },
  [
    { speciesId: "tiger-barb", count: 34 },
    { speciesId: "guppy", count: 40 },
    { speciesId: "sterbas-corydoras", count: 12 },
  ],
  true,
);
export const cube = tank(
  "Cube",
  { shape: "cube", lengthCm: 30, widthCm: 30, heightCm: 30, frame: "oak", waterGapCm: 2 },
  [
    { speciesId: "betta", count: 1 },
    { speciesId: "cherry-shrimp", count: 12 },
  ],
  true,
);

export const issues: Issue[] = [
  {
    id: "note",
    severity: "note",
    topic: "group",
    speciesIds: ["cardinal-tetra"],
    title: "Cardinal tetras look better in a larger shoal",
    detail: "They school from 8 up. With 15 or more they swim in the open for longer.",
  },
  {
    id: "stop",
    severity: "stop",
    topic: "space",
    speciesIds: ["oscar"],
    title: "An oscar outgrows this tank",
    detail: "Oscars reach 33 cm. This tank is 60 cm long, and they need at least 120 cm.",
    fix: "Choose a smaller cichlid such as a Bolivian ram, or plan a tank of 280 litres.",
  },
  {
    id: "warn",
    severity: "warn",
    topic: "temperature",
    speciesIds: ["neon-tetra", "discus"],
    title: "Neon tetras and discus want different temperatures",
    detail: "Neon tetras do best from 20 to 26 °C and discus from 28 to 31 °C.",
    fix: "Keep cardinal tetras with the discus instead. They accept 29 °C.",
  },
];

/** A plausible cycle, only to have three curves with different shapes. */
export const cycleDays = Array.from({ length: 43 }, (_, day) => day);
const bump = (day: number, peak: number, at: number, width: number) =>
  Math.round(peak * Math.exp(-(((day - at) / width) ** 2)) * 100) / 100;
export const cycle = {
  ammonia: cycleDays.map((d) => bump(d, 3.2, 9, 5.5)),
  nitrite: cycleDays.map((d) => bump(d, 4.6, 20, 6.5)),
  nitrate: cycleDays.map((d) => Math.round((12 / (1 + Math.exp(-(d - 26) / 3.6))) * 100) / 100),
};
