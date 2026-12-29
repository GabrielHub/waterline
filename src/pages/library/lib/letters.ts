import type { GlossaryTerm } from "../../../data";

/** Terms by first letter, in alphabetical order. Names that start with a digit come first, under "0-9". */
export function byLetter(terms: readonly GlossaryTerm[]): ReadonlyMap<string, GlossaryTerm[]> {
  const groups = new Map<string, GlossaryTerm[]>();
  const sorted = [...terms].sort((a, b) => a.term.localeCompare(b.term, "en", { numeric: true }));
  for (const term of sorted) {
    const first = term.term
      .normalize("NFD")
      .replace(/[^A-Za-z0-9]/g, "")
      .charAt(0)
      .toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : "0-9";
    groups.set(letter, [...(groups.get(letter) ?? []), term]);
  }
  return new Map([...groups].sort(([a], [b]) => a.localeCompare(b)));
}

export const letterId = (letter: string): string => `letter-${letter.toLowerCase()}`;
