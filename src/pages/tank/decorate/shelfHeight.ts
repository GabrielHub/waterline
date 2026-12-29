import type { CSSProperties } from "react";

/** Height of a picture on the shelf as a part of the shelf's own, and its width from its shape. */
export const shelfHeight = (part: number, aspect: number): CSSProperties => ({
  height: `calc(var(--shelf) * ${part.toFixed(3)})`,
  aspectRatio: aspect.toFixed(3),
});
