import clsx from "clsx";
import { useId } from "react";
import type { ReactNode } from "react";

interface SectionProps {
  title: string;
  note?: ReactNode;
  /** Sits at the end of the heading's line, usually a link. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A heading with what belongs to it below. */
export function Section({ title, note, aside, children, className }: SectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={clsx("min-w-0", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={id} className="text-2xl max-md:text-xl">
          {title}
        </h2>
        {aside && <div>{aside}</div>}
      </div>
      {note && <p className="mt-2 max-w-[68ch] text-silt">{note}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

/** The same on a page about one thing: on wide screens the heading stands in a column of its own. */
export function Chapter({ title, note, children, className }: Omit<SectionProps, "aside">) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={clsx(
        "grid gap-x-16 gap-y-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]",
        className,
      )}
    >
      <div>
        <h2 id={id} className="text-2xl max-md:text-xl">
          {title}
        </h2>
        {note && <p className="mt-2 max-w-[44ch] text-silt">{note}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
