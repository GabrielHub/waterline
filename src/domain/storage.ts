import { create } from "zustand";
import type { PersistStorage, StorageValue } from "zustand/middleware";

/** Questions and answers. The only thing in storage that nobody needs, so it makes room for everything else. */
export const HISTORY = "waterline-ask";

interface Unsaved {
  /** Names of the stores that the browser refused to save, because its storage is full or blocked. */
  names: readonly string[];
  /** The reader has closed the message about it. */
  closed: boolean;
}

export const useUnsaved = create<Unsaved>()(() => ({ names: [], closed: false }));

/** What to do again as soon as there is room. */
const waiting = new Map<string, () => void>();

function saved(name: string): void {
  if (waiting.delete(name)) useUnsaved.setState({ names: [...waiting.keys()], closed: false });
  for (const again of [...waiting.values()]) again();
}

function refused(name: string, again: () => void): void {
  const known = waiting.has(name);
  waiting.set(name, again);
  if (!known) useUnsaved.setState({ names: [...waiting.keys()] });
}

const read = (name: string): string | null => {
  try {
    return window.localStorage.getItem(name);
  } catch {
    return null;
  }
};

function parse<S>(text: string | null): StorageValue<S> | null {
  if (text === null) return null;
  try {
    const value = JSON.parse(text) as StorageValue<S> | null;
    return value?.state ? value : null;
  } catch {
    return null;
  }
}

/** The same history without the older half of every thread. Null when that leaves nothing. */
function newerHalf(text: string | null): string | null {
  const value = parse<{ threads: Record<string, readonly unknown[]> }>(text);
  const threads = Object.entries(value?.state.threads ?? {}).flatMap(([id, entries]) =>
    entries.length > 1 ? [[id, entries.slice(Math.ceil(entries.length / 2))] as const] : [],
  );
  return threads.length
    ? JSON.stringify({ ...value, state: { threads: Object.fromEntries(threads) } })
    : null;
}

/** Stores a text, at the cost of old questions if need be. Returns what was stored, or null. */
function store(name: string, text: string): string | null {
  let wanted: string | null = text;
  while (wanted !== null) {
    try {
      window.localStorage.setItem(name, wanted);
      return wanted;
    } catch {
      if (name === HISTORY) {
        wanted = newerHalf(wanted);
        continue;
      }
      try {
        const old = window.localStorage.getItem(HISTORY);
        if (old === null) return null;
        const rest = newerHalf(old);
        window.localStorage.removeItem(HISTORY);
        if (rest !== null) window.localStorage.setItem(HISTORY, rest);
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Combines what this tab has with what another one saved. `known` is the last state that both had. */
export type Join<S> = (mine: S, theirs: S, known: S | null) => S;

export interface SharedStorage<S> extends PersistStorage<S> {
  /** For the `merge` option of the store: the saved state joined with the one in memory. */
  take: (saved: S | undefined, mine: S) => S;
  /** Reads the store again whenever another tab has saved it. */
  follow: (reload: () => unknown) => void;
}

/**
 * Browser storage that never throws and never overwrites what another tab saved. Without `join` the last tab to
 * save wins, which is right for settings.
 */
export function sharedStorage<S>(key: string, join: Join<S> = (mine) => mine): SharedStorage<S> {
  /** The text that this tab last read or wrote. Any other text comes from another tab. */
  let seen: string | null = null;
  let known: S | null = null;
  /** What there was no room for, joined with everything that other tabs have saved since. */
  let unsaved: StorageValue<S> | null = null;
  let reload: () => unknown = () => undefined;

  const storage: SharedStorage<S> = {
    getItem(name) {
      seen = read(name);
      return parse<S>(seen);
    },
    setItem(name, value) {
      const text = read(name);
      const other = text === seen ? null : parse<S>(text);
      const foreign = other !== null && other.version === value.version;
      const state = foreign ? join(value.state, other.state, known) : value.state;
      const stored = store(name, JSON.stringify({ ...value, state }));
      if (stored === null) {
        unsaved = value;
        const again = (): void => {
          if (unsaved) void storage.setItem(name, unsaved);
        };
        if (name !== HISTORY) refused(name, again);
        return;
      }
      unsaved = null;
      // The other tab's changes are not in memory yet, so they are read back like any others.
      if (foreign) void reload();
      else {
        seen = stored;
        known = state;
      }
      saved(name);
    },
    removeItem(name) {
      try {
        window.localStorage.removeItem(name);
      } catch {
        // Blocked storage holds nothing to remove.
      }
    },
    take(saved, mine) {
      if (!saved) return mine;
      const state = join(mine, saved, known);
      known = saved;
      if (unsaved) unsaved = { ...unsaved, state };
      return state;
    },
    follow(again) {
      reload = again;
      if (typeof document === "undefined") return;
      const check = (): void => {
        const text = read(key);
        if (text !== null && text !== seen) void reload();
      };
      window.addEventListener("storage", check);
      // A tab in the background may be frozen and miss the event.
      document.addEventListener("visibilitychange", check);
    },
  };
  return storage;
}

/** Joins two collections that both started from `known`: what one side changed, added or removed counts. */
export function joinRecords<T>(
  mine: Readonly<Record<string, T>>,
  theirs: Readonly<Record<string, T>>,
  known: Readonly<Record<string, T>> | undefined,
  { same, newer }: { same: (a: T, b: T) => boolean; newer: (a: T, b: T) => T },
): Record<string, T> {
  const joined: Record<string, T> = {};
  for (const id of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const [a, b, old] = [mine[id], theirs[id], known?.[id]] as (T | undefined)[];
    const untouched = (item: T): boolean => old !== undefined && same(item, old);
    if (a !== undefined && b !== undefined)
      joined[id] = same(a, b) || untouched(b) ? a : untouched(a) ? b : newer(a, b);
    // An item that only one side has is new, or changed since the other side removed it.
    else if (a !== undefined && !untouched(a)) joined[id] = a;
    else if (b !== undefined && !untouched(b)) joined[id] = b;
  }
  return joined;
}
