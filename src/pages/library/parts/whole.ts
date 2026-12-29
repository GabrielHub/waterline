/** Keeps a figure and its unit on one line: "16 gal" never ends a line with 16. */
export const whole = (measure: string): string => measure.replaceAll(" ", "\u00a0");
