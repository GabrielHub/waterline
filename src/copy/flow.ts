const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What to do for fish from still water in a tank that needs a stronger filter. The plan, the tools and Ask say the same. */
export const calmOutlet = (animals: string): string =>
  `${cap(animals)} prefer a gentle current. Aim the outlet at the glass or fit a spray bar.`;
