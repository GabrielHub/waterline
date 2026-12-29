/** The part every range has in common, or null. */
export function overlapOf(ranges: readonly (readonly [number, number])[]): [number, number] | null {
  if (!ranges.length) return null;
  const low = Math.max(...ranges.map((r) => r[0]));
  const high = Math.min(...ranges.map((r) => r[1]));
  return low <= high ? [low, high] : null;
}
