import clsx from "clsx";
import { library } from "../../../copy/library";
import { SEVERITY, TONE_TEXT, VERDICT } from "../../../ui";
import type { Fit, FitLevel } from "../lib/fit";

const LOOK: Record<FitLevel, { icon: typeof VERDICT.yes.icon; tone: keyof typeof TONE_TEXT }> = {
  yes: VERDICT.yes,
  maybe: SEVERITY.warn,
  no: SEVERITY.stop,
};

/** The mark of a level with what it means beside it. */
export function LevelWords({
  level,
  words,
  className,
}: {
  level: FitLevel;
  words: string;
  className?: string;
}) {
  const { icon: Icon, tone } = LOOK[level];
  return (
    <span className={clsx("flex items-start gap-1.5 text-sm", className)}>
      <Icon className={clsx("mt-0.5 size-4 shrink-0", TONE_TEXT[tone])} aria-hidden />
      <span className="min-w-0">
        {level === "no" && <span className="sr-only">{library.fit.noShort}. </span>}
        {level === "maybe" && <span className="sr-only">{library.fit.maybeShort}. </span>}
        {words}
      </span>
    </span>
  );
}

/** Whether something suits the tank, in an icon and a few words. Holds its place while the check runs. */
export function FitMark({ fit, className }: { fit: Fit | undefined; className?: string }) {
  if (!fit) return <span className={clsx("block h-5", className)} aria-hidden />;
  const words =
    fit.level === "yes"
      ? library.fit.yesShort
      : fit.topic
        ? library.fit.topics[fit.topic]
        : fit.level === "maybe"
          ? library.fit.maybeShort
          : library.fit.noShort;
  return <LevelWords level={fit.level} words={words} className={className} />;
}
