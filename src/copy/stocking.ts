/** "a 182 L tank", "an 80 L tank". The size on the label, to compare with a minimum, not the water left beside stones and substrate. */
export const tankOf = (volume: string): string =>
  `${/^(8|11\b|18\b)/.test(volume) ? "an" : "a"} ${volume} tank`;

/** What animals would do to the stocking level, percent. Both numbers are rounded alike, so nothing goes "from 65% to 65%". */
export function levelChange(from: number, to: number): string {
  const [before, after] = [Math.round(from), Math.round(to)];
  if (before !== after) return `Stocking level would go from ${before}% to ${after}%.`;
  return after < 1
    ? "Stocking level would stay under 1%."
    : `Stocking level would stay at ${after}%.`;
}

/** Sentences shown beside the stocking level. Amounts arrive already formatted in the user's units. */
export const stockingCopy = {
  bands: {
    comfortable: "Comfortable",
    moderate: "Moderate",
    full: "Full",
    high: "Overstocked",
    severe: "Severely overstocked",
  },
  methods: {
    bioload: "Waste load",
    "inch-per-gallon": "1 inch per US gallon",
    "cm-per-litre": "1 cm per litre",
  },
  tooSmall: (p: { animals: string; need: string; have: string }) =>
    `${p.animals} need a tank of at least ${p.need}. Yours is ${tankOf(p.have)}.`,
  tooShort: (p: { animals: string; need: string; have: string }) =>
    `${p.animals} need a tank at least ${p.need} long. Your tank is ${p.have} long.`,
  tooSmallAndShort: (p: {
    animals: string;
    need: string;
    have: string;
    needLength: string;
    haveLength: string;
  }) =>
    `${p.animals} need a tank of at least ${p.need} that is at least ${p.needLength} long. Yours is ${tankOf(p.have)}, ${p.haveLength} long.`,
} as const;
