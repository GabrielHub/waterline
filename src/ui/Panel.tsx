import clsx from "clsx";
import { X } from "lucide-react";
import { memo, useEffect, useId, useRef } from "react";
import type { PointerEvent, ReactNode } from "react";
import { common } from "../copy/common";
import { IconButton } from "./Button";
import { useBackdrop, useIsPhone, useLingering } from "./hooks";
import { everyFrame, isCalm, pull, SPRING } from "./motion";
import { focusRow, moveRow } from "./rows";

/** As long as `.wl-sheet` in src/index.css takes to leave when it is not thrown. */
const LEAVE_MS = 240;
/** Faster than this, px/s, it is thrown and leaves however short the way was. */
const THROWN = 450;
/** A finger that has rested this long before it lets go throws nothing. */
const REST_MS = 90;

/** Clear of the line at the bottom of phones without a button. */
const FOOT = "pb-[max(1.5rem,env(safe-area-inset-bottom))]";

/** Pulled up, it gives a little and then no more. */
const giveWay = (dy: number): number => (dy >= 0 ? dy : -26 * (1 - Math.exp(dy / 70)));

/**
 * Whoever opens a panel often forgets what was in it the moment it closes. This goes on showing that until the panel
 * is out of sight.
 */
export const Held = memo(
  ({ children }: { live: boolean; children: ReactNode }) => children,
  (_, next) => !next.live,
);

export interface PanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Stays in view under the content, which scrolls when it is long. */
  footer?: ReactNode;
}

interface Props extends PanelProps {
  /** Where it stands from the md breakpoint up. On phones it always comes from the bottom and can be thrown away. */
  place: "middle" | "side";
  modal?: boolean;
  onOpened?: (el: HTMLDialogElement, pressed: DOMRect | undefined) => void;
  className: string;
}

/** What a `Dialog` and a `Sheet` have in common. */
export function Panel({
  open,
  onClose,
  title,
  children,
  footer,
  place,
  modal = true,
  onOpened,
  className,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const present = useLingering(open, LEAVE_MS);
  const backdrop = useBackdrop(onClose);
  const isPhone = useIsPhone();
  const drag = useRef<{ from: number; y: number; time: number; speed: number } | null>(null);
  const offset = useRef(0);
  const halt = useRef(() => {});
  const middle = place === "middle";

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      const pressed = document.activeElement?.getBoundingClientRect();
      if (modal) el.showModal();
      else el.show();
      onOpened?.(el, pressed);
      // The browser starts at the close button. A field to fill in or a list with a choice comes before that.
      const first = el.querySelector<HTMLElement>("[data-autofocus]");
      if (first) first.focus();
      else focusRow(el);
    }
    if (!open && el.open) el.close();
  }, [open, modal, onOpened]);

  const move = (dy: number) => {
    offset.current = dy;
    if (ref.current) ref.current.style.translate = dy ? `0 ${giveWay(dy).toFixed(1)}px` : "";
  };
  // It stays where it was let go until it is out of sight, and starts from its place the next time.
  useEffect(() => {
    if (present) return;
    halt.current();
    move(0);
    ref.current?.style.removeProperty("--leave");
  }, [present]);

  const springBack = (speed: number) => {
    if (isCalm()) return move(0);
    const state = { value: offset.current, speed };
    halt.current = everyFrame((seconds) => {
      pull(state, 0, SPRING.settle, seconds);
      const moving = Math.abs(state.value) > 0.3 || Math.abs(state.speed) > 5;
      move(moving ? state.value : 0);
      return moving;
    });
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!isPhone || (event.target as Element).closest("button")) return;
    halt.current();
    drag.current = {
      from: event.clientY - offset.current,
      y: event.clientY,
      time: event.timeStamp,
      speed: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    const now = drag.current;
    if (!now) return;
    const seconds = Math.max(1, event.timeStamp - now.time) / 1000;
    now.speed += ((event.clientY - now.y) / seconds - now.speed) * 0.6;
    now.y = event.clientY;
    now.time = event.timeStamp;
    move(event.clientY - now.from);
  };
  const onPointerEnd = (event: PointerEvent) => {
    const now = drag.current;
    const el = ref.current;
    if (!now || !el) return;
    drag.current = null;
    const speed = event.timeStamp - now.time > REST_MS ? 0 : now.speed;
    const way = el.offsetHeight - offset.current;
    const goes = speed > THROWN || (speed > -THROWN / 2 && offset.current > el.offsetHeight * 0.35);
    if (event.type === "pointercancel" || !goes) return springBack(speed);
    // Goes on as fast as it was thrown.
    const ms = Math.min(LEAVE_MS, Math.max(110, (way / Math.max(speed, 1)) * 1500));
    el.style.setProperty("--leave", `${Math.round(ms)}ms`);
    onClose();
    // Whoever holds the sheet may keep it open.
    window.setTimeout(() => el.open && springBack(0), 60);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        moveRow(event);
        // Only modal dialogs get a cancel event from the browser.
        if (!modal && event.key === "Escape") onClose();
      }}
      {...(modal && backdrop)}
      className={clsx(
        // It may stand inside a sentence, but does not speak in its type.
        "wl-sheet pane fixed inset-auto z-30 m-0 flex-col overflow-hidden text-left font-sans text-base font-normal tracking-normal shadow-float open:flex",
        "max-md:inset-x-0 max-md:w-full max-md:max-w-none max-md:rounded-t-lg md:rounded-lg",
        // On the way up it goes a little over the mark. The second shadow fills what opens under it.
        modal && "max-md:bottom-0 max-md:shadow-[0_2rem_0_0_var(--paper),var(--shadow-float)]",
        className,
      )}
    >
      {present && (
        <Held live={open}>
          <header
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            className={clsx(
              "relative flex shrink-0 items-start justify-between gap-4 max-md:touch-none max-md:pt-5 max-md:pr-3.5 max-md:pb-2 max-md:pl-5",
              middle
                ? "md:pt-5.5 md:pr-4.5 md:pb-1 md:pl-7"
                : "md:pt-4 md:pr-3.5 md:pb-2.5 md:pl-6",
            )}
          >
            <span
              className="absolute top-2 left-1/2 h-1.25 w-10 -translate-x-1/2 rounded-full bg-rim md:hidden"
              aria-hidden
            />
            <h2 id={titleId} className="min-w-0 py-2 text-xl wrap-anywhere">
              {title}
            </h2>
            <IconButton icon={X} label={common.dismiss.close} tooltip={false} onClick={onClose} />
          </header>
          <div
            className={clsx(
              "min-h-0 flex-1 overflow-y-auto overscroll-contain pt-1 max-md:px-5",
              middle ? "md:px-7" : "md:px-6",
              // What scrolls goes under the footer without a line between them.
              footer ? "pb-6 mask-b-from-[calc(100%-1.5rem)]" : FOOT,
              !footer && middle && "md:pb-7",
            )}
          >
            {children}
          </div>
          {footer && (
            <div
              className={clsx(
                // A button on its own is as wide as the sheet.
                "shrink-0 pt-1 max-md:px-5 max-md:[&>button:only-child]:w-full",
                FOOT,
                middle ? "md:px-7" : "md:px-6",
              )}
            >
              {footer}
            </div>
          )}
        </Held>
      )}
    </dialog>
  );
}
