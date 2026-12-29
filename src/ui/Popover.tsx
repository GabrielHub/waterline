import clsx from "clsx";
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { useAnchored } from "./floating";
import type { Placement } from "./floating";
import { useIsPhone, useLingering } from "./hooks";
import { Held } from "./Panel";
import { focusRow, moveRow } from "./rows";
import { Sheet } from "./Sheet";

/** Spread these onto the button that opens the popover. */
export interface PopoverTriggerProps {
  ref: RefObject<(HTMLButtonElement & HTMLSpanElement) | null>;
  /** The browser opens and closes the panel with this. A sheet has `onClick` instead. */
  popoverTarget?: string;
  onClick?: () => void;
  "aria-haspopup": "dialog";
  "aria-expanded": boolean;
}

interface PopoverProps {
  /** Names the panel for screen readers. */
  label: string;
  trigger: (props: PopoverTriggerProps) => ReactNode;
  children: (close: () => void) => ReactNode;
  placement?: Placement;
  /** For a panel so tall that it would hide the title of the page: it opens under that. */
  clear?: boolean;
  /** Width and padding of the panel beside its button. A sheet has its own. */
  className?: string;
  /** For panels with more than a few choices: on phones they are a sheet from the bottom with this title. */
  sheet?: string;
  /** The main button of that sheet. It stays in view. */
  footer?: (close: () => void) => ReactNode;
}

/** A panel attached to a button. Closes on Escape, a click outside, `close()`, or when the focus goes elsewhere. */
export function Popover({
  label,
  trigger,
  children,
  placement = "bottom-end",
  clear,
  className,
  sheet,
  footer,
}: PopoverProps) {
  const id = useId();
  const anchor = useRef<HTMLButtonElement & HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const isPhone = useIsPhone();
  const below = sheet !== undefined && isPhone;
  const beside = open && !below;
  // Its content stays while it leaves, which `.wl-pop` in src/index.css does in this time.
  const present = useLingering(beside, 160);

  useAnchored(anchor, panel, beside, placement, false, clear);

  useEffect(() => {
    const el = panel.current;
    if (!beside || !el) return;
    // The device was turned, and what was a sheet goes on beside its button.
    if (!el.matches(":popover-open")) el.showPopover();
    focusRow(el);
    const onFocus = ({ target }: FocusEvent) => {
      const kept = [el, anchor.current].some((one) => one?.contains(target as Node));
      if (!kept) el.hidePopover();
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [beside]);

  const close = () => (below ? setOpen(false) : document.getElementById(id)?.hidePopover());

  return (
    <>
      {trigger({
        ref: anchor,
        ...(below ? { onClick: () => setOpen(true) } : { popoverTarget: id }),
        "aria-haspopup": "dialog",
        "aria-expanded": open,
      })}
      {below ? (
        <Sheet open={open} onClose={close} title={sheet} footer={footer?.(close)}>
          {children(close)}
        </Sheet>
      ) : (
        <div
          ref={panel}
          id={id}
          popover="auto"
          role="dialog"
          aria-label={label}
          // Hidden until useAnchored has measured and placed it.
          style={{ visibility: "hidden" }}
          // React passes on the toggle of a list inside the panel, which would empty the panel as that list closes.
          onToggle={({ target, currentTarget, newState }) => {
            if (target === currentTarget) setOpen(newState === "open");
          }}
          onKeyDown={moveRow}
          className={clsx(
            "wl-pop pane fixed inset-auto m-0 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-lg whitespace-normal shadow-float",
            className,
          )}
        >
          {present && <Held live={beside}>{children(close)}</Held>}
        </div>
      )}
    </>
  );
}
