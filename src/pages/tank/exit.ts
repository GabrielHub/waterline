import { useLayoutEffect } from "react";
import type { RefObject } from "react";
import { springEasing } from "../../ui/ease";
import { isCalm } from "../../ui/motion";

const SIDEWAYS = ".hide-scrollbar";

/** Whatever goes away does so on the way it came. React has let go of it by then, so it is put back for that long. */
export function useExit(
  ref: RefObject<HTMLElement | null>,
  to: Keyframe,
  { duration = 220, spring = "press" }: { duration?: number; spring?: "press" | "settle" } = {},
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      const around = el?.parentElement;
      if (!el || !around || isCalm()) return;
      // What was only painted ahead of time was never seen.
      if (el.closest("[inert]")) return;
      const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = el;
      const scrolled = [...el.querySelectorAll(SIDEWAYS)].map((part) => part.scrollLeft);
      // What is not positioned is measured from further out.
      const frame = el.offsetParent ?? around;
      queueMicrotask(() => {
        // In development everything starts twice, and is still there. A page that is left takes all of it along.
        if (el.isConnected || !frame.isConnected) return;
        el.inert = true;
        el.setAttribute("aria-hidden", "true");
        el.dataset.parting = "";
        delete el.dataset.covers;
        Object.assign(el.style, {
          position: "absolute",
          inset: `${top}px auto auto ${left}px`,
          width: `${width}px`,
          height: `${height}px`,
          margin: "0",
        });
        frame.append(el);
        el.querySelectorAll(SIDEWAYS).forEach((part, i) => {
          part.scrollLeft = scrolled[i];
        });
        el.animate([{}, to], {
          duration,
          easing: springEasing(spring),
          fill: "forwards",
        }).onfinish = () => el.remove();
      });
    };
    // Only once: it is about the end.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
