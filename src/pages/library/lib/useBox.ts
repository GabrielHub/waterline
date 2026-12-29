import { useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

interface Box {
  width: number;
  height: number;
}

/** Size of an element in whole px. 0 until measured. It must not be held open by what is drawn from the result. */
export function useBox<T extends Element>(): [RefObject<T | null>, Box] {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<Box>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      const next = { width: Math.round(width), height: Math.round(height) };
      setBox((old) => (old.width === next.width && old.height === next.height ? old : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, box];
}
