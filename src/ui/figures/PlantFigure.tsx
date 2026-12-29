import clsx from "clsx";
import { useState } from "react";
import { common } from "../../copy/common";
import type { Plant } from "../../data/schema";
import { Engraving } from "./Engraving";
import { pictureOf } from "./pictureOf";
import { usePlantImage } from "./plantImage";

interface PlantFigureProps {
  plant: Plant;
  decorative?: boolean;
  className?: string;
}

/** The plant from the side: a cut-out picture when there is one, else a hand-tinted engraving. */
export function PlantFigure({ plant, decorative = false, className }: PlantFigureProps) {
  const [lost, setLost] = useState<string | null>(null);
  const image = usePlantImage(plant);
  const photo = image && image.url !== lost ? image : null;
  const note = photo ? pictureOf(plant).note : common.figure.engraving;
  const alt = decorative ? "" : [plant.name, note].filter(Boolean).join(". ");
  if (!photo)
    return (
      <Engraving
        key={plant.id}
        sitter={plant}
        alt={alt}
        className={clsx("object-contain", className)}
      />
    );
  return (
    <img
      src={photo.url}
      alt={alt}
      width={640}
      height={Math.round(640 / photo.aspect)}
      loading="lazy"
      decoding="async"
      onError={() => setLost(photo.url)}
      className={clsx("object-contain", className)}
    />
  );
}
