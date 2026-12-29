import { Fragment } from "react";
import type { ReactNode } from "react";

/** The names of the blanks in a sentence of the copy: "lengthCm" in "{lengthCm} long". */
type Blanks<T extends string> = T extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Blanks<Rest>
  : never;

interface SentenceProps<T extends string> {
  /** With its blanks in braces. */
  text: T;
  /** What goes into each blank: words or a figure that can be changed. */
  parts: Record<Blanks<T>, ReactNode>;
}

const BLANK = /(\{\w+\}[^\s{]*)/;

/** A sentence with parts that can be changed. The comma after a part stays on its line. */
export function Sentence<T extends string>({ text, parts }: SentenceProps<T>) {
  const filled: Partial<Record<string, ReactNode>> = parts;
  return text.split(BLANK).map((piece, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{piece}</Fragment>;
    const end = piece.indexOf("}");
    return (
      <span key={i} className="whitespace-nowrap">
        {filled[piece.slice(1, end)]}
        {piece.slice(end + 1)}
      </span>
    );
  });
}
