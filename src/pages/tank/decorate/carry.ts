import type { PointerEvent as ReactPointerEvent } from "react";
import { isCalm } from "../../../ui/motion";
import { startPlacing } from "../store";
import type { Placing } from "../store";

/** From here on a press is a drag, px. */
const SLOP = 8;

const picture = () => document.querySelector<HTMLCanvasElement>("canvas[role=application]");

/** The simulator does not say whether it shows the thing. In the usual view the tank fills this part of its picture. */
function inTank(canvas: HTMLCanvasElement, { clientX, clientY }: PointerEvent): boolean {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  const [x, y] = [(clientX - left) / width, (clientY - top) / height];
  const side = width > height ? 0.22 : 0.04;
  return x > side && x < 1 - side && y > 0.12 && y < 0.82;
}

/** The simulator hears the same as when the pointer were over its picture. A mouse button held down is a finger to it. */
function tell(
  canvas: HTMLCanvasElement,
  type: string,
  { clientX, clientY, pointerId }: PointerEvent,
) {
  canvas.dispatchEvent(
    new PointerEvent(type, { clientX, clientY, pointerId, pointerType: "touch", button: 0 }),
  );
}

/**
 * Carries a thing from the shelf into the tank. Over the tank the simulator shows where it would stand, and it falls
 * when it is let go. A finger that moves along the shelf still moves the shelf.
 */
export function carry(event: ReactPointerEvent<HTMLElement>, thing: Placing): void {
  if (event.button !== 0) return;
  const { currentTarget: holder, pointerId, clientX: x0, clientY: y0 } = event;
  const finger = event.pointerType === "touch";
  let held: HTMLElement | null = null;
  let over = false;

  const lift = () => {
    const shown = holder.querySelector<HTMLElement>("[data-picture]");
    const box = shown?.getBoundingClientRect();
    startPlacing(thing);
    if (!shown || !box) return;
    held = shown.cloneNode(true) as HTMLElement;
    Object.assign(held.style, {
      position: "fixed",
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      zIndex: "60",
      pointerEvents: "none",
      filter: "drop-shadow(0 14px 12px rgb(4 30 27 / 0.4))",
      transition: isCalm() ? "" : "opacity 160ms, scale 260ms cubic-bezier(0.2, 0, 0, 1)",
    });
    document.body.append(held);
  };

  const onMove = (move: PointerEvent) => {
    if (move.pointerId !== pointerId) return;
    const [dx, dy] = [move.clientX - x0, move.clientY - y0];
    if (!held) {
      const starts = finger ? -dy > SLOP && -dy > Math.abs(dx) : Math.hypot(dx, dy) > SLOP;
      if (!starts) return;
      holder.setPointerCapture(pointerId);
      lift();
      if (!held) return stop();
    }
    const canvas = picture();
    const now = document.elementFromPoint(move.clientX, move.clientY) === canvas;
    const gone = canvas !== null && now && inTank(canvas, move);
    held.style.transform = `translate(${dx}px, ${dy}px)`;
    // In the tank the thing itself takes over, as soon as its model is there.
    held.style.transitionDelay = gone ? "220ms" : "0ms";
    held.style.opacity = gone ? "0" : "1";
    held.style.scale = now ? "0.8" : "1.06";
    if (canvas && now) tell(canvas, "pointermove", move);
    else if (canvas && over) tell(canvas, "pointerleave", move);
    over = now;
  };
  const onUp = (up: PointerEvent) => {
    if (up.pointerId !== pointerId) return;
    const canvas = picture();
    if (held) {
      // The click that follows a drag would put the thing back.
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      if (over && canvas && up.type === "pointerup") {
        tell(canvas, "pointerdown", up);
        tell(canvas, "pointerup", up);
      } else startPlacing(null);
    }
    stop();
  };
  const swallow = (click: Event) => {
    click.stopPropagation();
    click.preventDefault();
  };
  const stop = () => {
    held?.remove();
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}
