import type { CSSProperties } from "react";

/**
 * For a stage whose content a script lays out in px: give it the class `wl-drawn` and spread this into its style.
 * On paper it keeps that layout and shrinks as a whole to the width of the sheet.
 */
export const drawnAt = (width: number, height: number): CSSProperties =>
  ({ "--drawn": `${Math.max(1, width)}px`, "--drawn-height": `${height}px` }) as CSSProperties;
