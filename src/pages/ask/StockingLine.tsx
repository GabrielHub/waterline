import clsx from "clsx";
import { ask as copy } from "../../copy/ask";
import { stockingCopy } from "../../copy/stocking";
import type { StockingBand } from "../../domain/stocking";
import { LEVEL, LevelMark, TONE_TEXT } from "../../ui";

const percentText = (value: number): string => `${Math.round(value)}%`;

interface StockingLineProps {
  before: number;
  /** The level after a change, or the same as `before`. */
  after: number;
  band: StockingBand;
  className?: string;
}

function Band({ band }: { band: StockingBand }) {
  const { tone, icon: Icon } = LEVEL[band];
  return (
    <span className="font-semibold whitespace-nowrap">
      <Icon className={clsx("mr-1 inline size-4 align-[-3px]", TONE_TEXT[tone])} aria-hidden />
      {stockingCopy.bands[band]}
    </span>
  );
}

/**
 * How full the tank is and would be, in words, where there is no drawing. The colour is on the icon and the word stays
 * in ink, because amber words are too faint at this size.
 */
export function StockingLine({ before, after, band, className }: StockingLineProps) {
  const [from, to] = [percentText(before), percentText(after)];
  return (
    <p className={clsx("text-sm", className)}>
      {from === to ? copy.tank.stocked(to) : copy.tank.stockedAfter(from, to)} <Band band={band} />
    </p>
  );
}

/** The same as a figure under the drawing. It rolls when the change is shown or hidden. */
export function StockingFigure({ before, after, band, className }: StockingLineProps) {
  const [from, to] = [percentText(before), percentText(after)];
  return (
    <LevelMark percent={after} band={band} className={className}>
      {from === to
        ? copy.tank.level
        : `${copy.tank.levelAfter}, ${(after > before ? copy.tank.upFrom : copy.tank.downFrom)(from)}`}
    </LevelMark>
  );
}
