import clsx from "clsx";
import { CircleCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { planCopy } from "../../../copy/plan";
import { SEVERITY, TONE_TEXT } from "../../../ui";
import type { Tone } from "../../../ui";
import type { SectionId } from "../logic/places";
import type { Health } from "../logic/water";

const MARK: Record<Health, { tone: Tone; icon: LucideIcon }> = {
  ...SEVERITY,
  good: { tone: "fern", icon: CircleCheck },
};

/** The sign of a state. It has a name for screen readers, so the colour never stands alone. */
export function HealthMark({ health, className }: { health: Health; className?: string }) {
  const { tone, icon: Icon } = MARK[health];
  return (
    <Icon
      className={clsx("shrink-0", TONE_TEXT[tone], className)}
      role="img"
      aria-label={planCopy.words[health]}
    />
  );
}

/** A state with its text. */
export function Status({
  health,
  children,
  className,
}: {
  health: Health;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={clsx("flex items-start gap-2.5", className)}>
      <HealthMark health={health} className="mt-0.75 size-4.5" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** The mark follows the last word, wherever the line ends. */
export function WithMark({ health, children }: { health: Health; children: ReactNode }) {
  const mark = (
    <>
      <span className="sr-only">, </span>
      <HealthMark health={health} className="ml-[0.4em] inline size-[0.8em] align-[-0.06em]" />
    </>
  );
  if (typeof children !== "string")
    return (
      <>
        {children}
        {mark}
      </>
    );
  const last = children.lastIndexOf(" ") + 1;
  return (
    <>
      {children.slice(0, last)}
      <span className="whitespace-nowrap">
        {children.slice(last)}
        {mark}
      </span>
    </>
  );
}

interface SectionProps {
  id: SectionId;
  /** The answer in one line. It is the heading. */
  headline: ReactNode;
  /** Shown beside the answer, unless all is well. */
  health?: Health;
  /** Why, in a sentence or two. */
  detail?: ReactNode;
  /** Stands at the right of the answer: its one button or its settings. */
  aside?: ReactNode;
  /** Keeps room for a long answer, so that what lies under it stays put when the answer changes. */
  steady?: boolean;
  children?: ReactNode;
  className?: string;
}

/** One part of the plan, named for whoever jumps to it. */
export function Section({
  id,
  headline,
  health,
  detail,
  aside,
  steady = false,
  children,
  className,
}: SectionProps) {
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-label={planCopy.sections[id]}
      className={clsx("scroll-mt-[calc(var(--page-bar)+1.25rem)] outline-none", className)}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
        <div className="min-w-0 flex-[1_1_28rem]">
          <h2
            className={clsx(
              "max-w-[27ch] text-2xl",
              steady && "flex min-h-[3lh] flex-col justify-end max-md:min-h-[4lh]",
            )}
          >
            <span className="block">
              {health && health !== "good" ? (
                <WithMark health={health}>{headline}</WithMark>
              ) : (
                headline
              )}
            </span>
          </h2>
          {detail && <div className="mt-2.5 max-w-[62ch] space-y-1">{detail}</div>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
