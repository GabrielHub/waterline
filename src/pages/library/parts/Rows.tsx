import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

interface RowGroupProps {
  /** Without a title it is one plain list, as for search results. */
  title?: string;
  /** Stands in the water under the title, or beside it where there is one column. */
  figure?: ReactNode;
  children: ReactNode;
}

/** A run of rows. Its title stands beside it and stays in view while the rows go by. */
export function RowGroup({ title, figure, children }: RowGroupProps) {
  const rows = <ul className="grid gap-x-16 gap-y-9 xl:grid-cols-2">{children}</ul>;
  if (!title) return rows;
  return (
    <section className="mt-20 gap-x-16 first:mt-12 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] max-md:mt-14 max-md:first:mt-9">
      <div className="max-lg:mb-7">
        <div className="lg:sticky lg:top-[calc(var(--bar-top)+var(--cover-top)+2rem)] max-lg:flex max-lg:items-end max-lg:justify-between max-lg:gap-6">
          <h2 className="text-2xl max-md:text-xl">{title}</h2>
          {figure && <div className="shrink-0 lg:mt-6">{figure}</div>}
        </div>
      </div>
      {rows}
    </section>
  );
}

interface RowProps {
  to: string;
  title: string;
  figure?: ReactNode;
  /** One or two lines under the title. */
  detail?: ReactNode;
  /** Short facts under that. */
  meta?: ReactNode;
}

export function Row({ to, title, figure, detail, meta }: RowProps) {
  const [params] = useSearchParams();
  return (
    <li>
      <Link
        to={to}
        state={{ from: params.toString() }}
        className="group flex items-start gap-5 rounded-sm outline-offset-6"
      >
        {figure && <span className="shrink-0">{figure}</span>}
        <span className="min-w-0 max-w-[62ch]">
          <span className="title block text-lg decoration-rim decoration-1 underline-offset-4 group-hover:underline">
            {title}
          </span>
          {detail && <span className="mt-1 block text-silt">{detail}</span>}
          {meta && (
            <span className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
              {meta}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
