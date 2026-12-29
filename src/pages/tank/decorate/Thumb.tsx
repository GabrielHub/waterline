import clsx from "clsx";
import { Box } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useKb } from "../../../data";
import { PlantFigure } from "../../../ui";
import type { AssetEntry, AssetFolder } from "../../../ui/figures/assetIndex";
import { plantFor } from "./planOffer";
import { requestPicture } from "./thumbs";
import { filledPart } from "./trim";

interface ThumbProps {
  folder: Extract<AssetFolder, "plants" | "hardscape" | "decor" | "equipment">;
  entry: AssetEntry;
  className?: string;
  style?: CSSProperties;
}

/** What to show when there is neither a picture nor a model: a drawing for plants, a plain mark for the rest. */
function Fallback({ folder, entry }: Pick<ThumbProps, "folder" | "entry">) {
  const kb = useKb();
  const plant = folder === "plants" && kb ? plantFor(entry.id, entry, kb) : null;
  return plant ? (
    <PlantFigure plant={plant} decorative className="max-h-full" />
  ) : (
    <Box className="size-8 text-rim" strokeWidth={1.25} aria-hidden />
  );
}

/**
 * Picture of a model: the one that ships with it, else one taken on the spot once it scrolls into view. It stands on
 * the bottom of its box, also when there is empty space around it in the file.
 */
export function Thumb({ folder, entry, className, style }: ThumbProps) {
  const box = useRef<HTMLSpanElement>(null);
  const shipped = entry.thumb ? `${import.meta.env.BASE_URL}assets/${folder}/${entry.thumb}` : null;
  const [url, setUrl] = useState<string | null | undefined>(shipped ?? undefined);
  // Pictures with a known shape have been cut to it.
  const tight = url === shipped && entry.aspect !== undefined;
  const [part, setPart] = useState<string | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || url !== undefined) return;
    let forget = () => {};
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        forget();
        forget = isIntersecting ? requestPicture(folder, entry.id, setUrl) : () => {};
      },
      { rootMargin: "120px" },
    );
    observer.observe(el);
    return () => {
      forget();
      observer.disconnect();
    };
  }, [folder, entry.id, url]);

  return (
    <span
      ref={box}
      style={style}
      className={clsx("relative flex items-end justify-center", className)}
    >
      {url && !part && (
        <img
          src={url}
          alt=""
          draggable={false}
          onLoad={(event) => !tight && setPart(filledPart(event.currentTarget))}
          // A missing file is served as a page in development, so it fails here and not on the way.
          onError={() => setUrl(url === shipped ? undefined : null)}
          className={clsx(
            // Outside the flow, so that its own size never widens the shelf.
            "absolute inset-0 size-full object-contain object-bottom transition-opacity duration-300 starting:opacity-0",
            !tight && "opacity-0",
          )}
        />
      )}
      {url && part && (
        <svg
          viewBox={part}
          preserveAspectRatio="xMidYMax meet"
          className="absolute inset-0 size-full transition-opacity duration-300 starting:opacity-0"
          aria-hidden
        >
          <image href={url} />
        </svg>
      )}
      {url === null && <Fallback folder={folder} entry={entry} />}
    </span>
  );
}
