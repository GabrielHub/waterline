import clsx from "clsx";
import { holdUnits } from "../format";

export interface Row {
  label: string;
  value: string;
  hint?: string;
  /** 0..1. Draws how much of the whole this row is. */
  share?: number;
  /** The sum, or the line that matters most. */
  strong?: boolean;
}

interface RowsProps {
  title?: string;
  rows: readonly (Row | false | null | undefined)[];
  className?: string;
}

const isRow = (row: Row | false | null | undefined): row is Row => !!row;

/** A readout: each figure in display type, what it is beside it, all along one invisible line. */
export function Rows({ title, rows, className }: RowsProps) {
  const shown = rows.filter(isRow);
  if (!shown.length) return null;
  return (
    <section className={clsx("max-w-160", className)}>
      {title && <h2 className="title mb-5 text-xl">{title}</h2>}
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] items-baseline gap-x-5 gap-y-4">
        {shown.map((row) => (
          <div key={row.label} className="col-span-2 grid grid-cols-subgrid items-baseline">
            <dt className={clsx("order-2 text-base", row.strong && "font-semibold")}>
              {row.label}
              {row.hint && (
                <span className="mt-0.5 block text-sm font-normal text-silt">
                  {holdUnits(row.hint)}
                </span>
              )}
              {row.share !== undefined && (
                <span
                  aria-hidden
                  className="mt-2 block h-2 rounded-full bg-ink transition-[clip-path] duration-500 ease-settle"
                  style={{
                    clipPath: `inset(0 ${(100 - Math.max(1.2, Math.min(100, row.share * 100))).toFixed(2)}% 0 0 round 99px)`,
                  }}
                />
              )}
            </dt>
            <dd
              className={clsx(
                "title text-right whitespace-nowrap",
                row.strong ? "text-xl md:text-2xl" : "text-lg md:text-xl",
              )}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export interface Amount {
  value: string;
  /** What the figure is: "potassium nitrate". */
  label: string;
  hint?: string;
}

/** Several answers of the same rank, all large: a recipe, or one amount in every unit. */
export function Figures({ title, amounts }: { title?: string; amounts: readonly Amount[] }) {
  if (!amounts.length) return null;
  return (
    <section>
      {title && <h2 className="title mb-6 text-xl">{title}</h2>}
      <dl className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-6 gap-y-6 md:gap-y-8 lg:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
        {amounts.map((amount) => (
          <div key={amount.label} className="flex flex-col">
            <dt className="order-2 mt-1 max-w-[18ch] text-base">
              {amount.label}
              {amount.hint && <span className="block text-sm text-silt">{amount.hint}</span>}
            </dt>
            <dd className="title text-2xl whitespace-nowrap md:text-3xl">{amount.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
