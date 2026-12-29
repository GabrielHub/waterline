import clsx from "clsx";
import type { ReactNode } from "react";
import type { Severity } from "../domain/types";
import { markOf, TONE_TEXT } from "./tones";
import type { VerdictKind } from "./tones";
import { Unbroken } from "./Unbroken";

interface VerdictProps {
  verdict: VerdictKind;
  /** How serious the problem in the answer is. Its mark then takes the place of the verdict's. */
  severity?: Severity;
  /** The answer in one sentence: "Yes, six more cardinals fit." */
  headline: string;
  children?: ReactNode;
  size?: "md" | "lg";
  className?: string;
}

/** The answer first. Everything that explains it goes in `children`. */
export function Verdict({
  verdict,
  severity,
  headline,
  children,
  size = "lg",
  className,
}: VerdictProps) {
  const { icon: Icon, tone, label } = markOf(verdict, severity);
  const large = size === "lg";
  return (
    // Large, the mark stands above the answer, so that the answer starts where everything else on the page does.
    <div className={clsx(!large && "flex gap-3", className)}>
      <Icon
        className={clsx(
          "shrink-0",
          TONE_TEXT[tone],
          large ? "mb-3 size-7 md:mb-4 md:size-8" : "mt-0.5 size-5.5",
        )}
        strokeWidth={2.25}
        role="img"
        aria-label={label}
      />
      <div className="min-w-0 flex-1">
        <p
          className={clsx(
            "title text-balance",
            large ? "max-w-[24ch] text-2xl tracking-[-0.025em] md:text-3xl" : "text-lg",
          )}
        >
          <Unbroken>{headline}</Unbroken>
        </p>
        {children && <div className={large ? "mt-5" : "mt-3"}>{children}</div>}
      </div>
    </div>
  );
}
