import { useMemo } from "react";
import { useDesign } from "../../domain/store";
import { hasMovedOn } from "./changes";
import type { Entry } from "./history";

/** Whether the tank has changed since the question was asked, other than through the answer. */
export function useMovedOn(entry: Entry | undefined): boolean {
  const now = useDesign();
  return useMemo(
    () => entry !== undefined && hasMovedOn(now, entry.tank, Object.values(entry.applied)),
    [now, entry],
  );
}
