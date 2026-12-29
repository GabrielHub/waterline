import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { ask as copy } from "../../copy/ask";
import { Button, TONE_TEXT } from "../../ui";
import { urgencyOf } from "./headline";
import type { Entry } from "./history";

/** Two lines or so of a long question, cut between two words. It is there in full once it is open. */
const shortened = (question: string): string =>
  question.length > 110 ? `${question.slice(0, 100).replace(/[\s,.]+\S*$/, "")}…` : question;

interface RowProps {
  entry: Entry;
  onOpen: () => void;
  className?: string;
}

/** A question that is not open: what was asked and the short answer, so that the list can be scanned. */
function EarlierRow({ entry, onOpen, className }: RowProps) {
  const mark = entry.answer && urgencyOf(entry.answer);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={false}
      className="give group block w-full origin-left py-2.5 text-left"
    >
      <span
        className={clsx(
          "title decoration-current/45 underline-offset-4 wrap-anywhere group-hover:underline",
          className,
        )}
      >
        {shortened(entry.question)}
        {mark && (
          <span className="whitespace-nowrap">
            {"\u00a0"}
            <mark.icon
              className={clsx("inline size-[0.95em] align-[-0.12em]", TONE_TEXT[mark.tone])}
              role="img"
              aria-label={mark.label}
            />
          </span>
        )}
      </span>
      <span className="mt-0.5 line-clamp-2 text-sm text-silt">
        {entry.answer?.headline ?? copy.thread.unanswered}
      </span>
    </button>
  );
}

interface EarlierProps {
  /** Oldest first, without the one that is open. */
  entries: readonly Entry[];
  onOpen: (id: string) => void;
}

/** Listed before the rest are folded away. */
const SHOWN = 4;

/** Older questions have sunk: the newest lies on top, the oldest at the bottom. Pressing one brings it back up. */
export function Earlier({ entries, onOpen }: EarlierProps) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // The button is gone, so the keyboard goes on with the first question that it brought up.
    if (all) list.current?.children[SHOWN]?.querySelector("button")?.focus({ preventScroll: true });
  }, [all]);
  const sunk = entries.toReversed();
  const shown = all ? sunk : sunk.slice(0, SHOWN);
  const rest = sunk.length - shown.length;
  return (
    <div className="w-full">
      <ol ref={list} className="-mt-1">
        {shown.map((entry, depth) => (
          <li key={entry.id}>
            <EarlierRow
              entry={entry}
              onOpen={() => onOpen(entry.id)}
              className={depth === 0 ? "text-xl" : depth < SHOWN - 1 ? "text-lg" : "text-base"}
            />
          </li>
        ))}
      </ol>
      {rest > 0 && (
        <Button size="sm" className="mt-3" onClick={() => setAll(true)}>
          {copy.thread.showAll(rest)}
        </Button>
      )}
    </div>
  );
}
