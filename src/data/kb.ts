import { learnShortNames } from "../domain/names";
import type { Material, Plant, Species } from "./schema";
import type { KbKind } from "./schema";
import { NameIndex } from "./names";
import type { Mention, NameMatch } from "./names";
import { buildSearch, KB_KINDS, titleOf } from "./search";
import type { KbData, KbRecords, SearchHit, SearchIndex } from "./search";

export interface Kb extends Readonly<KbData> {
  speciesById: ReadonlyMap<string, Species>;
  plantsById: ReadonlyMap<string, Plant>;
  materialsById: ReadonlyMap<string, Material>;
  equipmentById: ReadonlyMap<string, KbRecords["equipment"]>;
  problemsById: ReadonlyMap<string, KbRecords["problems"]>;
  articlesById: ReadonlyMap<string, KbRecords["articles"]>;
  glossaryById: ReadonlyMap<string, KbRecords["glossary"]>;
  parametersById: ReadonlyMap<string, KbRecords["parameters"]>;
  productsById: ReadonlyMap<string, KbRecords["products"]>;
  /** Lookup when the kind is only known at run time. */
  get<K extends KbKind>(kind: K, id: string): KbRecords[K] | undefined;
  /**
   * Full text search with prefixes and small typing mistakes. Best match first. Model constants ("parameters")
   * are left out unless asked for by kind.
   */
  search<K extends KbKind = KbKind>(
    query: string,
    kinds?: readonly K[],
    limit?: number,
  ): SearchHit<K>[];
  /** Does search preparation for about this long and returns true when none is left. Optional: searching works without it. */
  prepare(budgetMs: number): boolean;
  /** Resolves a typed name, trade name, plural, L-number or strain: "neons", "cobra guppy", "L046". */
  findSpecies(text: string): NameMatch<Species> | null;
  findPlant(text: string): NameMatch<Plant> | null;
  findMaterial(text: string): NameMatch<Material> | null;
  /** Every animal and plant named inside a longer question, in reading order. */
  mentions(text: string): { species: Mention<Species>[]; plants: Mention<Plant>[] };
}

/** What the planning rules need. Tests can pass a small object instead of a whole knowledge base. */
export type KbFacts = Pick<Kb, "speciesById" | "plantsById" | "materialsById" | "parametersById">;

/** Ranks records that share a name: cheap, easy, small animals are what most people mean. */
function commonness(s: Species): number {
  const price = (s.priceUsd[0] + s.priceUsd[1]) / 2;
  const ease = { easy: 2, moderate: 1, advanced: 0 }[s.difficulty];
  let score = ease - 0.5 * Math.log2(price + 1) - 0.3 * Math.log2(s.minTankL / 40 + 1);
  score += Math.min(1, (s.covers.length + s.varieties.length) * 0.1);
  if (s.flags.includes("not-recommended")) score -= 3;
  if (s.flags.includes("wild-caught") || s.flags.includes("hybrid")) score -= 0.5;
  return score;
}

/** An index of names is made once for a list, however many views of the library share the list. */
function perList<R, T>(make: (rows: readonly R[]) => T): (rows: readonly R[]) => T {
  const made = new WeakMap<readonly R[], T>();
  return (rows) => {
    const known = made.get(rows) ?? make(rows);
    made.set(rows, known);
    return known;
  };
}

const animalNames = perList(
  (rows: readonly Species[]) =>
    new NameIndex(
      rows,
      (s) => ({
        ...s,
        aliases: s.shortName ? [...s.aliases, s.shortName] : s.aliases,
        slugs: s.covers,
        groups: [s.kind, s.scientific.split(" ")[0]],
        commonness: commonness(s),
      }),
      { shortNames: true },
    ),
);
const plantNames = perList(
  (rows: readonly Plant[]) =>
    new NameIndex(rows, (p) => ({
      ...p,
      varieties: [],
      slugs: [],
      groups: [p.scientific.split(" ")[0]],
      commonness: { easy: 2, moderate: 1, advanced: 0 }[p.difficulty] - p.priceUsd[0] / 20,
    })),
);
const materialNames = perList(
  (rows: readonly Material[]) =>
    new NameIndex(rows, (m) => ({
      ...m,
      scientific: "",
      varieties: [],
      slugs: [],
      groups: [m.type],
      commonness: -m.priceUsdPerKg[0],
    })),
);

