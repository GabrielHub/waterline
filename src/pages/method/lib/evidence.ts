import { KB_KINDS } from "../../../data";
import type { Kb, KbKind, Source } from "../../../data";

export interface Evidence {
  kind: KbKind;
  records: number;
  /** Null for kinds whose records carry no rating. */
  confidence: Record<"high" | "medium" | "low", number> | null;
}

/** How many records of each kind there are and how well they are documented. Kinds without records are left out. */
export function evidenceOf(kb: Kb): Evidence[] {
  return KB_KINDS.flatMap((kind) => {
    const rows = kb[kind];
    if (!rows.length) return [];
    const confidence = { high: 0, medium: 0, low: 0 };
    let rated = 0;
    for (const row of rows)
      if ("confidence" in row) {
        confidence[row.confidence] += 1;
        rated += 1;
      }
    return [{ kind, records: rows.length, confidence: rated ? confidence : null }];
  });
}

export interface Site {
  host: string;
  /** Records that cite at least one page of this site. */
  records: number;
}

export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Sites by the number of records that cite them, and how many different pages were cited in all. */
export function sitesOf(kb: Kb): { sites: Site[]; pages: number } {
  const counts = new Map<string, number>();
  const pages = new Set<string>();
  for (const kind of KB_KINDS)
    for (const row of kb[kind]) {
      if (!("sources" in row)) continue;
      const hosts = new Set<string>();
      for (const { url } of row.sources as readonly Source[]) {
        const host = hostOf(url);
        if (!host) continue;
        hosts.add(host);
        pages.add(url);
      }
      for (const host of hosts) counts.set(host, (counts.get(host) ?? 0) + 1);
    }
  const sites = [...counts]
    .map(([host, records]) => ({ host, records }))
    .sort((a, b) => b.records - a.records || a.host.localeCompare(b.host));
  return { sites, pages: pages.size };
}
