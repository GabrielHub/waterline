import type { ReactNode } from "react";
import { method } from "../../../copy/method";
import type { ChapterId } from "../lib/chapters";

interface ChapterProps {
  id: ChapterId;
  children: ReactNode;
  limits: Readonly<Record<string, string>>;
}

/** One model: what it does, its numbers, then what it cannot do. */
export function Chapter({ id, children, limits }: ChapterProps) {
  const { title, lead } = method[id];
  return (
    <section aria-labelledby={id} className="space-y-16 max-md:space-y-12">
      <div>
        <h2
          id={id}
          tabIndex={-1}
          className="title scroll-mt-6 text-3xl leading-[1.05] text-balance outline-none lg:text-4xl"
        >
          {title}
        </h2>
        <p className="mt-5 max-w-[58ch] text-lg text-pretty lg:text-xl">{lead}</p>
      </div>
      {children}
      <Part title={method.limitsTitle}>
        <ul className="grid gap-x-16 gap-y-6 lg:grid-cols-2">
          {Object.entries(limits).map(([key, limit]) => (
            <li key={key} className="max-w-[56ch]">
              {limit}
            </li>
          ))}
        </ul>
      </Part>
    </section>
  );
}

interface PartProps {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}

/** A passage of a chapter under its own heading. */
export function Part({ title, note, children }: PartProps) {
  return (
    <div>
      <h3 className="title text-xl">{title}</h3>
      {note && <p className="mt-2 max-w-[64ch] text-silt">{note}</p>}
      <div className="mt-5">{children}</div>
    </div>
  );
}
