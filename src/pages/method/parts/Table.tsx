import clsx from "clsx";
import type { ReactNode } from "react";
import { Part } from "./Chapter";

export interface TableRow {
  key: string;
  /** One cell per column. The first is the row's heading. */
  cells: readonly ReactNode[];
  /** Totals: set apart by weight and size. */
  strong?: boolean;
}

interface TableProps {
  /** Visible heading above the table. */
  caption: string;
  note?: ReactNode;
  /** Empty strings hide the header row's words but keep the column. */
  columns: readonly string[];
  rows: readonly TableRow[];
}

/** First column reads as text, the rest as figures. The row under the pointer lights up, which is all the ruling it needs. */
export function Table({ caption, note, columns, rows }: TableProps) {
  const headed = columns.some(Boolean);
  return (
    <Part title={caption} note={note}>
      <div className="-mx-4 max-w-[56rem] overflow-x-auto">
        <table className="w-full border-separate border-spacing-0">
          <caption className="sr-only">{caption}</caption>
          {headed && (
            <thead>
              <tr className="text-left text-sm text-silt">
                {columns.map((label, i) => (
                  <th
                    key={i}
                    scope="col"
                    className={clsx(
                      "px-4 pb-2 align-bottom font-normal",
                      i > 0 && "text-right max-md:px-2 max-md:last:pr-4",
                    )}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map(({ key, cells, strong }) => (
              <tr key={key} className="transition-colors hover:bg-water">
                {cells.map((cell, i) =>
                  i === 0 ? (
                    <th
                      key={i}
                      scope="row"
                      className={clsx(
                        "rounded-l-md px-4 py-2 text-left max-md:pr-2",
                        strong ? "pt-4 font-semibold" : "font-normal",
                      )}
                    >
                      {cell}
                    </th>
                  ) : (
                    <td
                      key={i}
                      className={clsx(
                        "px-4 py-2 text-right text-balance last:rounded-r-md max-md:px-2 max-md:last:pr-4",
                        strong && "title pt-4 text-lg md:text-xl",
                        typeof cell === "string" && "min-[22rem]:whitespace-nowrap",
                      )}
                    >
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Part>
  );
}
