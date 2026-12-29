import clsx from "clsx";
import { useLayoutEffect, useRef } from "react";
import { useExit } from "../tank/exit";
import { comeFrom } from "./travel";

/** Up to four lines beside the box. */
const LONG = 140;

interface QuestionProps {
  children: string;
  /** Where it was written or pressed. Null for one that was there on arrival. */
  from: DOMRect | null;
}

/** What was asked, in the air above its answer. It comes from the place where it was written, and goes under with it. */
export function Question({ children, from }: QuestionProps) {
  const ref = useRef<HTMLParagraphElement>(null);
  const start = useRef(from);
  useLayoutEffect(() => {
    if (ref.current && start.current) comeFrom(ref.current, start.current);
    start.current = null;
  }, []);
  useExit(ref, { translate: "0 3rem", opacity: 0 }, { duration: 420, spring: "settle" });
  return (
    <p
      ref={ref}
      className={clsx(
        "title wrap-anywhere",
        children.length > LONG ? "text-lg" : "text-xl md:text-2xl",
      )}
    >
      {children}
    </p>
  );
}
