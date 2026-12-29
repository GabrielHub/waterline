import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { readAssumed, readParams, writeParams } from "./params";
import type { Spec } from "./params";

/** Browsers limit how often the address may change, so typing is written in one go. */
const WRITE_MS = 250;

export interface ToolState<V extends object> {
  values: V;
  set: (patch: Partial<V>) => void;
  /** The numbers are no longer the ones from the person's own tank. */
  changed: boolean;
  /** Nobody has given this value yet. It is an example or an estimate, also in a link that says so. */
  assumed: (key: keyof V) => boolean;
  /** Back to the values from the tank. */
  reset: () => void;
  /** Address parameters that reproduce exactly what is on screen. */
  query: string;
}

interface Edit<V extends object> {
  /** The edit counts only while the address is the one it was made at or the one it will write. */
  from: string;
  to: string;
  values: V;
}

/**
 * Input values of one tool: from the address when it has them, otherwise from the tank.
 * `guesses` are the inputs that a reading should fill and that only hold an example or an estimate.
 */
export function useToolState<V extends object>(
  spec: Spec<V>,
  defaults: NoInfer<V>,
  guesses: readonly NoInfer<keyof V>[] = [],
): ToolState<V> {
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const [edit, setEdit] = useState<Edit<V> | null>(null);
  const linked = readAssumed(params);
  const [given, setGiven] = useState<ReadonlySet<PropertyKey>>(
    () => new Set([...params.keys()].filter((key) => !linked.includes(key))),
  );

  const current = edit && (edit.from === search || edit.to === search) ? edit : null;
  const values = current?.values ?? readParams(spec, params, defaults);
  const pending = current && current.to !== search ? current.to : null;

  const isAssumed = (key: keyof V, known = given): boolean =>
    !known.has(key) && (guesses.includes(key) || linked.includes(String(key)));
  const write = (next: V, known = given): string =>
    writeParams(
      spec,
      next,
      (Object.keys(spec) as (keyof V)[]).filter((key) => isAssumed(key, known)),
    );

  useEffect(() => {
    if (pending === null) return;
    const timer = window.setTimeout(
      () => setParams(pending, { replace: true, preventScrollReset: true }),
      WRITE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [pending, setParams]);

  return {
    values,
    set: (patch) => {
      const next = { ...values, ...patch };
      const known = new Set([...given, ...Object.keys(patch)]);
      setEdit({ from: search, to: write(next, known), values: next });
      setGiven(known);
    },
    assumed: (key) => isAssumed(key),
    changed: current !== null || search !== "",
    reset: () => {
      setEdit(null);
      setGiven(new Set());
      setParams("", { replace: true, preventScrollReset: true });
    },
    query: write(values),
  };
}
