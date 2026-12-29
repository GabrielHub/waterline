/** What the checks say to an owner, said about a tank that belongs to somebody else. */
export const aboutThisTank = (text: string): string =>
  text
    .replace(/\bYou have\b/g, "This tank has")
    .replace(/\bYours is\b/g, "This is")
    .replace(/\bwater like yours\b/g, "water like this")
    .replace(/\bYour tank\b/g, "This tank")
    .replace(/\byour tank\b/g, "this tank")
    .replace(/\bYour\b/g, "The")
    .replace(/\byour\b/g, "the");

/** The page behind a share link: src/pages/shared. */
export const shared = {
  intro: "Save a copy to make changes. The shared tank and your existing tanks stay unchanged.",
  save: "Save a copy",
  saved: (name: string) => `Saved a copy of ${name}`,
  ownTank: "Set up your own tank",

  level: "Estimated stocking level",
  noLevel: "No animals listed",

  size: "Tank volume",
  dimensions: (length: string, width: string, height: string) =>
    `${length} long, ${width} front to back, ${height} tall`,
  water: "Estimated water volume",
  temperature: "Temperature",
  acidity: "pH",
  hardness: "General hardness",
  soil: "Substrate (material on the bottom)",
  filter: "Filter",
  filters: {
    sponge: "Sponge filter",
    hob: "Hang-on-back filter",
    internal: "Internal filter",
    canister: "External canister filter",
    matten: "Mat filter",
    sump: "Sump (a separate filter tank)",
    none: "No filter",
  },
  light: "Light",
  lightHours: (level: "low" | "medium" | "high", hours: number) =>
    `${{ low: "Low", medium: "Medium", high: "High" }[level]}, ${hours} h a day`,

  animals: "Animals",
  plants: "Plants",
  plantCount: (n: number) => (n === 1 ? "1 plant" : `${n} plants`),
  noPlants: "No plants listed. Save a copy to add plants on the Plan page.",
  noAnimals: "No animals listed. Save a copy to add animals on the Stock page.",
  share: (percent: string) => `${percent} of estimated capacity`,
  missing: (n: number) =>
    n === 1
      ? "One entry isn’t shown because it’s missing from the library."
      : `${n} entries aren’t shown because they’re missing from the library.`,

  brokenTitle: "This link didn’t open the tank",
  brokenBody:
    "The link may be incomplete. Ask for it again. If you have the code, choose Share on Stock and paste all of it under “Open a shared tank”.",
  toStock: "Go to Stock",
} as const;
