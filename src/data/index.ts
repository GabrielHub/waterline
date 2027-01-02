import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useApp } from "../domain/store";
import counts from "./counts.json";
import type { KbKind } from "./schema";
import { createKb, emptyKbData, KB_KINDS } from "./kb";
import type { Kb } from "./kb";
import { recordsInUnits } from "./measures";
import { FACTS, KB_PARTS, LONG_TEXTS, withTexts } from "./parts";
import type { KbPart, TextKind } from "./parts";
import { buildSearch } from "./search";
import type { KbData, SearchHit, SearchIndex } from "./search";
import { arriving, idle, settled } from "./settled";

export { createKb, emptyKbData, KB_KINDS } from "./kb";
export type { Kb, KbFacts } from "./kb";
export type { Mention, NameMatch } from "./names";
export { FACTS, KB_PARTS } from "./parts";
export type { KbPart } from "./parts";
export { titleOf } from "./search";
export type { KbData, KbRecords, SearchHit } from "./search";
export type {
  Article,
  Equipment,
  GlossaryTerm,
  KbKind,
  Material,
  ModelParameter,
  Plant,
  Problem,
  Product,
  Source,
  Species,
} from "./schema";

/** How many records of each kind there are, known before any of them is here. */
export const KB_COUNTS: Readonly<Record<KbKind, number>> = counts;

/** Fetched and not imported: a browser may remember an import that failed until the page is loaded again. */
const urls = import.meta.glob<string>("./kb/*.json", {
  query: "?url",
  import: "default",
  eager: true,
});
/** Tests have no server to fetch from. This is not in the build. */
const modules = import.meta.env.SSR
  ? import.meta.glob<unknown>("./kb/*.json", { import: "default" })
  : null;

type Row = { id: string };

async function read(part: KbPart, priority: RequestPriority = "auto"): Promise<Row[]> {
  const file = `./kb/${part}.json`;
  let rows: unknown;
  if (modules) rows = await modules[file]();
  else {
    const response = await fetch(urls[file], { priority });
    if (!response.ok) throw new Error(`${part}: ${response.status} ${response.statusText}`);
    rows = await response.json();
  }
  // scripts/build-kb.ts has already checked every row against the schema.
  return rows as Row[];
}

/** The parts that have arrived, as they were written: in metric units, so that a change of units starts from them. */
const here = new Map<KbPart, Row[]>();
const coming = new Map<KbPart, Promise<void>>();
/** Those that failed while somebody waited for them. */
const failed = new Map<KbPart, Error>();
const waiting = new Map<KbPart, number>();

export type KbState =
  /** With an error while it is asked for again. */
  | { status: "loading"; kb: null; error: Error | null }
  | { status: "ready"; kb: Kb; error: null }
  | { status: "error"; kb: null; error: Error };

/** One state for every set of parts that somebody asked for. Those that are ready stay as they are. */
const states = new Map<string, KbState>();
const listeners = new Set<() => void>();
const subscribe = (notify: () => void): (() => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};

function forget(): void {
  for (const [key, { status }] of states) if (status !== "ready") states.delete(key);
}
function changed(): void {
  forget();
  for (const notify of listeners) notify();
}

/** Fetches a part once. After a failure the next call tries again. */
function loadPart(part: KbPart, priority?: RequestPriority): Promise<void> {
  if (here.has(part)) return Promise.resolve();
  const known = coming.get(part);
  if (known) return known;
  const work = arriving(read(part, priority)).then(
    (rows) => {
      here.set(part, rows);
      coming.delete(part);
      failed.delete(part);
      changed();
    },
    (cause: unknown) => {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      if (waiting.get(part)) failed.set(part, error);
      coming.delete(part);
      changed();
      throw error;
    },
  );
  coming.set(part, work);
  changed();
  return work;
}

/** Asks for parts on behalf of something on the page. What failed stays failed until nobody there waits for it. */
function wait(parts: readonly KbPart[]): () => void {
  for (const part of parts) {
    waiting.set(part, (waiting.get(part) ?? 0) + 1);
    if (!failed.has(part)) loadPart(part).catch(() => undefined);
  }
  return () => {
    for (const part of parts) {
      const others = (waiting.get(part) ?? 1) - 1;
      waiting.set(part, others);
      if (others === 0 && failed.delete(part)) forget();
    }
  };
}

