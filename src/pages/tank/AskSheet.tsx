import { useEffect, useRef, useState } from "react";
import { ask as askCopy } from "../../copy/ask";
import { tank as copy } from "../../copy/tank";
import { KB_PARTS, useKb } from "../../data";
import { useDesign } from "../../domain/store";
import { AskBox, Sheet, TextLink } from "../../ui";
import { stopAnswer, useDraft, useThread } from "../ask/history";
import { Thread } from "../ask/Thread";
import { askHere } from "./asking";
import { useTank } from "./store";

const close = () => useTank.setState({ panel: "none" });

/** The latest answer beside the tank. Earlier ones are on the Ask page. */
export default function AskSheet() {
  const design = useDesign();
  const kb = useKb(KB_PARTS);
  const open = useTank((s) => s.panel === "ask");
  const asked = useTank((s) => s.asked);
  const thread = useThread(design.id);
  const draft = useDraft(design.id);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const article = useRef<HTMLElement>(null);
  const busy = draft !== undefined && draft.id === asked;
  const entry = busy ? draft : thread.find((item) => item.id === asked);

  // A follow-up replaces the answer, which has to be read from its beginning.
  useEffect(() => {
    article.current?.scrollIntoView({ block: "nearest" });
  }, [asked]);

  if (!kb) return null;
  const ask = (question: string) => askHere(design, question, kb);
  return (
    <>
      <p role="status" className="sr-only">
        {open && !busy && entry?.answer ? askCopy.thread.ready(entry.answer.headline) : ""}
      </p>
      <Sheet
        open={open && entry !== undefined}
        onClose={close}
        title={copy.ask.title}
        modal={false}
        footer={
          <>
            {/* What the answer offers to do is in view however long it is. */}
            <div ref={setFoot} className="mb-3 empty:hidden" />
            <AskBox
              placeholder={askCopy.box.followUp}
              onAsk={ask}
              busy={busy}
              onStop={() => stopAnswer(design.id)}
            />
          </>
        }
      >
        {entry && (
          <>
            <Thread entry={entry} working={busy} ref={article} kb={kb} onAsk={ask} foot={foot} />
            <p className="mt-6 text-sm">
              <TextLink to="/ask">{copy.ask.open}</TextLink>
            </p>
          </>
        )}
      </Sheet>
    </>
  );
}
