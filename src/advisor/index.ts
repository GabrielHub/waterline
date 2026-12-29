import type { Kb } from "../data/kb";
import { useApp } from "../domain/store";
import type { TankDesign } from "../domain/types";
import { loadEar } from "./ear";
import { answerLocally } from "./engine";
import { answerRemotely } from "./remote";
import type { Answer, AskOptions, Turn } from "./types";

export { applyAction } from "./apply";
export { suggestQuestions } from "./suggestions";
export type {
  AdvisorAction,
  Answer,
  AnswerSource,
  AnswerVerdict,
  AskOptions,
  Choice,
  DesignChange,
  Fact,
  Intent,
  LibraryKind,
  Reason,
  Section,
  Suggestion,
  TestValues,
  Topic,
  Turn,
} from "./types";

/** How long the reader waits for a first word from Claude before the built-in answer is shown. */
const SILENCE_MS = 5000;

/**
 * Answers a question about a tank. The built-in engine always has an answer ready. When a backend is set up,
 * Claude writes the answer from the same calculations and the same library, and `onProgress` shows it as it
 * grows. Anything that goes wrong on the way leaves the built-in answer standing. When animals may be in danger,
 * or Claude is slow, the built-in answer is shown at once and only gives way to a finished one.
 */
export async function ask(
  question: string,
  design: TankDesign,
  kb: Kb,
  history: readonly Turn[] = [],
  options: AskOptions = {},
): Promise<Answer> {
  const app = useApp.getState();
  const {
    signal,
    onProgress,
    localOnly = false,
    prefs = app.prefs,
    sample = !app.hasOwnTank,
  } = options;
  signal?.throwIfAborted();
  const ear = await loadEar();
  signal?.throwIfAborted();
  const local = answerLocally(question, design, kb, history, { prefs, sample, ear });
  if (localOnly) return local;
  let shown = false;
  const showLocal = (): void => {
    shown = true;
    onProgress?.(local);
  };
  const urgent = local.severity === "stop" || local.severity === "warn";
  const patience = setTimeout(showLocal, urgent ? 0 : SILENCE_MS);
  const remote = await answerRemotely({
    question,
    design,
    kb,
    history,
    prefs,
    local,
    signal,
    onProgress: (partial) => {
      clearTimeout(patience);
      if (!shown) onProgress?.(partial);
    },
  });
  clearTimeout(patience);
  signal?.throwIfAborted();
  return remote ?? local;
}
