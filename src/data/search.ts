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
  Product,
  Species,
} from "./schema";
import type { Asked } from "./classes";
import { classIn, couldName, isEquipmentOf, isProductOf, meant } from "./classes";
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
  products: Product;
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
  "products",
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
  products: (r) => ({
    subtitle: label(r.kind),
    names: lines(r.aliases, r.brand, r.model),
    latin: "",
    // What it treats, so that "ich medicine" finds it, though the box may not say so.
    tags: lines(label(r.kind), r.active ?? [], (r.treats ?? []).map(label)),
    body: lines(r.summary, r.goodFor, r.watchOut),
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

const SHORT_WORD = /\b[a-z]{4}\b/i;
const oneSlip = (term: string): number | false =>
  term.length > 4 ? 0.2 : term.length === 4 ? 1 : false;

const makeIndex = (): MiniSearch<Doc> =>
  new MiniSearch<Doc>({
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

/** A name without spaces and signs, so that "ich x", "Ich-X" and "ichx" are the same. */
const compact = (text: string): string =>
  text
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");

/** Names a product goes by. Its model alone is one of them. */
const spelled = (p: Product): string[] => [p.name, p.model, `${p.brand} ${p.model}`, ...p.aliases];

const hasAll = (have: readonly string[], asked: readonly string[]): boolean =>
  asked.length > 0 && asked.every((word) => have.includes(word));
/** The same while the last word is still being typed. Figures have to be whole: "50" is not "500". */
const startsAll = (have: readonly string[], asked: readonly string[]): boolean =>
  asked.length > 0 &&
  asked.every(
    (word, i) =>
      have.includes(word) ||
      (i === asked.length - 1 &&
        word.length > 2 &&
        !/^\d/.test(word) &&
        have.some((w) => w.startsWith(word))),
  );

/** "Ich medicine" and "ich treatment" ask what helps, even where a box is also called that. */
const ASKS_FOR_HELP = new Set("cure medication medicine med remedy treatment treat".split(" "));
/** A name, and whatever stands in brackets behind it, each as words: "Ich (white spot disease)". */
const calledBy = ({ name, aliases }: Problem): (readonly string[])[] =>
  [...name.split(/[(),]/), ...aliases].map(terms).filter((called) => called.length > 0);
/** Whether the words stand in it side by side. */
const contains = (text: readonly string[], phrase: readonly string[]): boolean =>
  text.some((_, i) => phrase.every((word, n) => text[i + n] === word));

/** Places at the top that products leave to everything else with the words in its title. */
const KEPT_FREE = 3;
/** With many such titles, products wait no longer than this. */
const LONGEST_WAIT = 8;
/** Records of a class that lead when it is asked for, and the products after them. The rest stand further down. */
const RECORDS = 6;
const EXAMPLES = 4;

type AnyHit = SearchHit;
interface Found {
  hits: AnyHit[];
  /** How many of them, from the start, hold every word of the search. */
  whole: number;
}

/**
 * Full text over every kind of record. Indexing takes a few hundred milliseconds in total, so it can be done
 * in slices while the page is idle. A search that comes first finishes the job.
 *
 * Products have an index of their own. There are hundreds, and each repeats the words of animals, plants and faults,
 * so they would push those out of ordinary searches and change how much every word counts. `together` says where
 * they stand among the others.
 */
export function buildSearch(
  data: KbData,
  lookup: <K extends KbKind>(kind: K, id: string) => KbRecords[K] | undefined,
): SearchIndex {
  const index = makeIndex();
  const shop = makeIndex();
  const waiting: (() => void)[] = [];
  /** Every name of a product, with the ids it can stand for. */
  const sold = new Map<string, string[]>();
  const collect = <K extends KbKind>(kind: K): void => {
    for (const item of data[kind] as KbRecords[K][])
      waiting.push(() => {
        const { names, latin, tags, body } = describe[kind](item);
        const title = titleOf(kind, item);
        const key = `${kind}:${item.id}`;
        (kind === "products" ? shop : index).add({ key, kind, title, names, latin, tags, body });
        if (kind === "products")
          for (const name of new Set(spelled(item as Product).map(compact)))
            sold.set(name, [...(sold.get(name) ?? []), item.id]);
      });
  };
  for (const kind of KB_KINDS) collect(kind);
  let next = 0;
  const build = (budgetMs: number): boolean => {
    const end = performance.now() + budgetMs;
    while (next < waiting.length && performance.now() < end) waiting[next++]();
    return next >= waiting.length;
  };

  const hitOf = (kind: KbKind, id: string, named: boolean, score: number): AnyHit | null => {
    const item = lookup(kind, id);
    if (!item) return null;
    return {
      kind,
      id: item.id,
      title: titleOf(kind, item),
      subtitle: (describe[kind] as (r: typeof item) => { subtitle: string })(item).subtitle,
      item,
      ...(named ? { named: "in-part" } : {}),
      score,
    } as AnyHit;
  };

  /** What kind of thing a product is, or the first problem that a medicine is sold for. */
  const aboutIt = (hit: AnyHit): AnyHit[] => {
    if (hit.kind !== "products" || hit.named !== "in-full") return [];
    const { equipmentId, treats } = hit.item;
    return [
      (equipmentId && hitOf("equipment", equipmentId, false, 0)) || [],
      (treats?.[0] && hitOf("problems", treats[0], false, 0)) || [],
    ].flat();
  };

  /** What one index has, best first. Records that match every word lead; partial matches fill the rest of the list. */
  const find = (
    from: MiniSearch<Doc>,
    query: string,
    filter: ((r: SearchResult) => boolean) | undefined,
    limit: number,
  ): Found => {
    let all = from.search(query, { combineWith: "AND", filter });
    // A slip in a short word, such as "gupy", counts only where nothing at all is spelled like it.
    if (!all.length && SHORT_WORD.test(query))
      all = from.search(query, { fields: NAMES, combineWith: "AND", filter, fuzzy: oneSlip });
    const seen = new Set(all.map((r) => String(r.id)));
    const partial =
      all.length < limit
        ? from.search(query, { combineWith: "OR", filter }).filter((r) => !seen.has(String(r.id)))
        : [];
    // Typing mistakes count only where nothing is spelled that way.
    const inNames = { fields: NAMES, combineWith: "AND", filter, fuzzy: oneSlip } as const;
    const exact = from.search(query, { ...inNames, fuzzy: false });
    const named = new Set((exact.length ? exact : from.search(query, inNames)).map((r) => r.id));
    const hits = [...all, ...partial].slice(0, limit).flatMap((r) => {
      const kind = r.kind as KbKind;
      return hitOf(kind, String(r.id).slice(kind.length + 1), named.has(r.id), r.score) ?? [];
    });
    return { hits, whole: all.length };
  };

  type Wants = (kind: KbKind) => boolean;

  /** The records of the class a search asks for: "heater", or "canister filter" where the title says canister. */
  function membersOf(asked: Asked | null, wants: Wants, products: readonly AnyHit[]): AnyHit[] {
    if (!asked) return [];
    const { of, phrase, rest } = asked;
    const says = (...texts: string[]): boolean =>
      !rest.length || hasAll(terms(texts.join(" ")), rest);
    // Two words say more than one: "test strips" are not any test, and "shrimp food" is not frozen brine shrimp.
    const called = [...phrase, ...rest];
    const isCalled = (e: Equipment): number =>
      called.length > 1 ? Number(hasAll(terms(e.name), called)) : 0;
    const soldAs = (e: Equipment): number =>
      data.products.filter((p) => p.equipmentId === e.id).length;
    const equipment = data.equipment
      .filter((e) => wants("equipment") && isEquipmentOf(of, e) && says(e.name))
      // What shops have most of.
      .sort((a, b) => isCalled(b) - isCalled(a) || soldAs(b) - soldAs(a))
      .slice(0, RECORDS)
      .sort((a, b) => (of.sized ? a.forTankL[0] - b.forTankL[0] : 0))
      .flatMap((e) => hitOf("equipment", e.id, true, 0) ?? []);
    const term =
      of.term && !rest.length && wants("glossary") ? hitOf("glossary", of.term, true, 0) : null;
    const treated = (hit: AnyHit): number =>
      hit.kind === "products" ? (hit.item.treats?.length ?? 0) : 0;
    const examples = products
      .filter(
        (hit) =>
          hit.kind === "products" &&
          isProductOf(of, hit.item) &&
          says(
            hit.title,
            ...hit.item.aliases,
            ...(hit.item.treats ?? []),
            lookup("equipment", hit.item.equipmentId ?? "")?.name ?? "",
          ),
      )
      .sort((a, b) => treated(b) - treated(a));
    const records = term ? [term, ...equipment] : equipment;
    return [...records, ...examples.slice(0, records.length ? EXAMPLES : undefined)];
  }

  /** Products named in full, by the whole search or, brand and all, inside a longer one. */
  function namedIn(query: string): { whole: readonly string[]; inside: readonly string[] } {
    const parts =
      query
        .toLowerCase()
        .replace(/&/g, "and")
        .match(/[a-z0-9]+/g) ?? [];
    const inside = parts.flatMap((_, from) =>
      parts.slice(from + 1).flatMap((__, n) => {
        const name = parts.slice(from, from + n + 2).join("");
        return (sold.get(name) ?? []).filter((id) => {
          const product = lookup("products", id);
          return product && name.startsWith(compact(product.brand));
        });
      }),
    );
    return { whole: sold.get(parts.join("")) ?? [], inside };
  }

  const brandIn = (query: string, ids: readonly string[]): boolean =>
    ids.some((id) => {
      const brand = lookup("products", id)?.brand;
      return brand !== undefined && compact(query).startsWith(compact(brand));
    });

  /** The problems that medicines are sold or bought for, with what they are called. */
  let illnesses: { id: string; called: (readonly string[])[] }[] | undefined;
  const illnessesIn = (query: string): string[] => {
    if (!illnesses) {
      const ids = new Set(data.products.flatMap((p) => [...(p.treats ?? []), ...(p.notFor ?? [])]));
      illnesses = data.problems
        .filter((p) => ids.has(p.id))
        .map((p) => ({ id: p.id, called: calledBy(p) }));
    }
    const asked = terms(query);
    return illnesses
      .filter(({ called }) => called.some((phrase) => contains(asked, phrase)))
      .map(({ id }) => id);
  };

  /** So many animals may stand before an illness that the search names as well. */
  const MOST_BEFORE = 3;

  /**
   * Whoever names an illness gets its page before any medicine. It says what to do first, and which of the medicines
   * harm the tank that is open. Only the name of a medicine leads to that medicine: "ich-x", "ick guard".
   */
  function illnessFirst(query: string, order: AnyHit[], isWhole: boolean): AnyHit[] {
    const at = order.findIndex((hit) => hit.kind === "products" && hit.item.kind === "medicine");
    const ids = illnessesIn(query);
    if (!order.length || (at < 0 && !ids.length)) return order;
    const asked = terms(query);
    const medicine = at < 0 ? null : order[at];
    const named = new Set(
      data.problems.filter((p) => ids.includes(p.id)).flatMap((p) => calledBy(p).flat()),
    );
    const isOnly = data.problems.some(
      (p) =>
        ids.includes(p.id) && calledBy(p).some((phrase) => phrase.join(" ") === asked.join(" ")),
    );
    const isBox =
      medicine !== null &&
      (brandIn(query, [medicine.id]) ||
        (!asked.some((word) => ASKS_FOR_HELP.has(word)) && isWhole) ||
        // Something in the search has to be about the box and not about the illness: "super" in "super ick cure".
        (hasAll(terms(medicine.title), asked) &&
          asked.some((word) => !ASKS_FOR_HELP.has(word) && !named.has(word))));
    if (isBox && !isOnly) return order;
    // A guide or another illness that shares a word with the search comes after it too, unless the search is its title.
    const before = order.findIndex(
      (hit, i) =>
        i === at ||
        // So many animals are called a betta that "betta dropsy" would not get to the illness. "Blue velvet" is a shrimp.
        (i === MOST_BEFORE && ids.length > 0 && !order[0].named) ||
        ((hit.kind === "articles" || hit.kind === "problems") &&
          !ids.includes(hit.id) &&
          !hasAll(terms(hit.title), asked)),
    );
    if (before < 0) return order;
    const { score } = order[Math.max(0, before - 1)];
    const pages = ids.flatMap((id) => hitOf("problems", id, true, score) ?? []);
    const late = pages.filter(
      ({ id }) => !order.slice(0, before).some((hit) => hit.kind === "problems" && hit.id === id),
    );
    // Other words in the search, such as "betta", can keep out every medicine that is sold for the illness.
    const treating = data.products.filter((p) => p.treats?.some((id) => ids.includes(id)));
    const isThere = order
      .slice(0, 5)
      .some((hit) => hit.kind === "products" && treating.some(({ id }) => id === hit.id));
    const sold =
      isThere || !medicine
        ? []
        : treating.slice(0, 2).flatMap(({ id }) => hitOf("products", id, true, score) ?? []);
    const moved = new Set([...late, ...sold].map(({ kind, id }) => `${kind}:${id}`));
    return [
      ...order.slice(0, before),
      ...late,
      ...sold,
      ...order.slice(before).filter(({ kind, id }) => !moved.has(`${kind}:${id}`)),
    ];
  }

  /**
   * Puts the products among the others. One that is asked for by its full name leads. A class of thing comes before
   * everything about it. Otherwise whatever has the words in its title goes first, and products only lead when nothing
   * else is called that: "castle", "eheim".
   */
  function together(
    query: string,
    wants: Wants,
    { hits: others, whole: matching }: Found,
    { hits: products }: Found,
  ): AnyHit[] {
    const { whole, inside } = wants("products") ? namedIn(query) : { whole: [], inside: [] };
    const inFull = (ids: readonly string[]): AnyHit[] =>
      ids.flatMap((id) => {
        const hit = hitOf("products", id, true, 0);
        return hit ? { ...hit, named: "in-full" as const } : [];
      });
    const words = meant(terms(query)).filter((word) => !STOP.has(word));
    const inTitle = (hit: AnyHit): boolean =>
      startsAll(
        terms(hit.kind === "products" ? `${hit.title} ${label(hit.item.kind)}` : hit.title),
        words,
      );
    const titled = others.filter(inTitle).length;
    const asked = classIn(query);
    const isClass = asked !== null && !asked.rest.length;
    // A box may be called "Water conditioner", "Blackwater" or "Pool filter sand", and those are other things first.
    const lead =
      whole.length && !isClass && (!titled || brandIn(query, whole))
        ? inFull(whole)
        : membersOf(asked, wants, products);
    const named = others.some((hit) => hit.named);
    const wanted = inFull([...inside, ...whole]);
    if (couldName(words))
      wanted.push(
        // A word in the title of a product weighs more than one in what people also call it.
        ...products.filter(inTitle),
        ...products.filter(
          (hit) =>
            (!named && hit.named) ||
            (hit.kind === "products" &&
              // "Malachite green" asks for the bottles that it is in.
              [...hit.item.aliases, ...(hit.item.active ?? [])].some((a) =>
                startsAll(terms(a), words),
              )),
        ),
      );
    const leads = !titled && (!named || wanted.some(inTitle) || inside.length > 0);
    const wait = leads ? 0 : Math.min(LONGEST_WAIT, Math.max(KEPT_FREE, titled));

    // Pages sort by score and leave out what is far below the best. So the others keep their own, and products get
    // one that puts them in their place.
    const scores = others.map((hit) => hit.score).sort((a, b) => b - a);
    const best = scores[0] ?? products[0]?.score ?? 0;
    const placed = new Set<string>();
    const order: AnyHit[] = [];
    const put = (hits: readonly AnyHit[], score?: number): void => {
      for (const hit of hits) {
        const key = `${hit.kind}:${hit.id}`;
        if (placed.has(key)) continue;
        placed.add(key);
        order.push(score === undefined ? hit : { ...hit, score });
      }
    };
    put(lead, best);
    put(
      lead.flatMap(aboutIt).filter((hit) => wants(hit.kind)),
      best,
    );
    put(others.slice(0, wait));
    put(wanted, wait ? (scores[Math.min(wait, scores.length) - 1] ?? best) : best);
    // Whoever types the name of one thing does not want all else with a 50 in it.
    put(lead[0]?.named === "in-full" ? others.slice(0, matching) : others);
    put(products, scores.at(-1) ?? best);
    return wants("problems") ? illnessFirst(query, order, whole.length > 0) : order;
  }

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
      const wants = (kind: KbKind): boolean => !wanted || wanted.has(kind);
      const filter = wanted ? (r: SearchResult) => wanted.has(r.kind as KbKind) : undefined;
      const others = find(index, query, filter, limit);
      const products = wants("products")
        ? find(shop, query, undefined, limit)
        : { hits: [], whole: 0 };
      return together(query, wants, others, products).slice(0, limit) as SearchHit<K>[];
    },
  };
}
