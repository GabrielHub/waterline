import MiniSearch from "minisearch";
import type { SearchResult } from "minisearch";
import type {
  Article,
  Equipment,
  GlossaryTerm,
  KbKind,
  Material,
  ModelParameter,
  Plant,
  Problem,
  Species,
} from "./schema";
import { singular, terms, words } from "./names";

export interface KbRecords {
  species: Species;
  plants: Plant;
  materials: Material;
  equipment: Equipment;
  problems: Problem;
  articles: Article;
  glossary: GlossaryTerm;
  parameters: ModelParameter;
}

export type KbData = { [K in KbKind]: KbRecords[K][] };

/** One search result. Switch on `kind` to get the right type for `item`. */
export type SearchHit<K extends KbKind = KbKind> = {
  [P in K]: {
    kind: P;
    id: string;
    title: string;
    /** Scientific name, category or first line, for the second row of a result. */
    subtitle: string;
    item: KbRecords[P];
    /** The strain that was asked for, when the query named one. */
    variety?: string;
    /** Set when the query is in its names, and not only in what is written about it. */
    named?: "in-full" | "in-part";
    score: number;
  };
}[K];

export const KB_KINDS: readonly KbKind[] = [
  "species",
  "plants",
  "materials",
  "equipment",
  "problems",
  "articles",
  "glossary",
  "parameters",
];

interface Doc {
  key: string;
  kind: KbKind;
  title: string;
  names: string;
  latin: string;
  tags: string;
  body: string;
}

const NAMES = ["title", "names", "latin"];
const NAME_FIELDS = new Set(NAMES);

/** Question words carry no meaning here and would match every article. */
const STOP = new Set(
  "a an and are as at be been but by can could did do doe does for from get had has have he her how i if in into is it its just me my of on or our she should so some than that the their them then there these they this to too use want was we were what when where which who why will with would you your"
    .split(" ")
    .map(singular),
);

