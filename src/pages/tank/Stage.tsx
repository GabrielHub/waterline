import clsx from "clsx";
import type { RefObject } from "react";

interface StageProps {
  stage: RefObject<HTMLDivElement | null>;
  relaxing: boolean;
}

/** Where the simulator draws: the whole window, also behind what stands in front of it. */
export function Stage({ stage, relaxing }: StageProps) {
  return (
    <div
      ref={stage}
      className={clsx(
        "absolute inset-0 *:outline-none",
        // Two tones, so that one of them shows on any picture. With the controls hidden, nothing is drawn around it.
        !relaxing &&
          "after:pointer-events-none after:absolute after:inset-0 has-[:focus-visible:not([data-pointed])]:after:shadow-[inset_0_0_0_2px_var(--ink),inset_0_0_0_4px_var(--glass)]",
      )}
    />
  );
}
