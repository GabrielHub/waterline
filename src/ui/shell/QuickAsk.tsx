import { useMemo } from "react";
import { useNavigate } from "react-router";
import { suggestQuestions } from "../../advisor";
import { ask as copy } from "../../copy/ask";
import { useKb } from "../../data";
import { useDesign } from "../../domain/store";
import { AskBox } from "../AskBox";
import { askUrl } from "../asking";
import { Dialog } from "../Dialog";
import { QuestionList } from "../QuestionList";

const SHOWN = 4;

/** A question box over any page. The answer opens on the ask page, beside the tank. */
export default function QuickAsk({ open, onClose }: { open: boolean; onClose: () => void }) {
  const design = useDesign();
  const kb = useKb();
  const navigate = useNavigate();
  const questions = useMemo(
    () => (open && kb ? suggestQuestions(design, kb).slice(0, SHOWN) : []),
    [open, design, kb],
  );
  const ask = (question: string) => {
    onClose();
    void navigate(askUrl(question));
  };
  return (
    <Dialog open={open} onClose={onClose} title={copy.quick.title(design.name)} size="md">
      <AskBox onAsk={ask} focusOnMount />
      {questions.length > 0 && (
        <>
          <h3 className="mt-5 text-sm">{copy.quick.suggestions}</h3>
          <QuestionList questions={questions} onAsk={ask} className="mt-1" />
        </>
      )}
    </Dialog>
  );
}