/** The parts by themselves, in one order, and with every text the records it belongs to. */
function partsOf(needs: readonly KbPart[]): KbPart[] {
  const wanted = new Set(needs.flatMap((part) => [part, kindOf(part)]));
  return KB_PARTS.filter((part) => wanted.has(part));
}
const kindOf = (part: KbPart): KbKind => part.replace("-texts", "") as KbKind;
const keyOf = (needs: readonly KbPart[]): string => partsOf(needs).join(" ");
const partsIn = (key: string): KbPart[] => (key ? (key.split(" ") as KbPart[]) : []);
const ALL = keyOf(KB_PARTS);

/** Rows in the units of the reader, as far as they are made. */
const converted = new Map<KbPart, Row[]>();

function convertSome(part: KbPart, budgetMs: number): boolean {
  const from = here.get(part) ?? [];
  const to = converted.get(part) ?? [];
  converted.set(part, to);
  const end = performance.now() + budgetMs;
  const { prefs } = useApp.getState();
  while (to.length < from.length && performance.now() < end) {
    const next = from.slice(to.length, to.length + 20) as KbData["species"];
    to.push(...recordsInUnits(kindOf(part) as "species", next, prefs));
  }
  return to.length === from.length;
}

const LISTS = new Set<string>(["sources", "firstSteps", "cautions", "keyFacts", "sections"]);
/** Stands in a record for texts that were not asked for. */
const blank = Object.fromEntries(
  Object.entries(LONG_TEXTS).map(([kind, fields]) => [
    kind,
    Object.fromEntries(fields.map((field) => [field, LISTS.has(field) ? [] : ""])),
  ]),
) as Record<TextKind, object>;

/** The records of a kind, once for every page, with their long texts or without. */
const lists = new Map<KbPart, Row[]>();

function listOf(part: KbPart): Row[] {
  const known = lists.get(part);
  if (known) return known;
  const kind = kindOf(part);
  convertSome(part, Infinity);
  const own = converted.get(part) ?? [];
  const rows =
    part === kind
      ? own.map((row) => ({ ...blank[kind as TextKind], ...row }))
      : withTexts(listOf(kind), own);
  lists.set(part, rows);
  return rows;
}

/** The library with every part in it, and the search over it. Pages that hold only parts search this one. */
let library: { kb: Kb; index: SearchIndex; ready: boolean } | null = null;
const readyIndex = (): SearchIndex | null => (library?.ready ? library.index : null);

function kbWith(parts: readonly KbPart[]): Kb {
  const data = emptyKbData() as Record<KbKind, Row[]>;
  // The texts of a kind come after its records, and hold those as well.
  for (const part of parts) data[kindOf(part)] = listOf(part);
  if (parts.length === KB_PARTS.length) {
    const index = buildSearch(data as KbData, (kind, id) => kb.get(kind, id));
    const kb: Kb = createKb(data as KbData, () => index);
    library = { kb, index, ready: false };
    return kb;
  }
  const kb = createKb(data as KbData, readyIndex);
  if (import.meta.env.DEV)
    for (const kind of KB_KINDS)
      if (!parts.includes(kind))
        Object.defineProperty(kb, kind, {
          enumerable: false,
          get() {
            console.error(`kb.${kind} is empty here: this page does not name "${kind}" as a need.`);
            return [];
          },
        });
  return kb;
}

function stateOf(key: string): KbState {
  const known = states.get(key);
  if (known) return known;
  const parts = partsIn(key);
  const missing = parts.filter((part) => !here.has(part));
  const error = missing.flatMap((part) => failed.get(part) ?? [])[0];
  const state: KbState = !missing.length
    ? { status: "ready", kb: kbWith(parts), error: null }
    : error && !missing.some((part) => coming.has(part))
      ? { status: "error", kb: null, error }
      : { status: "loading", kb: null, error: error ?? null };
  states.set(key, state);
  return state;
}

