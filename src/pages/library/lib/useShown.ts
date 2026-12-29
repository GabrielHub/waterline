import { useState } from "react";

/** So many more than usual, for what is added while the reader looks on. */
const MORE = 10;

/**
 * How many of the ones in the reader's tank are drawn beside the large one. `most` is enough to see that there are many,
 * but every one that is added now comes in, also where that many were there before.
 */
export function useShown(kept: number, most: number): number {
  const [first] = useState(kept);
  const added = Math.max(0, kept - Math.max(first, most));
  return Math.min(kept, most + Math.min(MORE, added));
}