const label = (slug: string): string => {
  const text = slug.replaceAll("-", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const lines = (...parts: (string | readonly string[])[]): string => parts.flat().join("\n");

export function titleOf<K extends KbKind>(kind: K, item: KbRecords[K]): string {
  if (kind === "glossary") return (item as GlossaryTerm).term;
  if (kind === "articles") return (item as Article).title;
  return (item as Exclude<KbRecords[KbKind], GlossaryTerm | Article>).name;
}

type Describe = {
  [K in KbKind]: (r: KbRecords[K]) => {
    subtitle: string;
    names: string;
    latin: string;
    tags: string;
    body: string;
  };
};

const describe: Describe = {
  species: (r) => ({
    subtitle: r.scientific,
    names: lines(r.aliases, r.varieties),
    latin: r.scientific,
    tags: lines(r.group, r.kind, r.flags, r.temperament, r.difficulty, r.diet, r.levels, r.covers),
    body: lines(r.origin, r.compatibility, r.care, r.groupNote, r.foods),
  }),
  plants: (r) => ({
    subtitle: r.scientific,
    names: lines(r.aliases),
    latin: r.scientific,
    tags: lines(
      r.form,
      r.placement,
      r.difficulty,
      r.colour,
      `${r.light} light`,
      `${r.growth} growth`,
    ),
    body: lines(r.care, r.problems, r.propagation),
  }),
  materials: (r) => ({
    subtitle: label(r.type),
    names: lines(r.aliases),
    latin: "",
    tags: lines(r.type),
    body: lines(r.bestFor, r.avoidWhen, r.prep),
  }),
  equipment: (r) => ({
    subtitle: label(r.category),
    names: "",
    latin: "",
    tags: r.category,
    body: lines(r.summary, r.bestFor, r.drawbacks, r.sizing, r.maintenance),
  }),
  problems: (r) => ({
    subtitle: label(r.category),
    names: lines(r.aliases, r.signs),
    latin: "",
    tags: r.category,
    body: lines(r.cause, r.firstSteps, r.treatment, r.prevention),
  }),
  articles: (r) => ({
    subtitle: r.summary,
    names: lines(r.questions),
    latin: "",
    tags: lines(r.category, r.tags),
    body: lines(
      r.summary,
      r.sections.flatMap((s) => [s.heading, s.body]),
    ),
  }),
  glossary: (r) => ({ subtitle: r.definition, names: "", latin: "", tags: "", body: r.definition }),
  parameters: (r) => ({
    subtitle: `${r.value} ${r.unit}`,
    names: "",
    latin: "",
    tags: "model constant",
    body: lines(r.usedFor, r.derivation),
  }),
};

export interface SearchIndex {
  /** Indexes more records for about this long. Returns true once everything is searchable. */
  build(budgetMs: number): boolean;
  search<K extends KbKind = KbKind>(
    query: string,
    kinds?: readonly K[],
    limit?: number,
  ): SearchHit<K>[];
}

/**
 * Full text over every kind of record. Indexing takes a few hundred milliseconds in total, so it can be done
 * in slices while the page is idle. A search that comes first finishes the job.
 */
export function buildSearch(
  data: KbData,
  lookup: <K extends KbKind>(kind: K, id: string) => KbRecords[K] | undefined,
): SearchIndex {
  const index = new MiniSearch<Doc>({
    idField: "key",
    fields: ["title", "names", "latin", "tags", "body"],
    storeFields: ["kind"],
    tokenize: (text, field) =>
      // A missing field name means MiniSearch is reading the query.
      field === undefined || NAME_FIELDS.has(field) ? [...terms(text)] : words(text),
    processTerm: (term) => (STOP.has(term) ? null : term),
    searchOptions: {
      boost: { title: 6, names: 3.5, latin: 3, tags: 1.5, body: 1 },
      fuzzy: (term) => (term.length > 4 ? 0.2 : false),
      prefix: (term, i, all) => term.length > 2 || i === all.length - 1,
      weights: { fuzzy: 0.3, prefix: 0.5 },
    },
  });
  const waiting: (() => void)[] = [];
  const collect = <K extends KbKind>(kind: K): void => {
    for (const item of data[kind] as KbRecords[K][])
      waiting.push(() => {
        const { names, latin, tags, body } = describe[kind](item);
        index.add({
          key: `${kind}:${item.id}`,
          kind,
          title: titleOf(kind, item),
          names,
          latin,
          tags,
          body,
        });
      });
  };
  for (const kind of KB_KINDS) collect(kind);
  let next = 0;
  const build = (budgetMs: number): boolean => {
    const end = performance.now() + budgetMs;
    while (next < waiting.length && performance.now() < end) waiting[next++]();
    return next >= waiting.length;
  };

  const toHit = <K extends KbKind>(r: SearchResult, named: boolean): SearchHit<K> | null => {
    const kind = r.kind as K;
    const item = lookup(kind, String(r.id).slice(kind.length + 1));
    if (!item) return null;
    return {
      kind,
      id: item.id,
      title: titleOf(kind, item),
      subtitle: describe[kind](item).subtitle,
      item,
      ...(named ? { named: "in-part" } : {}),
      score: r.score,
    } as SearchHit<K>;
  };

  return {
    build,
    search<K extends KbKind = KbKind>(
      query: string,
      kinds?: readonly K[],
      limit = 20,
    ): SearchHit<K>[] {
      if (!query.trim()) return [];
      build(Infinity);
      const wanted = kinds && new Set<KbKind>(kinds);
      const filter = wanted ? (r: SearchResult) => wanted.has(r.kind as KbKind) : undefined;
      // Records that match every word come first; partial matches fill the rest of the list.
      const all = index.search(query, { combineWith: "AND", filter });
      const seen = new Set(all.map((r) => String(r.id)));
      const partial =
        all.length < limit
          ? index
              .search(query, { combineWith: "OR", filter })
              .filter((r) => !seen.has(String(r.id)))
          : [];
      // Typing mistakes count only where nothing is spelled that way.
      const inNames = { fields: NAMES, combineWith: "AND", filter } as const;
      const exact = index.search(query, { ...inNames, fuzzy: false });
      const named = new Set((exact.length ? exact : index.search(query, inNames)).map((r) => r.id));
      return [...all, ...partial]
        .slice(0, limit)
        .map((r) => toHit<K>(r, named.has(r.id)))
        .filter((h) => h !== null);
    },
  };
}
