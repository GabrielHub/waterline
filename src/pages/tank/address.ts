/** Sections of Decorate, in the order a tank is built: what goes in it, the tank itself, then what is around it. */
export const SECTIONS = [
  "scapes",
  "plants",
  "rocks",
  "wood",
  "ornaments",
  "equipment",
  "ground",
  "water",
  "tank",
  "light",
  "room",
  "stand",
] as const;
export type Section = (typeof SECTIONS)[number];

const KEY = "decorate";

/** The tank page with Decorate open at a section. */
export const decorateUrl = (section: Section): string => `/?${KEY}=${section}`;

/** The section an address asks for, or undefined, and the address without that wish. */
export function takeSection(params: URLSearchParams): {
  section: Section | undefined;
  rest: URLSearchParams;
} {
  const wanted = params.get(KEY);
  const rest = new URLSearchParams(params);
  rest.delete(KEY);
  return { section: SECTIONS.find((id) => id === wanted), rest };
}
