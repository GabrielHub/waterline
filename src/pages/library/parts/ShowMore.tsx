import { library } from "../../../copy/library";
import { Button } from "../../../ui";
import { readNumber, useFilterParams } from "../lib/params";

const copy = library.index;
const STEP = 60;

/**
 * The beginning of a long list, and the button that adds to it. How much is there is in the address, so whoever comes
 * back finds the list as long as it was.
 */
export function useShown<T>(items: readonly T[]) {
  const [params, change] = useFilterParams();
  const limit = readNumber(params, "show") ?? STEP;
  const rest = items.length - limit;
  return {
    shown: rest > 0 ? items.slice(0, limit) : items,
    more: rest > 0 && (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button onClick={() => change({ show: limit + STEP })}>
          {copy.more(Math.min(rest, STEP))}
        </Button>
        <p>{copy.shown(limit, items.length)}</p>
      </div>
    ),
  };
}
