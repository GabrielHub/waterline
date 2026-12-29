import { common } from "../../copy/common";
import type { Plant } from "../../data/schema";
import { modelFor } from "../speciesModel";
import { plantPhoto } from "./plantPhoto";

export interface PictureInfo {
  /** `own` shows the animal or plant itself, `relative` one that looks like it, `engraving` is made from its data. */
  kind: "own" | "relative" | "engraving";
  /** The name of the relative in the picture. Null for the other two. */
  shows: string | null;
  /** The caption, or null where the picture needs none. */
  note: string | null;
}

const info = (kind: PictureInfo["kind"], shows: string | null): PictureInfo => ({
  kind,
  shows,
  note: common.figure.note(kind, shows),
});

type Subject = Parameters<typeof modelFor>[0] | Pick<Plant, "id" | "form">;

/** What the figure of an animal or a plant shows. Pass the kept variety to get its own picture. */
export function pictureOf(subject: Subject, variety?: string): PictureInfo {
  const found = "form" in subject ? plantPhoto(subject) : modelFor(subject, variety);
  if (!found) return info("engraving", null);
  return found.exact ? info("own", null) : info("relative", found.shows);
}
