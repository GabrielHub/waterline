import { useMemo } from "react";
import { useSearch } from "../../../data";
import type { Kb, KbData, KbRecords, SearchHit } from "../../../data";
import { rankHits } from "../../../domain/findAnimals";
import type { LibraryKind } from "./paths";

/** All records of a kind, or the ones that match a search, best match first. Animals are found as on every other page. */
export function useRecords<K extends LibraryKind>(
  kb: Kb,
  kind: K,
  query: string,
): readonly KbRecords[K][] {
  const data: Readonly<KbData> = kb;
  const all: readonly KbRecords[K][] = data[kind];
  const hits = useSearch(kb, query, [kind], all.length);
  return useMemo(
    () =>
      query === ""
        ? all
        : kind === "species"
          ? (rankHits(hits as SearchHit<"species">[], query) as KbRecords[K][])
          : hits.map((hit) => hit.item as KbRecords[K]),
    [all, hits, kind, query],
  );
}
