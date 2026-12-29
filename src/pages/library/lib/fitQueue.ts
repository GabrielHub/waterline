import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Kb } from "../../../data";
import type { TankDesign } from "../../../domain/types";
import { METRIC } from "../../../domain/units";
import { animalFit, plantFit } from "./fit";
import type { Fit } from "./fit";

const SLICE_MS = 8;
const NOTIFY_MS = 120;

/**
 * Checks hundreds of records against one tank without blocking the page. One check takes a few milliseconds, so they
 * run in short slices, in the order they were asked for.
 */
export class FitQueue {
  readonly results = new Map<string, Fit>();
  /** Goes up whenever new results are ready to be shown. */
  version = 0;
  private readonly evaluate: (id: string) => Fit;
  private wanted: readonly string[] = [];
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastNotice = 0;

  constructor(evaluate: (id: string) => Fit) {
    this.evaluate = evaluate;
  }

  /** The records whose result is needed now, most urgent first. Results already known are kept. */
  want(ids: readonly string[]): void {
    this.wanted = ids;
    this.schedule();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    this.schedule();
    return () => {
      this.listeners.delete(listener);
    };
  };
  readonly snapshot = (): number => this.version;

  /** Works for about this long. Returns true when nothing is left to do. */
  work(budgetMs: number): boolean {
    const end = performance.now() + budgetMs;
    for (let id = this.next(); id !== undefined; id = this.next()) {
      this.results.set(id, this.evaluate(id));
      if (performance.now() >= end) return this.next() === undefined;
    }
    return true;
  }

  private next(): string | undefined {
    return this.wanted.find((id) => !this.results.has(id));
  }

  private schedule(): void {
    if (this.timer !== null || !this.listeners.size || this.next() === undefined) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const finished = this.work(SLICE_MS);
      const now = performance.now();
      if (finished || now - this.lastNotice > NOTIFY_MS) {
        this.lastNotice = now;
        this.version += 1;
        for (const notify of this.listeners) notify();
      }
      this.schedule();
    }, 0);
  }
}

type Kind = "species" | "plants";
/** Designs are replaced, never changed in place, so a design object stands for its content. */
const queues = new WeakMap<TankDesign, Map<Kind, { kb: Kb; queue: FitQueue }>>();

function queueFor(kind: Kind, kb: Kb, design: TankDesign, make: () => FitQueue): FitQueue {
  const known = queues.get(design) ?? new Map<Kind, { kb: Kb; queue: FitQueue }>();
  queues.set(design, known);
  const old = known.get(kind);
  if (old?.kb === kb) return old.queue;
  const queue = make();
  known.set(kind, { kb, queue });
  return queue;
}

const UNKNOWN: Fit = { level: "no", topic: null };

export interface Fits {
  get: (id: string) => Fit | undefined;
  /** How many of the wanted records have a result. */
  checked: number;
}

/** How each of these records suits the tank, filled in as the answers come. Keep `ids` stable between renders. */
export function useFits(kind: Kind, kb: Kb, design: TankDesign, ids: readonly string[]): Fits {
  const queue = useMemo(
    () =>
      queueFor(
        kind,
        kb,
        design,
        () =>
          new FitQueue((id) => {
            if (kind === "species") {
              const species = kb.speciesById.get(id);
              return species ? animalFit(design, kb, species) : UNKNOWN;
            }
            const plant = kb.plantsById.get(id);
            // The units only change the wording of an issue, which is not kept here.
            return plant ? plantFit(design, kb, plant, METRIC) : UNKNOWN;
          }),
      ),
    [kind, kb, design],
  );
  useSyncExternalStore(queue.subscribe, queue.snapshot);
  useEffect(() => queue.want(ids), [queue, ids]);
  return {
    get: (id) => queue.results.get(id),
    checked: ids.reduce((n, id) => n + (queue.results.has(id) ? 1 : 0), 0),
  };
}
