import { useCallback } from "react";
import { useSearchParams } from "react-router";

/** Values to set in the address. Null, an empty string and an empty list remove the key. */
export type Patch = Readonly<Record<string, string | number | readonly string[] | null>>;

/** Reads one value from a fixed vocabulary. Anything else in the address is ignored. */
export function readOne<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T | null {
  const value = params.get(key);
  return allowed.find((option) => option === value) ?? null;
}

export function readList<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T[] {
  const values = params.get(key)?.split(",") ?? [];
  return allowed.filter((option) => values.includes(option));
}

export function readNumber(params: URLSearchParams, key: string): number | null {
  const value = Number.parseFloat(params.get(key) ?? "");
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function patched(params: URLSearchParams, patch: Patch): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(patch)) {
    const text = Array.isArray(value) ? value.join(",") : value === null ? "" : String(value);
    if (text) next.set(key, text);
    else next.delete(key);
  }
  return next;
}

/** Filters live in the address, so a filtered list can be bookmarked and Back returns to it. Another list starts short. */
export function useFilterParams(): [URLSearchParams, (patch: Patch) => void] {
  const [params, setParams] = useSearchParams();
  const change = useCallback(
    (patch: Patch) =>
      setParams((now) => patched(now, { show: null, ...patch }), {
        replace: true,
        preventScrollReset: true,
      }),
    [setParams],
  );
  return [params, change];
}
