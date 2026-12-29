import clsx from "clsx";

interface QuestionListProps {
  questions: readonly string[];
  onAsk: (question: string) => void;
  className?: string;
}

/** Ready-made questions. Choosing one asks it. */
export function QuestionList({ questions, onAsk, className }: QuestionListProps) {
  return (
    <ul className={clsx("space-y-0.5", className)}>
      {questions.map((question) => (
        <li key={question}>
          <button
            type="button"
            onClick={() => onAsk(question)}
            className="give -ml-4 flex min-h-11 max-w-[calc(100%+2rem)] origin-left items-center rounded-lg px-4 py-2 text-left text-base underline decoration-rim underline-offset-5 hover:bg-water hover:decoration-ink"
          >
            {question}
          </button>
        </li>
      ))}
    </ul>
  );
}
