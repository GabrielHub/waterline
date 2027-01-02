import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Answer } from "../../advisor";
import { applyAction } from "../../advisor/apply";
import type { Kb } from "../../data";
import { newId } from "../../domain/defaults";
import { HISTORY, joinRecords, sharedStorage } from "../../domain/storage";
import { useApp } from "../../domain/store";
import type { TankDesign } from "../../domain/types";
import { undoOf, undoPatch } from "./changes";
import type { Undo } from "./changes";
import type { ChangeAction } from "./proposals";
import type { Advisor } from "./useAdvisor";

/** One question and what came of it. */
export interface Entry {
  id: string;
  /** ISO date. */
  askedAt: string;
  question: string;
  /** Null when it was stopped early or went wrong. */
  answer: Answer | null;
  outcome: "answered" | "stopped" | "failed";
  /** The tank as it was then, so the numbers in an old answer stay true to it. */
  tank: TankDesign;
  /** Changes made from this answer, by position of the action, with what it takes to undo them. */
  applied: Record<number, Undo>;
}

interface HistoryState {
  /** Finished questions per tank id, oldest first. */
  threads: Record<string, Entry[]>;
}

/** Enough to look back on, small enough for browser storage. */
const KEEP = 40;
const NONE: readonly Entry[] = [];

const byId = (entries: readonly Entry[] = []): Record<string, Entry> =>
  Object.fromEntries(entries.map((entry) => [entry.id, entry]));
const changesOf = ({ applied }: Entry): string => JSON.stringify(applied);

/** Two tabs can ask about the same tank, or about tanks that the other has not heard of yet. */
const storage = sharedStorage<HistoryState>(HISTORY, (mine, theirs, known) => {
  const ids = new Set([...Object.keys(theirs.threads), ...Object.keys(mine.threads)]);
  const threads = [...ids].map((id) => {
    const entries = joinRecords(
      byId(mine.threads[id]),
      byId(theirs.threads[id]),
      byId(known?.threads[id]),
      { same: (a, b) => changesOf(a) === changesOf(b), newer: (a) => a },
    );
    const sorted = Object.values(entries).sort((a, b) => a.askedAt.localeCompare(b.askedAt));
    return [id, sorted.slice(-KEEP)] as const;
  });
  return { threads: Object.fromEntries(threads.filter(([, entries]) => entries.length > 0)) };
});

const useHistory = create<HistoryState>()(
  persist((): HistoryState => ({ threads: {} }), {
    name: HISTORY,
    version: 1,
    storage,
    merge: (saved, current) => storage.take(saved as HistoryState | undefined, current),
    // Questions about a deleted tank go with it.
    partialize: ({ threads }) => {
      const { designs } = useApp.getState();
      return {
        threads: Object.fromEntries(Object.entries(threads).filter(([id]) => id in designs)),
      };
    },
  }),
);

storage.follow(() => useHistory.persist.rehydrate());

/** The question being answered, per tank. Kept apart from the history so that streaming never writes to storage. */
const useDrafts = create<Record<string, Entry | undefined>>()(() => ({}));
const running = new Map<string, AbortController>();

export const useThread = (tankId: string): readonly Entry[] =>
  useHistory((s) => s.threads[tankId] ?? NONE);
export const useDraft = (tankId: string): Entry | undefined => useDrafts((s) => s[tankId]);

function setThread(tankId: string, change: (entries: readonly Entry[]) => readonly Entry[]): void {
  useHistory.setState((s) => ({
    threads: { ...s.threads, [tankId]: change(s.threads[tankId] ?? NONE).slice(-KEEP) },
  }));
}

/**
 * Plants in the 3D view take up no water, so the figures stay the same without them and the storage smaller. No answer
 * reads the diary, and a note that was deleted must not live on here.
 */
const snapshot = ({ diary: _private, ...design }: TankDesign): TankDesign => ({
  ...design,
  tests: design.tests.slice(-5),
  scene: { ...design.scene, items: design.scene.items.filter((item) => item.kind !== "plant") },
});

/** Asks about a tank and files the answer in its history. Returns the id of the new entry. */
export function askAbout(
  design: TankDesign,
  question: string,
  kb: Kb,
  ask: Advisor["ask"],
): string {
  const tankId = design.id;
  stopAnswer(tankId);
  // The sample tank is not saved until something changes, and an unsaved one has another id after a reload.
  useApp.setState((s) => s);

  const entry: Entry = {
    id: newId(),
    askedAt: new Date().toISOString(),
    question,
    answer: null,
    outcome: "answered",
    tank: snapshot(design),
    applied: {},
  };
  const controller = new AbortController();
  running.set(tankId, controller);
  useDrafts.setState({ [tankId]: entry });

  const earlier = (useHistory.getState().threads[tankId] ?? NONE).flatMap(
    ({ question: asked, answer }) => (answer ? [{ question: asked, answer }] : []),
  );
  const finish = (result: Pick<Entry, "answer" | "outcome">): void => {
    if (running.get(tankId) !== controller) return;
    running.delete(tankId);
    setThread(tankId, (entries) => [...entries, { ...entry, ...result }]);
    useDrafts.setState({ [tankId]: undefined });
  };
  controller.signal.addEventListener("abort", () => {
    const answer = useDrafts.getState()[tankId]?.answer ?? null;
    // Only Claude's answer grows. The built-in one is complete as soon as it is shown.
    finish({ answer, outcome: answer?.by === "local" ? "answered" : "stopped" });
  });

  ask(question, design, kb, earlier, {
    signal: controller.signal,
    onProgress: (answer) => {
      if (!controller.signal.aborted) useDrafts.setState({ [tankId]: { ...entry, answer } });
    },
  }).then(
    (answer) => finish({ answer, outcome: "answered" }),
    (cause: unknown) => {
      if (controller.signal.aborted) return;
      console.error("The question could not be answered.", cause);
      finish({ answer: null, outcome: "failed" });
    },
  );
  return entry.id;
}

/** Keeps whatever has been written so far. */
export function stopAnswer(tankId: string): void {
  running.get(tankId)?.abort();
}

const patchEntry = (tankId: string, entryId: string, change: (entry: Entry) => Entry): void =>
  setThread(tankId, (entries) =>
    entries.map((entry) => (entry.id === entryId ? change(entry) : entry)),
  );

/** Makes a change on the open tank and remembers how to take it back. */
export function applyChange(entryId: string, index: number, action: ChangeAction): void {
  const { active, update } = useApp.getState();
  const before = active();
  const patch = applyAction(before, action);
  const undo = undoOf(before, { ...before, ...patch });
  update(patch);
  patchEntry(before.id, entryId, (entry) => ({
    ...entry,
    applied: { ...entry.applied, [index]: undo },
  }));
}

export function undoChange(entryId: string, index: number): void {
  const { active, activeId, update } = useApp.getState();
  const undo = useHistory.getState().threads[activeId]?.find((entry) => entry.id === entryId)
    ?.applied[index];
  if (!undo) return;
  update(undoPatch(active(), undo));
  patchEntry(activeId, entryId, (entry) => {
    const { [index]: _undone, ...applied } = entry.applied;
    return { ...entry, applied };
  });
}

/** Empties the history of one tank and returns a function that puts it back. */
export function clearThread(tankId: string): () => void {
  const cleared = useHistory.getState().threads[tankId] ?? NONE;
  setThread(tankId, () => NONE);
  return () => setThread(tankId, (entries) => [...cleared, ...entries]);
}
