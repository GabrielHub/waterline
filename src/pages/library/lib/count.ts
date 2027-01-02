import { library } from "../../../copy/library";
import type { LibraryKind } from "./paths";

const copy = library.index;

const COUNTED: Readonly<Record<LibraryKind, (n: number) => string>> = {
  species: copy.animals,
  plants: copy.plants,
  materials: copy.materials,
  equipment: copy.equipment,
  products: copy.products,
  problems: copy.problems,
  articles: copy.guides,
  glossary: copy.terms,
};

/** The title of a list: how many are in it, in words. */
export const countTitle = (kind: LibraryKind, n: number): string => COUNTED[kind](n);
