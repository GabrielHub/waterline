import clsx from "clsx";
import { useMemo } from "react";
import { parseProse } from "../lib/prose";

/** The setting of everything meant to be read and not looked up. */
export const READING = "max-w-[68ch] text-[1.125rem]/[1.8125rem]";

/** Running text with its lists, at reading size and width. */
export function Prose({ text, className }: { text: string; className?: string }) {
  const blocks = useMemo(() => parseProse(text), [text]);
  return (
    <div className={clsx(READING, "space-y-5", className)}>
      {blocks.map((block, i) => {
        if (block.type === "paragraph") return <p key={i}>{block.text}</p>;
        const List = block.type === "steps" ? "ol" : "ul";
        return (
          <List
            key={i}
            className={clsx(
              "space-y-2.5 pl-7 marker:text-silt",
              block.type === "steps" ? "list-decimal" : "list-disc",
            )}
          >
            {block.items.map((item, n) => (
              <li key={n} className="pl-1">
                {item}
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
