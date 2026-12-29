/** What ammonia and nitrite readings mean, and what they call for. The forecast, the rules and the tools share this. */

export type Toxin = "ammonia" | "nitrite";
export const TOXINS: readonly Toxin[] = ["ammonia", "nitrite"];

/** The first step on most home kits, ppm of ammonia or nitrite. A forecast below it counts as zero, a reading does not. */
export const CLEAR_PPM = 0.25;
/** From here on half the water is changed the same day, below it a quarter (article reading-test-results). */
export const URGENT_PPM = 0.5;
/** ppm of un-ionised ammonia: the most that fish stand for long, and the level where gills are damaged. */
export const FREE_AMMONIA_LIMITS = { watch: 0.02, harm: 0.05 } as const;
/**
 * From this much total ammonia in water below this pH, one large change raises pH and turns the ammonia toxic
 * (articles ammonia-toxicity and reading-test-results).
 */
export const TRAPPED_AMMONIA = { belowPh: 7, fromPpm: 5 } as const;
/** Percent of the water that can go at a time without moving pH much. */
export const SMALL_CHANGE = 10;

/** Share of total ammonia present as toxic NH3 (Emerson et al. 1975). */
export function unionisedFraction(ph: number, tempC: number): number {
  const pKa = 0.09018 + 2729.92 / (tempC + 273.15);
  return 1 / (1 + 10 ** (pKa - ph));
}

export const isTrapped = ({ ammonia, ph }: { ammonia: number; ph: number }): boolean =>
  ammonia >= TRAPPED_AMMONIA.fromPpm && ph < TRAPPED_AMMONIA.belowPh;

export interface ToxinResponse {
  /** Water to change today, percent. In small steps when the ammonia is trapped. */
  percent: 25 | 50;
  /** Bind the ammonia first and never change much water at once. */
  trapped: boolean;
  /** The readings that call for it. */
  shows: Toxin[];
}

/**
 * What a test with ammonia or nitrite in it calls for once animals are in the tank. Null only when both are zero: any
 * trace means that the filter falls behind, and nitrite can harm from 0.1 ppm (articles nitrite-and-chloride,
 * water-change-sizing and reading-test-results).
 */
export function toxinResponse(test: {
  ammonia?: number;
  nitrite?: number;
  ph: number;
  tempC: number;
}): ToxinResponse | null {
  const { ammonia = 0, nitrite = 0, ph, tempC } = test;
  const harmful = ammonia * unionisedFraction(ph, tempC) >= FREE_AMMONIA_LIMITS.harm;
  const shows = TOXINS.filter((name) => (name === "ammonia" ? ammonia : nitrite) > 0);
  if (!shows.length) return null;
  return {
    percent: Math.max(ammonia, nitrite) >= URGENT_PPM || harmful ? 50 : 25,
    trapped: isTrapped({ ammonia, ph }),
    shows,
  };
}
