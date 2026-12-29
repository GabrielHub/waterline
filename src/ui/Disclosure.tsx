import clsx from "clsx";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

interface DisclosureProps {
  summary: ReactNode;
  children: ReactNode;
  /** Starts unfolded. */
  open?: boolean;
  /** `quiet` for detail most people skip, `heading` for a part of a page, `field` for settings folded into a line. */
  look?: "quiet" | "heading" | "field";
  /** Builds the content only while it is open. For long lists. */
  lazy?: boolean;
  className?: string;
}

const SUMMARY = {
  quiet:
    "-ml-2 inline-flex min-h-9 items-center gap-1 rounded-full py-1 pr-3.5 pl-2 text-sm text-silt hover:bg-water hover:text-ink max-md:min-h-11 pointer-coarse:min-h-11",
  heading:
    "title -ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-full py-1 pr-4 pl-2 text-lg hover:bg-water",
  field:
    "flex min-h-12 items-center justify-between gap-3 rounded-lg border border-rim bg-glass py-2.5 pr-4 pl-5",
};

/**
 * Something that opens below its own line, and what follows moves with it. Where a browser cannot animate to the height
 * of the content it opens at once.
 */
export function Disclosure({
  summary,
  children,
  open = false,
  look = "quiet",
  lazy = false,
  className,
}: DisclosureProps) {
  const [shown, setShown] = useState(open);
  return (
    <details
      open={open}
      className={clsx("wl-details", className)}
      onToggle={(event) => {
        // One inside this one reports here too.
        if (event.target === event.currentTarget) setShown(event.currentTarget.open);
      }}
    >
      <summary
        className={clsx(
          "give origin-left list-none [&::-webkit-details-marker]:hidden",
          SUMMARY[look],
        )}
      >
        {look === "field" ? (
          <>
            <span className="min-w-0">{summary}</span>
            <ChevronDown className="wl-turn size-5 shrink-0 text-silt" data-half aria-hidden />
          </>
        ) : (
          <>
            <ChevronRight className="wl-turn size-4 shrink-0 text-silt" aria-hidden />
            <span className="min-w-0">{summary}</span>
          </>
        )}
      </summary>
      <div className={look === "field" ? "pt-4" : "pt-2 pb-1"}>
        {(!lazy || shown || open) && children}
      </div>
    </details>
  );
}