/** Loads the named parts and gives a knowledge base with them. After a failure the next call tries again. */
export async function loadKb(
  needs: readonly KbPart[] = KB_PARTS,
  priority?: RequestPriority,
): Promise<Kb> {
  const parts = partsOf(needs);
  await Promise.all(parts.map((part) => loadPart(part, priority)));
  return stateOf(parts.join(" ")).kb ?? kbWith(parts);
}

/** Everything, if it is here already. This asks for nothing. */
export const wholeKb = (): Kb | null => stateOf(ALL).kb;

/** Everything with its texts as written, whatever units the reader has chosen. */
export async function readKb(): Promise<Kb> {
  const data = emptyKbData() as Record<KbKind, Row[]>;
  await Promise.all(KB_KINDS.map(async (kind) => (data[kind] = await read(kind))));
  await Promise.all(
    (Object.keys(LONG_TEXTS) as TextKind[]).map(async (kind) => {
      data[kind] = withTexts(data[kind], await read(`${kind}-texts`));
    }),
  );
  return createKb(data as KbData);
}

/** Makes the search over everything in the gaps between frames, once every part is here. */
async function prepareSearch(): Promise<void> {
  for (const part of KB_PARTS) while (!convertSome(part, await idle()));
  if (!stateOf(ALL).kb) return;
  const made = library;
  // A change of units starts afresh and leaves this one behind.
  while (made === library && !made?.kb.prepare(await idle()));
  if (!made || made !== library || made.ready) return;
  made.ready = true;
  for (const notify of listeners) notify();
}

/** Fetches what the open page did not ask for, one file at a time, whenever the page itself waits for nothing. */
export async function fetchKbAhead(): Promise<void> {
  const facts = stateOf(keyOf(FACTS)).kb;
  while (facts && !facts.prepare(await idle()));
  for (const part of KB_PARTS) {
    await settled();
    // One that fails is asked for again when somebody needs it, and one that the page misses has a button there.
    if (!failed.has(part)) await loadPart(part, "low").catch(() => undefined);
  }
  await prepareSearch();
}

useApp.subscribe(({ prefs }, { prefs: before }) => {
  const same =
    prefs.volume === before.volume && prefs.length === before.length && prefs.temp === before.temp;
  if (same) return;
  for (const made of [converted, lists, states]) made.clear();
  library = null;
  for (const notify of listeners) notify();
  if (KB_PARTS.every((part) => here.has(part))) void prepareSearch();
});

/**
 * The knowledge base with the parts that a page names, and whether they are here. Other parts are empty in it, and long
 * texts that were not asked for are "". The kb stays the same object while the page is open.
 */
export function useKbState(needs: readonly KbPart[] = FACTS): KbState {
  const key = keyOf(needs);
  const ask = useCallback(
    (notify: () => void) => {
      const leave = wait(partsIn(key));
      const stop = subscribe(notify);
      return () => {
        stop();
        leave();
      };
    },
    [key],
  );
  const now = () => stateOf(key);
  return useSyncExternalStore(ask, now, now);
}

/** The same without the state: null while a part is missing. */
export const useKb = (needs: readonly KbPart[] = FACTS): Kb | null => useKbState(needs).kb;

/**
 * What a search in some kinds of record finds, best first. The first search asks for the whole library. Until that is
 * here it goes through what the kb of the page holds, and then it looks again.
 */
export function useSearch<K extends KbKind>(
  kb: Kb,
  query: string,
  kinds: readonly K[],
  limit?: number,
): SearchHit<K>[] {
  const index = useSyncExternalStore(subscribe, readyIndex, readyIndex);
  const waits = query !== "" && !index;
  useEffect(() => {
    // Without the rest the search goes on with what is here.
    if (waits)
      loadKb()
        .then(prepareSearch)
        .catch(() => undefined);
  }, [waits]);
  const wanted = kinds.join(" ");
  return useMemo(
    () => (query ? kb.search(query, wanted.split(" ") as K[], limit) : []),
    // The same search finds more in a new index.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [kb, index, query, wanted, limit],
  );
}
