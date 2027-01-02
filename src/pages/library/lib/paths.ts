import type { KbKind } from "../../../data";

/** Everything with a page of its own. Model constants are listed on the method page instead. */
export type LibraryKind = Exclude<KbKind, "parameters">;

const SEGMENTS: Readonly<Record<LibraryKind, string>> = {
  species: "animals",
  plants: "plants",
  materials: "materials",
  equipment: "equipment",
  products: "products",
  problems: "health",
  articles: "guides",
  glossary: "glossary",
};

export const LIBRARY_KINDS = Object.keys(SEGMENTS) as LibraryKind[];

export const libraryPath = (kind: LibraryKind, id?: string): string =>
  id ? `/library/${SEGMENTS[kind]}/${id}` : `/library/${SEGMENTS[kind]}`;

/** Accepts the address used in links and the knowledge base's own name for a kind. */
export const kindFrom = (segment: string | undefined): LibraryKind | null =>
  LIBRARY_KINDS.find((kind) => SEGMENTS[kind] === segment || kind === segment) ?? null;

export const searchPath = (query: string): string => `/library?q=${encodeURIComponent(query)}`;
