import { bandFor } from "../../../domain/stocking";
import type { StockingBand } from "../../../domain/stocking";

export interface BandRange {
  band: StockingBand;
  from: number;
  /** Null for the open end. */
  to: number | null;
}

/** Far past the last level that means anything. */
const SCAN_TO = 400;

/** The limits of each level, read from the function the planner uses so that this page cannot disagree with it. */
export function bandRanges(): BandRange[] {
  const ranges: BandRange[] = [{ band: bandFor(0), from: 0, to: null }];
  for (let percent = 1; percent <= SCAN_TO; percent += 1) {
    const band = bandFor(percent);
    const last = ranges[ranges.length - 1];
    if (band === last.band) continue;
    last.to = percent - 1;
    ranges.push({ band, from: percent - 1, to: null });
  }
  return ranges;
}
