import { CircleCheck, OctagonX, TriangleAlert, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { useLocation } from "react-router";
import { common } from "../copy/common";
import { useUnsaved } from "../domain/storage";
import { useApp } from "../domain/store";
import { downloadTank } from "../domain/tankFile";
import { shortcutBlocked } from "./asking";
import { Button, IconButton } from "./Button";
import { springEasing } from "./ease";
import { isCalm } from "./motion";
import { undoLast, useToasts } from "./toast";
import type { ToastItem } from "./toast";
import { forgetChanges } from "./undo";

const ICON = {
  plain: null,
  fern: <CircleCheck className="size-5 shrink-0 text-fern" aria-hidden />,
  amber: <TriangleAlert className="size-5 shrink-0 text-amber" aria-hidden />,
  cardinal: <OctagonX className="size-5 shrink-0 text-cardinal" aria-hidden />,
};

/** As long as `.wl-toast[data-leaving]` in src/index.css takes. */
const LEAVE_MS = 180;

/** An offer to undo waits this long for somebody at the keyboard, who has to find the way to it. */
const PATIENCE_MS = 60_000;

const UNDO_KEYS = navigator.userAgent.includes("Mac") ? "\u2318Z" : "Ctrl+Z";

const LOOK = "wl-toast pane pointer-events-auto flex gap-3 rounded-lg text-base shadow-float";

interface ToastProps {
  item: ToastItem;
  leaving: boolean;
  /** The keyboard is in use. */
  byKey: boolean;
  onGone: (id: number) => void;
}

function Toast({ item: { id, text, tone, undo, duration }, leaving, byKey, onGone }: ToastProps) {
  /** What had the focus when the change was made. */
  const before = useRef<Element>(null);
  useEffect(() => {
    before.current = document.activeElement;
  }, []);
  const dismiss = useToasts((s) => s.dismiss);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const inUse = hovered || focused;
  const wait = undo && byKey ? PATIENCE_MS : duration;

  useEffect(() => {
    if (inUse || leaving) return;
    const timer = setTimeout(() => dismiss(id), wait);
    return () => clearTimeout(timer);
  }, [inUse, leaving, id, wait, dismiss]);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => onGone(id), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving, id, onGone]);

  // A message that goes would take the focus with it.
  const holds = leaving && focused;
  useEffect(() => {
    // A finger does not need it back, and in a field it would bring up the keyboard of a phone.
    if (holds) focusOn(byKey ? before.current : null);
  }, [holds, byKey]);

  return (
    <div
      data-toast={id}
      data-leaving={leaving ? "" : undefined}
      inert={leaving}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      // A phone has room for one message, the newest.
      className={`${LOOK} max-w-full items-center py-1.5 pr-1.5 pl-5 max-md:not-last:hidden`}
    >
      {ICON[tone ?? "plain"]}
      {/* With very large text the button goes under the words. */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
        <span className="max-w-max min-w-0 grow basis-26 py-1.5 wrap-break-word">{text}</span>
        {undo && (
          <Button size="sm" aria-keyshortcuts="Control+Z Meta+Z" onClick={undoLast}>
            {common.undo}
            {byKey && <kbd className="font-sans font-normal text-silt">{UNDO_KEYS}</kbd>}
          </Button>
        )}
      </span>
      <IconButton
        icon={X}
        size="sm"
        label={common.dismiss.toast}
        tooltip={false}
        onClick={() => dismiss(id)}
      />
    </div>
  );
}

/** Stays until it is closed or the browser stores changes again. The footer goes on saying it. */
function Unsaved() {
  const own = useApp((s) => s.hasOwnTank);
  return (
    <div className={`${LOOK} max-w-2xl items-start py-2 pr-2 pl-5`}>
      <TriangleAlert className="mt-2 size-5 shrink-0 text-amber" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
        <span className="min-w-52 flex-1 py-1.5">
          {common.unsaved.text} {own && common.unsaved.keep}
        </span>
        {own && (
          <Button size="sm" onClick={() => void downloadTank(useApp.getState().active())}>
            {common.unsaved.download}
          </Button>
        )}
      </div>
      <IconButton
        icon={X}
        size="sm"
        label={common.dismiss.toast}
        tooltip={false}
        onClick={() => useUnsaved.setState({ closed: true })}
      />
    </div>
  );
}

/** What moves up or down because a message came or went runs there instead of jumping. */
function useShift(box: RefObject<HTMLDivElement | null>) {
  const heights = useRef(new Map<Element, number>());
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const now = new Map<Element, number>();
    for (const child of el.children as HTMLCollectionOf<HTMLElement>) {
      if (!child.offsetHeight) continue;
      // The stack stands on its lower edge.
      const height = el.offsetHeight - child.offsetTop;
      const before = heights.current.get(child) ?? height;
      now.set(child, height);
      if (before !== height && !isCalm())
        child.animate(
          { translate: [`0 ${height - before}px`, "0 0"] },
          { duration: 420, easing: springEasing("settle") },
        );
    }
    heights.current = now;
  });
}

/** Whether the last thing that was used is the keyboard and not a mouse or a finger. */
function useByKey(): boolean {
  const [byKey, setByKey] = useState(false);
  useEffect(() => {
    const onKey = () => setByKey(true);
    const onPointer = () => setByKey(false);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);
  return byKey;
}

/** Puts the focus on something, or at the start of the page when that is gone. */
function focusOn(el: Element | null): void {
  if (el instanceof HTMLElement && el.isConnected && el !== document.body) el.focus();
  else document.getElementById("main")?.focus({ preventScroll: true });
}

/** Ctrl+Z takes back the last change on every page. Decorating the tank has a longer memory of its own. */
function useUndoKey(): void {
  const { pathname } = useLocation();
  useEffect(() => forgetChanges, [pathname]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey)) return;
      if (event.shiftKey || event.altKey || event.defaultPrevented) return;
      // In a field it takes back what was typed, unless nothing was.
      const settled = event.target instanceof Element && event.target.matches("[data-settled]");
      if (shortcutBlocked(event) && !settled) return;
      const at = document.activeElement;
      if (!undoLast()) return;
      event.preventDefault();
      // What had the focus may have gone with the change.
      requestAnimationFrame(() => !at?.isConnected && focusOn(null));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** Mounted once by the shell. */
export function Toaster() {
  const items = useToasts((s) => s.items);
  const unsaved = useUnsaved((s) => s.names.length > 0 && !s.closed);
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(items);
  const [leaving, setLeaving] = useState<readonly ToastItem[]>([]);
  if (seen !== items) {
    setSeen(items);
    setLeaving([...leaving, ...seen.filter((item) => !items.includes(item))]);
  }
  const [onGone] = useState(
    () => (id: number) => setLeaving((now) => now.filter((item) => item.id !== id)),
  );
  useShift(box);
  const byKey = useByKey();
  useUndoKey();
  return (
    <div
      ref={box}
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(var(--bar-bottom)+var(--cover-bottom)+1rem)] z-50 flex flex-col items-center gap-2"
    >
      {unsaved && <Unsaved />}
      {[...items, ...leaving]
        .sort((a, b) => a.id - b.id)
        .map((item) => (
          <Toast
            key={item.id}
            item={item}
            leaving={!items.includes(item)}
            byKey={byKey}
            onGone={onGone}
          />
        ))}
    </div>
  );
}
