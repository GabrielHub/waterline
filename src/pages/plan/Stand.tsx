import clsx from "clsx";
import { Children } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { SceneSpec } from "../../domain/types";
import { flatUrl, useAssetIndex, useNear } from "../../ui";
import "./stand.css";

/** Dark words are read more easily than light ones on everything brighter than this, 0 to 1. */
const BRIGHT = 0.2;

/** How much light a colour gives back, 0 to 1. */
function brightness(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => (Number.parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.21 * r + 0.72 * g + 0.07 * b;
}

interface StandProps {
  stand: SceneSpec["stand"];
  /** One for each front, side by side where there is room. */
  children: ReactNode;
}

/** What the tank stands on, in the shape and the materials that were chosen for it, seen from the front. */
export function Stand({ stand, children }: StandProps) {
  const { style, material, accent } = stand;
  const materials = useAssetIndex("materials");
  const [root, near] = useNear<HTMLElement>();
  const swatch = materials.get(material)?.swatch ?? "#6d402b";
  // Between the legs of a frame lies the room.
  const open = style === "frame";
  const picture = (id: string) => (near ? `url("${flatUrl(id)}")` : "none");
  return (
    <section
      ref={root}
      data-band
      data-stand={style}
      className={clsx(
        open || brightness(swatch) > BRIGHT ? "air" : "bed",
        "plan-furniture relative",
      )}
      style={
        {
          "--body": picture(material),
          "--body-colour": swatch,
          "--fitting": picture(accent),
          "--fitting-colour": materials.get(accent)?.swatch ?? "#8a7340",
        } as CSSProperties
      }
    >
      <span aria-hidden className="plan-board" />
      <div className="plan-fronts">
        {Children.map(children, (child) => (
          <div className="plan-front">{child}</div>
        ))}
      </div>
      <span aria-hidden className={open ? "plan-board plan-shelf" : "plan-foot"} />
    </section>
  );
}
