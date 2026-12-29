import type { Article, GlossaryTerm, Kb } from "../../../data";

/** Finds a glossary term in running text, whole and also in the plural. Null for names too short to search for. */
function patternFor(term: GlossaryTerm): RegExp | null {
  const name = term.term.replace(/\s*\([^)]*\)/g, "").trim();
  if (name.length < 2) return null;
  const isCode = /^[A-Z0-9]{2,5}$/.test(name);
  const pattern = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`\\b${pattern}(?:s|es)?\\b`, isCode ? "g" : "gi");
}

/** Words from the glossary that a text uses, in reading order. Longest names first, so "GH" does not hide in another. */
export function termsIn(
  text: string,
  terms: readonly GlossaryTerm[],
  limit: number,
): GlossaryTerm[] {
  return terms
    .flatMap((term) => {
      const pattern = patternFor(term);
      const at = pattern ? text.search(pattern) : -1;
      return at >= 0 ? [{ term, at }] : [];
    })
    .sort((a, b) => b.term.term.length - a.term.term.length || a.at - b.at)
    .slice(0, limit)
    .sort((a, b) => a.at - b.at)
    .map((found) => found.term);
}

/** Guides that use a word, the ones that use it most first. */
export function guidesUsing(kb: Kb, term: GlossaryTerm, limit: number): Article[] {
  const pattern = patternFor(term);
  if (!pattern) return [];
  return kb.articles
    .map((guide) => {
      const text = [guide.title, ...guide.sections.map((s) => s.body)].join("\n");
      return { guide, uses: text.match(pattern)?.length ?? 0 };
    })
    .filter(({ uses }) => uses > 0)
    .sort((a, b) => b.uses - a.uses || a.guide.title.localeCompare(b.guide.title))
    .slice(0, limit)
    .map(({ guide }) => guide);
}
