import { create } from "zustand";
import { common } from "../copy/common";
import { useUnsaved } from "../domain/storage";
import { useApp } from "../domain/store";
import { putBack, takeBack } from "./undo";

export interface ToastOptions {
  text: string;
  tone?: "plain" | "fern" | "amber" | "cardinal";
  /** Takes back a change to the tank that was just made. See `withUndo`. */
  undo?: () => void;
  /** Says that something is stored. While the browser refuses that, the message about it comes back instead. */
  saved?: true;
  /** Milliseconds. Messages with an undo stay longer so there is time to reach it. */
  duration?: number;
}

export interface ToastItem extends ToastOptions {
  id: number;
  duration: number;
}

interface ToastState {
  items: ToastItem[];
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToasts = create<ToastState>()((set) => ({
  items: [],
  dismiss: (id) => set((s) => ({ items: s.items.filter((item) => item.id !== id) })),
}));

// Only the newest change can be undone: going back past it would throw away what came after.
useApp.subscribe((now, before) => {
  if (now.designs !== before.designs)
    useToasts.setState((s) => ({ items: s.items.filter((item) => !item.undo) }));
});

/** Shows a short message at the edge of the screen. Callable from anywhere, not only components. */
export function toast(options: ToastOptions): void {
  if (options.saved && useUnsaved.getState().names.length) {
    useUnsaved.setState({ closed: false });
    return;
  }
  const item = { duration: options.undo ? 9000 : 4500, ...options, id: nextId++ };
  useToasts.setState(({ items }) => {
    // The same words again take the place of the first ones.
    const others = items.filter(({ text, undo }) => undo !== undefined || text !== options.text);
    return { items: [...others.slice(-2), item] };
  });
}

/** Makes a change to the open tank and says so, with the way back until a tank changes again. */
export function withUndo(change: () => void, message: Omit<ToastOptions, "undo">): void {
  const before = useApp.getState().active();
  change();
  toast({ ...message, undo: () => putBack(before) });
}

/** Takes back the change that a message offers to undo, or else the newest one on this page. */
export function undoLast(): boolean {
  const offer = useToasts.getState().items.findLast((item) => item.undo)?.undo;
  if (offer) offer();
  else if (!takeBack()) return false;
  toast({ text: common.undone });
  return true;
}
