import clsx from "clsx";
import { useState } from "react";
import { common } from "../../copy/common";
import type { Species } from "../../data/schema";
import { modelFor } from "../speciesModel";
import { cutoutUrl, useAssetIndex, useAssetStatus } from "./assetIndex";
import { Engraving } from "./Engraving";
import { pictureOf } from "./pictureOf";

interface SpeciesFigureProps {
  species: Species;
  /** The strain being kept, to prefer its own picture. */
  variety?: string;
  /** Says below the picture when it shows a similar species or an engraving. */
  caption?: boolean;
  /** Set when the name is already next to the picture, so it is not read twice. */
  decorative?: boolean;
  /** Size it with width or height; the other side follows from the animal's shape. */
  className?: string;
}

/** The animal, facing left: a cut-out picture when there is one, else a hand-tinted engraving. */
export function SpeciesFigure({
  species,
  variety,
  caption = false,
  decorative = false,
  className,
}: SpeciesFigureProps) {
  const model = modelFor(species, variety);
  const folder = model?.folder ?? "fish";
  const aspect = useAssetIndex(folder).get(model?.asset ?? "")?.aspect;
  const waiting = useAssetStatus(folder) === "loading";
  const url = model && (aspect || waiting) ? cutoutUrl(model.folder, model.asset) : null;
  const [lost, setLost] = useState<string | null>(null);
  const photo = url !== lost ? url : null;
  const note = photo ? pictureOf(species, variety).note : common.figure.engraving;
  const alt = decorative ? "" : [species.name, note].filter(Boolean).join(". ");
  const fit = clsx("object-contain", caption ? "w-full" : className);

  const picture = photo ? (
    <img
      src={photo}
      alt={alt}
      width={720}
      height={Math.round(720 / (aspect ?? 2.4))}
      loading="lazy"
      decoding="async"
      onError={() => setLost(photo)}
      className={clsx("h-auto", fit)}
    />
  ) : (
    <Engraving key={species.id} sitter={species} alt={alt} className={clsx("h-auto", fit)} />
  );

  if (!caption) return picture;
  return (
    <figure className={className}>
      {picture}
      {note && <figcaption className="mt-2 text-xs text-silt">{note}</figcaption>}
    </figure>
  );
}
