import clsx from "clsx";
import { setupCopy } from "../../../copy/setup";
import type { Kb } from "../../../data";
import type { Preferences } from "../../../domain/types";
import { isAnswered, stepsFor } from "../form";
import type { SetupForm, StepId } from "../form";
import { answerOf } from "../summary";

interface AnswersProps {
  form: SetupForm;
  kb: Kb | null;
  prefs: Preferences;
  /** Questions already seen. One that was left open is listed with what the plan assumes. */
  passed: readonly StepId[];
  /** The setup budget to plan with, worked out only when it is needed. */
  spend: () => number;
  current: StepId | null;
  onGo: (step: StepId) => void;
}

/** Everything the plan works with so far, given or assumed. Each row leads back to its question. */
export function Answers({ form, kb, prefs, passed, spend, current, onGo }: AnswersProps) {
  const rows = stepsFor(form.start).flatMap((step) => {
    if (!passed.includes(step) && !isAnswered(step, form)) return [];
    const answer = answerOf(step, form, kb, prefs, spend);
    return answer ? [{ step, answer, question: setupCopy[step].short }] : [];
  });
  return (
    <ul className="-mx-3.5 space-y-0.5">
      {rows.map(({ step, answer, question }) => (
        <li key={step}>
          <button
            type="button"
            onClick={() => onGo(step)}
            aria-label={setupCopy.nav.change(question, answer)}
            aria-current={step === current ? "step" : undefined}
            className={clsx(
              "give block w-full origin-left rounded-md px-3.5 py-2 text-left",
              step === current ? "bg-water" : "hover:bg-water",
            )}
          >
            <span className="block text-sm text-silt">{question}</span>
            <span className="title block text-lg">{answer}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
