import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

const LEAST = 380;
const MOST = 680;

/** Where something starts on the page, px. Movements of the page on its way in do not count. */
function topOf(element: HTMLElement): number {
  let top = 0;
  for (let at: Element | null = element; at instanceof HTMLElement; at = at.offsetParent)
    top += at.offsetTop;
  return top;
}

/**
 * Height of what fills the rest of the first screen, from where it starts down to the lower edge of the window. It
 * stays the same while the page is open, whatever the answer above it says: another height is another layout, and
 * nothing falls into that. `width` is that of the stage, which is known once the title over it has its size.
 */
export function useStageHeight(stage: RefObject<HTMLElement | null>, width: number): number {
  const [height, setHeight] = useState(LEAST);
  useLayoutEffect(() => {
    const measure = () => {
      if (stage.current)
        setHeight(Math.min(MOST, Math.max(LEAST, window.innerHeight - topOf(stage.current))));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [stage, width]);
  return height;
}
