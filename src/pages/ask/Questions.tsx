import clsx from "clsx";

interface QuestionsProps {
  questions: readonly string[];
  onAsk: (question: string) => void;
  /** The first thing in the water, as large as it gets. */
  large?: boolean;
  className?: string;
}

/** Ready-made questions as lines of type in the water. Pressing one asks it. */
export function Questions({ questions, onAsk, large = false, className }: QuestionsProps) {
  return (
    <ul className={className}>
      {questions.map((question) => (
        <li key={question}>
          <button
            type="button"
            onClick={() => onAsk(question)}
            className={clsx(
              "title wl-phrase give origin-left text-left text-balance decoration-[1.5px]!",
              large ? "py-2.5 text-xl xl:py-3 xl:text-2xl" : "py-2 text-lg xl:text-xl",
            )}
          >
            {question}
          </button>
        </li>
      ))}
    </ul>
  );
}
