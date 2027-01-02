import clsx from "clsx";
import type { ReactNode } from "react";
import { stockCopy } from "../../../copy/stock";
import type { StockingBand } from "../../../domain/stocking";
import type { Issue } from "../../../domain/types";
import { LevelMark, SEVERITY, TONE_TEXT } from "../../../ui";
import { stopAbove } from "../logic/stop";

interface StopMarkProps {
  percent: number;
  band: StockingBand;
  /** What to fix in the tank, worst first. */
  issues: readonly Issue[];
  size?: "line" | "beside" | "large";
  children?: ReactNode;
  className?: string;
}

/** The level as everywhere, except that "Comfortable" and its tick give way to a problem that is serious. */
export function StopMark({
  percent,
  band,
  issues,
  size = "beside",
  children,
  className,
}: StopMarkProps) {
  const stop = stopAbove(issues);
  if (!stop)
    return (
      <LevelMark percent={percent} band={band} size={size} className={className}>
        {children}
      </LevelMark>
    );
  const { icon: Icon, tone } = SEVERITY.stop;
  const figure = `${Math.round(percent).toLocaleString("en-US")}%`;
  const mark = (look: string) => (
    <Icon className={clsx("shrink-0", TONE_TEXT[tone], look)} strokeWidth={2.25} aria-hidden />
  );
  if (size === "line")
    return (
      // A word that has no room beside the figure falls into the next line, which does not show, as in LevelMark.
      <p
        className={clsx(
          "flex h-7 min-w-0 flex-wrap content-start gap-x-2 overflow-hidden *:flex *:h-7 *:items-center",
          className,
        )}
      >
        <span className="gap-2">
          <span className="title shrink-0 text-lg whitespace-nowrap">{figure}</span>
          {mark("size-4.5")}
        </span>
        <span className="font-semibold whitespace-nowrap">{stockCopy.level.attention}</span>
      </p>
    );
  const large = size === "large";
  return (
    <div className={clsx(large ? "space-y-2" : "flex items-center gap-4", className)}>
      <p
        className={clsx(
          "title shrink-0 tracking-[-0.03em] whitespace-nowrap",
          large ? "text-4xl" : "text-3xl",
        )}
      >
        {figure}
      </p>
      <div className="min-w-0">
        <p className={clsx("flex", large ? "title gap-2.5 text-2xl" : "gap-1.5 font-semibold")}>
          {mark(large ? "mt-[0.1em] size-7" : "mt-[0.2em] size-4.5")}
          {stop.title}
        </p>
        {children && (
          <div className={clsx("text-silt", large ? "mt-1" : "text-sm")}>{children}</div>
        )}
      </div>
    </div>
  );
}
