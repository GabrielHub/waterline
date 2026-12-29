import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent, PointerEvent } from "react";
import type { Kb } from "../../data";
import type { Issue, Livestock, Preferences, TankDesign } from "../../domain/types";
import { usePointed } from "../../ui";
import type { PointedHandlers } from "../../ui";
import { assessAll } from "./logic/assess";
import type { Assessment } from "./logic/assess";
import { findFixes, fixesFor } from "./logic/fixes";
import type { Fix } from "./logic/fixes";

const SLICE_MS = 8;

/** An answer, and the tank it was worked out for. That is the tank before while a changed one is worked out. */
export interface Judged<T> {
  design: TankDesign;
  byId: ReadonlyMap<string, T>;
}

/** Every species judged against the tank. Keeps the last answers while a changed tank is worked out. */
export function useAssessments(
  design: TankDesign,
  kb: Kb,
  prefs: Preferences,
): Judged<Assessment> | null {
  const [result, setResult] = useState<Judged<Assessment> | null>(null);
  useEffect(() => {
    const job = assessAll(design, kb, kb.species, prefs);
    let timer = 0;
    const work = () => {
      const byId = job.run(SLICE_MS);
      if (byId) setResult({ design, byId });
      else timer = window.setTimeout(work);
    };
    timer = window.setTimeout(work);
    return () => window.clearTimeout(timer);
  }, [design, kb, prefs]);
  return result;
}

/**
 * What would settle each problem. With many animals that takes far longer than a frame, so only the first slice comes
 * before it. The buttons of the tank before stay until then, but `current` makes sure that they change the tank as it is.
 */
export function useFixes(
  issues: readonly Issue[],
  design: TankDesign,
  kb: Kb,
  prefs: Preferences,
): { fixes: ReadonlyMap<string, Fix[]>; current: (issue: Issue, fix: Fix) => Fix | undefined } {
  const [found, setFound] = useState<Judged<Fix[]>>({ design, byId: new Map() });
  useLayoutEffect(() => {
    const byId = new Map<string, Fix[]>();
    const search = (function* () {
      for (const issue of issues) byId.set(issue.id, yield* findFixes(issue, design, kb, prefs));
    })();
    let timer = 0;
    const work = () => {
      const end = performance.now() + SLICE_MS;
      while (performance.now() < end) if (search.next().done) return setFound({ design, byId });
      timer = window.setTimeout(work);
    };
    work();
    return () => window.clearTimeout(timer);
  }, [issues, design, kb, prefs]);
  return {
    fixes: found.byId,
    current: (issue, fix) =>
      found.design === design
        ? fix
        : fixesFor(issue, design, kb, prefs).find(({ id }) => id === fix.id),
  };
}

/** What a keyboard user goes on with in a row: its first control. */
const CONTROL = "button:not(:disabled), a[href], input, [tabindex='0']";

/**
 * A button that removes its own row, or settles its own problem, takes the keyboard focus with it. The keyboard then
 * goes on in the row that took its place, or the one before, or from the heading of that part of the page when the list
 * is empty. Spread the result onto what holds the lists.
 */
export function useKeptPlace() {
  const last = useRef<{ part: Element | null; list: Element | null; at: number } | null>(null);
  useEffect(() => {
    if (!last.current || document.activeElement !== document.body) return;
    const { part, list, at } = last.current;
    last.current = null;
    const rows = list?.isConnected ? [...list.children] : [];
    const next = rows[Math.min(at, rows.length - 1)]?.querySelector<HTMLElement>(CONTROL);
    if (next) return next.focus();
    const heading = (part?.isConnected ? part : document).querySelector<HTMLElement>("h2");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  });
  return {
    onFocus: ({ target }: FocusEvent) => {
      const row = target.closest("li");
      const list = row?.parentElement ?? null;
      const at = row && list ? [...list.children].indexOf(row) : -1;
      // The pointer is where it is, whatever happens to the row under it.
      last.current = target.matches(":focus-visible")
        ? { part: target.closest("section"), list, at }
        : null;
    },
    onBlur: ({ target }: FocusEvent) => {
      // Left on purpose, for example with a click beside it.
      if (target.isConnected) last.current = null;
    },
  };
}

/** A finger points at nothing, so its list waits this long after the last tap. */
const TAPPED_MS = 1500;

/**
 * A list that keeps its order while somebody works in it, so that no other row slides under the pointer. It takes on
 * the new order once the pointer or the keyboard has left. Another `search` is another list, which comes at once.
 * Spread `hold` onto the element around the rows.
 */
export function useSteadyList<T>(newest: T | null, search: string) {
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState({ list: newest, search });
  const other = newest !== null && newest !== held.list && (!busy || held.list === null);
  if (other || held.search !== search) setHeld({ list: newest, search });
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const hold = useMemo(() => {
    const stay = () => {
      window.clearTimeout(timer.current);
      setBusy(true);
    };
    const leave = (list: Element) => {
      if (!list.querySelector(":focus-visible")) setBusy(false);
    };
    return {
      onPointerEnter: stay,
      onPointerLeave: ({ pointerType, currentTarget }: PointerEvent) => {
        if (pointerType === "mouse") leave(currentTarget);
        else timer.current = window.setTimeout(() => leave(currentTarget), TAPPED_MS);
      },
      onFocus: ({ target }: FocusEvent) => {
        if (target.matches(":focus-visible")) stay();
      },
      onBlur: ({ currentTarget, relatedTarget }: FocusEvent) => {
        if (
          !currentTarget.contains(relatedTarget as Node | null) &&
          !currentTarget.matches(":hover")
        )
          setBusy(false);
      },
    };
  }, []);
  return { list: held.list, hold };
}

/** Handlers for a row whose animal should appear in the tank while the row is under the pointer or focused. */
export type PreviewHandlers = PointedHandlers;

/** The animal being considered. It goes at once when the animals of the tank change. */
export function usePreview(livestock: readonly Livestock[]) {
  const { pointed, row, clear } = usePointed<Livestock>(livestock);
  const handlers = useCallback(
    (speciesId: string, count: number) => row(speciesId, { speciesId, count }),
    [row],
  );
  return useMemo(() => ({ preview: pointed, handlers, clear }), [pointed, handlers, clear]);
}
