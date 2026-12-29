import { useEffect } from "react";
import { tank as copy } from "../../../copy/tank";
import { Button } from "../../../ui";

interface ListNoteProps {
  /** Said while there is nothing to choose from. */
  children: string;
  /** Set when the list did not load. The connection coming back is reason enough to try again as well. */
  onRetry?: (() => void) | false;
}

/** Stands in the place of a shelf that has nothing on it, or nothing yet. */
export function ListNote({ children, onRetry }: ListNoteProps) {
  useEffect(() => {
    if (!onRetry) return;
    window.addEventListener("online", onRetry);
    return () => window.removeEventListener("online", onRetry);
  }, [onRetry]);
  return (
    <div
      role="status"
      className="flex flex-1 flex-wrap content-start items-center gap-x-4 gap-y-3 px-6 pt-2 @max-3xl:px-5"
    >
      <p>{children}</p>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          {copy.missing.retry}
        </Button>
      )}
    </div>
  );
}
