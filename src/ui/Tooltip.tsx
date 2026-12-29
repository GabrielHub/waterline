import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { useAnchored } from "./floating";
import type { Placement } from "./floating";

interface TooltipProps {
  text: string;
  placement?: Placement;
  /** The text repeats the control's own name, so it is not announced a second time. */
  naming?: boolean;
  children: ReactElement<{ "aria-describedby"?: string }>;
}

const DELAY_MS = 450;

/** A short label on hover or keyboard focus. Never the only place something is said: touch has no hover. */
export function Tooltip({ text, placement = "bottom", naming = false, children }: TooltipProps) {
  const id = useId();
  const wrapper = useRef<HTMLSpanElement>(null);
  const anchor = useRef<Element | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const [open, setOpen] = useState(false);

  const show = (delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      anchor.current = wrapper.current?.firstElementChild ?? null;
      setOpen(true);
    }, delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Shown before it is placed, because it has no size until then.
  useLayoutEffect(() => {
    if (!open) return;
    const el = panel.current;
    el?.showPopover();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (el?.isConnected) el.hidePopover();
    };
  }, [open]);

  useAnchored(anchor, panel, open, placement);

  return (
    <span
      ref={wrapper}
      className="contents"
      onPointerEnter={(event) => event.pointerType === "mouse" && show(DELAY_MS)}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(event) => event.target.matches(":focus-visible") && show(0)}
      onBlur={hide}
    >
      {naming ? children : cloneElement(children, { "aria-describedby": id })}
      <span
        ref={panel}
        id={id}
        role="tooltip"
        popover="manual"
        aria-hidden={naming || undefined}
        style={{ visibility: "hidden" }}
        className="wl-pop pane pointer-events-none fixed inset-auto m-0 w-max max-w-64 rounded-sm px-3 py-1.5 text-sm font-medium shadow-float"
      >
        {text}
      </span>
    </span>
  );
}
