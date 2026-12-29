/** Names of the two weights of a tank, the same wherever both are shown. src/domain/geometry.ts works them out. */
export const weightCopy = {
  filled: "Filled tank without stand",
  total: "Total with estimated stand",
  /** Once the reader has entered what the stand weighs. */
  totalKnown: "Total with your stand",
} as const;
