import type { Ref } from "react";
import { ask as copy } from "../../copy/ask";
import type { Kb } from "../../data";
import { Unbroken } from "../../ui";
import type { Entry } from "./history";
import { Reply } from "./Reply";

interface ThreadProps {
  entry: Entry;
  /** True while the answer is being worked out. */
  working: boolean;
  ref: Ref<HTMLElement>;
  kb: Kb;
  onAsk: (question: string) => void;
  /** Where the buttons that change the tank stay in view while the text scrolls. */
  foot: HTMLElement | null;
}

/** The tank itself is in view beside the answer, and shows only what is real. */
const noPreview = () => {};

/** One question and its answer in a narrow pane. The Ask page has a layout of its own. */
export function Thread({ entry, working, ref, kb, onAsk, foot }: ThreadProps) {
  return (
    <article ref={ref} tabIndex={-1} aria-label={copy.thread.label} className="outline-none">
      <h2 className="font-sans text-base font-normal tracking-normal text-silt">
        <Unbroken>{entry.question}</Unbroken>
      </h2>
      <div className="mt-2">
        <Reply {...{ entry, kb, working, onAsk, foot }} onTry={noPreview} compact />
      </div>
    </article>
  );
}
