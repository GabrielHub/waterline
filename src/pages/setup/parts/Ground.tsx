import clsx from "clsx";
import type { CSSProperties } from "react";
import { flatUrl } from "../../../ui";

/** The line of a dune, as a share of the width and of the height. `shift` moves it along, so that no two are alike. */
const dune = (top: number, swell: number, shift: number): string => {
  const line = Array.from({ length: 25 }, (_, i) => {
    const u = i / 24;
    const y = top + (Math.sin(u * 4.4 + shift) + Math.sin(u * 10.3 + shift * 2.3) * 0.32) * swell;
    return `${(u * 100).toFixed(1)}% ${y.toFixed(1)}%`;
  });
  return `polygon(${line.join(", ")}, 100% 100%, 0% 100%)`;
};

interface LayerProps {
  material: string;
  /** Where its top lies, in percent from the top of the picture. */
  top?: number;
  shift?: number;
  className?: string;
}

/** Loose material as it lies on the bottom of a tank, grain by grain. */
export function Layer({ material, top = 26, shift = 0, className }: LayerProps) {
  const style: CSSProperties = {
    clipPath: dune(top, 9, shift),
    backgroundImage: `linear-gradient(rgb(255 255 255 / 0.1), rgb(20 14 10 / 0) 45%, rgb(20 14 10 / 0.34)), url(${flatUrl(material)})`,
    backgroundSize: "auto, 19rem auto",
  };
  return <span className={clsx("absolute inset-0 bg-water", className)} style={style} />;
}
