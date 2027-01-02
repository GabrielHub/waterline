import { useMemo } from "react";
import { library } from "../../../copy/library";
import { useDesign } from "../../../domain/store";
import { useSearch } from "../../../data";
import type { Kb, SearchHit } from "../../../data";
import { rankHits } from "../../../domain/findAnimals";
import { offerFor } from "../lib/offers";
import type { Offer } from "../lib/offers";
import { readOne, useFilterParams } from "../lib/params";
import { LIBRARY_KINDS } from "../lib/paths";
import type { LibraryKind } from "../lib/paths";

const copy = library.search;
export const SHOWN = 40;
const POOL = 240;
/** Results far weaker than the best one only share a common word with the question. */
const WEAKEST = 0.06;

export type Hit = SearchHit<LibraryKind>;

export interface Found {
  /** Of every kind. */
  hits: readonly Hit[];
  kind: LibraryKind | null;
  matching: readonly Hit[];
  /** How many there are, for the title of the page. */
  title: string;
  /** The list that the search describes. */
  offer: Offer | null;
}

/** Everything in the library that matches, best first, narrowed to the kind in the address. */
export function useHits(kb: Kb, query: string): Found {
  const [params] = useFilterParams();
  const kind = readOne(params, "in", LIBRARY_KINDS);
  const all = useSearch(kb, query, LIBRARY_KINDS, POOL);
  const { water } = useDesign();
  const offer = useMemo(() => offerFor(query, kb, water), [query, kb, water]);
  const hits = useMemo(() => {
    const strong = all.filter((hit) => hit.score >= (all[0]?.score ?? 0) * WEAKEST);
    // Whoever describes plants gets plants before the articles about them. A class of equipment leads by itself, with
    // what shops sell of it right behind.
    const living = offer?.kind === "plants" || offer?.kind === "species" ? offer.kind : null;
    const asked = (hit: Hit): number => Number(hit.kind === living);
    strong.sort((a, b) => asked(b) - asked(a));
    // Animals keep their places among the rest, in the order of every other search for them.
    const animals = strong.filter((hit) => hit.kind === "species");
    const known = rankHits(animals, query).map((s) => animals.find((hit) => hit.item === s));
    return strong.flatMap((hit) => (hit.kind === "species" ? (known.shift() ?? []) : hit));
  }, [all, offer, query]);
  const matching = hits.filter((hit) => kind === null || hit.kind === kind);
  const title = matching.length > SHOWN ? copy.capped(SHOWN) : copy.count(matching.length);
  return { hits, kind, matching, title, offer };
}
