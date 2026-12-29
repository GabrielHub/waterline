import type { Species } from "../../data/schema";

/** How an animal behaves in every drawing that moves: on Stock, on its own page and wherever a tank is shown. */

const RESTING = new Set<Species["group"]>([
  "corydoras",
  "pleco",
  "loach",
  "small-catfish",
  "large-catfish",
  "goby",
  "ray",
  "algae-eater",
]);

/** True for animals that sit on the bottom, wood or glass instead of hovering above it. */
export function restsOnBottom(
  s: Pick<Species, "kind" | "group" | "bodyShape" | "levels">,
): boolean {
  if (s.kind !== "fish") return true;
  return (
    s.levels[0] === "bottom" &&
    (RESTING.has(s.group) || s.bodyShape === "flat" || s.bodyShape === "eel")
  );
}

/** Animals that walk or crawl, whose bodies do not wave. */
export const walks = (s: Pick<Species, "kind">): boolean =>
  s.kind !== "fish" && s.kind !== "amphibian";
