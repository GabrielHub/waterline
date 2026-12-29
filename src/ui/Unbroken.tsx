import type { ReactNode } from "react";

/** Longer words may still break: in the largest type they would not fit on a narrow phone. */
const LONGEST = 16;

/**
 * Text whose names stay whole, so a heading never breaks "X-ray tetras" after "X-". The text itself stays as it
 * is, for copying and searching.
 */
export function Unbroken({ children }: { children: string }) {
  return children.split(/(\S+-\S+)/).map((part, i) =>
    i % 2 && part.length <= LONGEST ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** Text with a sign behind it, which stays with the last word when the text wraps. */
export function Signed({ children, sign }: { children: string; sign: ReactNode }) {
  const last = children.lastIndexOf(" ") + 1;
  return (
    <>
      {children.slice(0, last)}
      <span className="whitespace-nowrap">
        {children.slice(last)} {sign}
      </span>
    </>
  );
}
