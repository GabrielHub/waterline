import { useEffect, useRef } from "react";
import { disturb } from "../../../ui";

/** A title that changes while it is afloat moves the water it floats in. */
export function useStir(title: string): void {
  const last = useRef(title);
  useEffect(() => {
    if (last.current === title) return;
    const shorter = title.length < last.current.length;
    last.current = title;
    const strength = shorter ? -150 : 150;
    disturb(window.innerWidth * 0.12, strength, 70);
    disturb(window.innerWidth * 0.34, strength * -0.5, 60);
  }, [title]);
}
