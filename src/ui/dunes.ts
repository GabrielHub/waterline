/** How far the ground rises over the upper edge of its band, px. The same as the inset of .wl-ground. */
export const RISE = 32;

/** Height of its two low dunes at a place across the window, from 0 to 1, in px over the upper edge of the band. */
export const duneAt = (across: number): number =>
  RISE - (17 + Math.sin(across * 5.1 + 0.6) * 11 + Math.sin(across * 11.7 + 2) * 4);
