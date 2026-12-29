import clsx from "clsx";
import type { ReactNode } from "react";
import { stockingCopy } from "../copy/stocking";
import type { StockingBand } from "../domain/stocking";
import { Rolling } from "./Rolling";
import { LEVEL, TONE_TEXT } from "./tones";

interface LevelMarkProps {
  /** Share of the waste the tank can handle, as `stocking()` gives it. */
  percent: number;
  band: StockingBand;
  /** `line` for a bar, `beside` next to a drawing or in a list of figures, `large` as the answer of a page. */
  size?: "line" | "beside" | "large";
  /** One or two short lines under the word: what the figure is, or what it was before. Not in a `line`. */
  children?: ReactNode;
  className?: string;
}

const FIGURE = {
  line: "text-lg",
  beside: "text-3xl tracking-[-0.03em]",
  large: "text-4xl tracking-[-0.03em]",
};

/**
 * How full the tank is, the same way everywhere: the figure, the mark of the level and its word. The mark says nothing
 * about problems between animals. Those have a mark and a count of their own beside it.
 */
export function LevelMark({ percent, band, size = "beside", children, className }: LevelMarkProps) {
  const { icon: Icon, tone } = LEVEL[band];
  const word = stockingCopy.bands[band];
  const figure = (
    <Rolling className={clsx("title shrink-0 whitespace-nowrap", FIGURE[size])}>
      {`${Math.round(percent).toLocaleString("en-US")}%`}
    </Rolling>
  );
  const mark = (look: string) => (
    <Icon className={clsx("shrink-0", TONE_TEXT[tone], look)} strokeWidth={2.25} aria-hidden />
  );

  if (size === "line")
    return (
      // Always one line. A word that has no room beside the figure falls into the next one, which does not show.
      <p
        className={clsx(
          "flex h-7 min-w-0 flex-wrap content-start gap-x-2 overflow-hidden *:flex *:h-7 *:items-center",
          className,
        )}
      >
        <span className="gap-2">
          {figure}
          {mark("size-4.5")}
        </span>
        <span className="font-semibold whitespace-nowrap">{word}</span>
      </p>
    );

  const large = size === "large";
  return (
    <div className={clsx(large ? "space-y-2" : "flex items-center gap-4", className)}>
      {large ? <p>{figure}</p> : figure}
      <div className="min-w-0">
        <p
          className={clsx(
            "flex items-center",
            large ? "title gap-2.5 text-2xl" : "gap-1.5 font-semibold",
          )}
        >
          {mark(large ? "size-7" : "size-4.5")}
          {word}
        </p>
        {children && (
          <div className={clsx("text-silt", large ? "mt-1" : "text-sm")}>{children}</div>
        )}
      </div>
    </div>
  );
}
