import clsx from "clsx";
import type { ReactNode } from "react";

interface FactsProps {
  children: ReactNode;
  /** One column, for places too narrow for more. */
  narrow?: boolean;
  className?: string;
}

/** Labelled values. The value is what is read, so it is the larger of the two. */
export function Facts({ children, narrow = false, className }: FactsProps) {
  return (
    <dl
      className={clsx(
        "grid",
        narrow ? "gap-y-5" : "grid-cols-2 gap-x-8 gap-y-8 xl:grid-cols-3",
        className,
      )}
    >
      {children}
    </dl>
  );
}

interface FactProps {
  label: string;
  children: ReactNode;
  /** Smaller line under the value. */
  note?: ReactNode;
  /** Takes the whole width, for sentences. */
  wide?: boolean;
  /** For the two or three figures that decide. */
  large?: boolean;
}

/** Values up to this length fit beside another one on a phone. */
const SHORT = 16;

export function Fact({ label, children, note, wide = false, large = false }: FactProps) {
  const long = note !== undefined || (typeof children === "string" && children.length > SHORT);
  return (
    <div className={clsx("min-w-0", wide ? "col-span-full" : long && "max-sm:col-span-full")}>
      <dt className="text-sm text-silt">{label}</dt>
      <dd className="mt-1">
        <span className={clsx("title block", large ? "text-3xl max-md:text-2xl" : "text-lg")}>
          {children}
        </span>
        {note && <span className="mt-1.5 block max-w-[60ch] text-silt">{note}</span>}
      </dd>
    </div>
  );
}
