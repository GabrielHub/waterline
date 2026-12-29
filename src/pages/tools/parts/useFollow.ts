import { useEffect, useRef, useState } from "react";
import { everyFrame, isCalm, pull, SPRING } from "../../../ui";

/** Sizes that go to their new values like things in water, so that a drawing does not jump with every key. */
export function useFollow<T extends object>(target: T): T {
  const [shown, setShown] = useState(target);
  const speeds = useRef<Partial<Record<keyof T, number>>>({});
  const at = useRef(target);
  const wanted = Object.values(target).join();
  useEffect(() => {
    const keys = (Object.keys(target) as (keyof T)[]).filter((k) => typeof target[k] === "number");
    const show = (next: T) => {
      at.current = next;
      setShown(next);
    };
    if (isCalm()) {
      show(target);
      return;
    }
    return everyFrame((seconds) => {
      const next = { ...target };
      let moves = false;
      for (const key of keys) {
        const goal = Number(target[key]);
        const one = { value: Number(at.current[key]), speed: speeds.current[key] ?? 0 };
        pull(one, goal, SPRING.settle, seconds);
        speeds.current[key] = one.speed;
        const near = 1e-3 * Math.max(1, Math.abs(goal));
        if (Math.abs(one.value - goal) < near && Math.abs(one.speed) < near) continue;
        moves = true;
        Object.assign(next, { [key]: one.value });
      }
      show(next);
      return moves;
    });
    // The words stand for the sizes, which are a new object with every render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  return shown;
}