const READING_KINDS = KB_KINDS.filter((k) => k !== "parameters");

const byId = <T extends { id: string }>(rows: readonly T[]): Map<string, T> =>
  new Map(rows.map((r) => [r.id, r]));

const once = <T>(make: () => T): (() => T) => {
  let value: T | undefined;
  return () => (value ??= make());
};

/**
 * @param whole The search over the whole library, where these records are only a part of it. Null until it is made.
 */
export function createKb(data: KbData, whole?: () => SearchIndex | null): Kb {
  learnShortNames(data.species);
  const maps: { [K in KbKind]: ReadonlyMap<string, KbRecords[K]> } = {
    species: byId(data.species),
    plants: byId(data.plants),
    materials: byId(data.materials),
    equipment: byId(data.equipment),
    problems: byId(data.problems),
    articles: byId(data.articles),
    glossary: byId(data.glossary),
    parameters: byId(data.parameters),
    products: byId(data.products),
  };
  const get = <K extends KbKind>(kind: K, id: string): KbRecords[K] | undefined =>
    maps[kind].get(id);

  // Built on first use, or ahead of time by `prepare`.
  const own = once((): SearchIndex => buildSearch(data, get));
  const text = (): SearchIndex => whole?.() ?? own();
  const animals = once(() => animalNames(data.species));
  const flora = once(() => plantNames(data.plants));
  const matter = once(() => materialNames(data.materials));

  return {
    ...data,
    speciesById: maps.species,
    plantsById: maps.plants,
    materialsById: maps.materials,
    equipmentById: maps.equipment,
    problemsById: maps.problems,
    articlesById: maps.articles,
    glossaryById: maps.glossary,
    parametersById: maps.parameters,
    productsById: maps.products,
    get,
    prepare: (budgetMs) => {
      const end = performance.now() + budgetMs;
      animals();
      flora();
      return text().build(end - performance.now());
    },
    findSpecies: (q) => animals().find(q),
    findPlant: (q) => flora().find(q),
    findMaterial: (q) => matter().find(q),
    mentions: (q) => {
      const species = animals().mentions(q);
      const taken = species.filter((m) => !m.generic);
      // "Java moss" beside "java fern" must not also count as an animal, and the other way round.
      const plants = flora()
        .mentions(q)
        .filter(
          (p) =>
            !taken.some(
              (s) => s.start < p.end && p.start < s.end && s.end - s.start >= p.end - p.start,
            ),
        );
      return {
        species: species.filter((s) => !plants.some((p) => s.start < p.end && p.start < s.end)),
        plants,
      };
    },
    search<K extends KbKind = KbKind>(
      query: string,
      kinds?: readonly K[],
      limit = 20,
    ): SearchHit<K>[] {
      const found = kinds
        ? text().search(query, kinds, limit)
        : (text().search(query, READING_KINDS, limit) as SearchHit<K>[]);
      // Pages compare records, so a hit is the record of this kb wherever it has one.
      const hits = found.map((hit) => {
        const item = get(hit.kind, hit.id);
        return item && item !== hit.item ? { ...hit, item } : hit;
      });
      const wants = (kind: KbKind): boolean =>
        !kinds || (kinds as readonly KbKind[]).includes(kind);
      const named = wants("species") ? animals().find(query) : null;
      if (!named || named.generic || named.approximate) return hits;
      // A name typed in full, or a strain, belongs at the top whatever the text score says.
      const first = {
        kind: "species",
        id: named.item.id,
        title: titleOf("species", named.item),
        subtitle: named.item.scientific,
        item: named.item,
        ...(named.variety === undefined ? {} : { variety: named.variety }),
        named: "in-full",
        score: (hits[0]?.score ?? 0) + 1,
      } as SearchHit<K>;
      return [first, ...hits.filter((h) => h.kind !== "species" || h.id !== first.id)].slice(
        0,
        limit,
      );
    },
  };
}

export const emptyKbData = (): KbData => ({
  species: [],
  plants: [],
  materials: [],
  equipment: [],
  problems: [],
  articles: [],
  glossary: [],
  parameters: [],
  products: [],
});

export { KB_KINDS };
