import clsx from "clsx";
import { ask as copy } from "../../copy/ask";
import { Button } from "../../ui";
import { Answer } from "./Answer";
import type { AnswerProps } from "./Answer";

interface ReplyProps extends Omit<AnswerProps, "answer" | "writing"> {
  /** The answer is still on its way. */
  working: boolean;
}

/** What came of a question: the answer, how far it has got, or why there is none. */
export function Reply({ entry, working, ...rest }: ReplyProps) {
  const { answer, outcome } = entry;
  const { compact, onAsk } = rest;
  const line = compact ? undefined : "text-lg";
  return (
    <div aria-busy={working}>
      {answer && <Answer entry={entry} answer={answer} writing={working} {...rest} />}
      {working && (
        // Most answers are there at once, so this only appears when one takes a while.
        <p className={clsx("wl-late", line, answer && "mt-6")}>
          {!answer
            ? copy.thread.working
            : answer.by === "local"
              ? copy.thread.waiting
              : copy.thread.writing}
        </p>
      )}
      {!working && outcome !== "answered" && (
        <div className={clsx("flex flex-wrap items-center gap-4", answer && "mt-6")}>
          <p className={line}>
            {outcome === "failed"
              ? copy.thread.failed
              : answer
                ? copy.thread.cut
                : copy.thread.stopped}
          </p>
          <Button onClick={() => onAsk(entry.question)}>{copy.thread.askAgain}</Button>
        </div>
      )}
    </div>
  );
}
