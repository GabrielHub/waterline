/**
 * The largest scale, in px per cm, at which a row of things fits a width. Every label needs a minimum of room, so small
 * things do not shrink the row. Never below `min`: then the row scrolls instead.
 */
export function scaleToFit(
  sizesCm: readonly number[],
  { width, gap, label, min, max }: Record<"width" | "gap" | "label" | "min" | "max", number>,
): number {
  const free = width - gap * (sizesCm.length - 1);
  const needs = (scale: number): number =>
    sizesCm.reduce((sum, cm) => sum + Math.max(label, cm * scale), 0);
  let scale = max;
  while (scale > min && needs(scale) > free) scale -= 0.25;
  return Math.max(min, scale);
}
