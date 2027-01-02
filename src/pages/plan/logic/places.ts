import { decorateUrl } from "../../tank/address";

/** The parts of the plan, by the id of their section. */
export type SectionId =
  | "shopping"
  | "water"
  | "forecast"
  | "equipment"
  | "ground"
  | "plants"
  | "costs"
  | "jobs"
  | "diary";
/** Where something can be changed: a part of the plan, the page with the animals, or the 3D tank with its rocks. */
export type Place = Exclude<SectionId, "forecast" | "diary"> | "animals" | "pieces";

const PAGES: Readonly<Partial<Record<Place, string>>> = {
  animals: "/stock",
  pieces: decorateUrl("rocks"),
};
export const linkTo = (place: Place): string => PAGES[place] ?? `#${place}`;
