import type { ReactNode } from "react";

/** A part of a question with a name of its own. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 font-sans text-base font-semibold tracking-normal">{title}</h2>
      {children}
    </section>
  );
}
