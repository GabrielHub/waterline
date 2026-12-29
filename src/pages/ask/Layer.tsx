import clsx from "clsx";
import { useRef } from "react";
import type { ReactNode } from "react";
import { useExit } from "../tank/exit";

interface LayerProps {
  children: ReactNode;
  /** Comes up from the deep. What is there on arrival does not move. */
  rises: boolean;
  className?: string;
}

/** An answer, or what stood there before it. When the next one comes it sinks and fades. */
export function Layer({ children, rises, className }: LayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  useExit(ref, { translate: "0 5rem", opacity: 0 }, { duration: 420, spring: "settle" });
  return (
    <div
      ref={ref}
      className={clsx(
        rises &&
          "transition-[translate,opacity] delay-100 duration-800 ease-float starting:translate-y-20 starting:opacity-0",
        className,
      )}
    >
      {children}
    </div>
  );
}
