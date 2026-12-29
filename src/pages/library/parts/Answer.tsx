import clsx from "clsx";
import type { ReactNode } from "react";
import { Button, PageBar, TONE_TEXT, Unbroken } from "../../../ui";
import type { markOf } from "../../../ui";

interface AnswerProps {
  mark: ReturnType<typeof markOf>;
  /** The answer in one sentence. */
  headline: string;
  /** What it means for the tank, in one line. Phones say it under the picture: see AnswerDetail. */
  detail?: ReactNode;
  /** What can be done about it: a count and a button. */
  children?: ReactNode;
  /** The most important of these actions. It stays in view with the answer when the page is read on. */
  action?: ReactNode;
}

interface AddButtonProps {
  /** Everything it says where there is room: "Add 6 neon tetras". */
  label: string;
  /** The same on a phone, beside the count: "Add 6". */
  short: string;
  /** Set when the answer is no. The button then holds back. */
  against: boolean;
  onClick: () => void;
}

export const AddButton = ({ label, short, against, onClick }: AddButtonProps) => (
  <Button variant={against ? "secondary" : "primary"} onClick={onClick} aria-label={label}>
    <span className="max-md:hidden">{label}</span>
    <span className="md:hidden">{short}</span>
  </Button>
);

/** What an answer means for the tank, below the picture. Above it, it would push the picture off a small screen. */
export const AnswerDetail = ({ children }: { children: ReactNode }) => (
  <div className="mb-8 text-silt empty:hidden md:hidden">{children}</div>
);

/** Shorter answers are broken as well: with two lines each, the page keeps its place when the answer changes. */
const SHORT = 44;

/** The answer for the reader's tank, in the air over the name. It comes along as a line when that has scrolled away. */
export function Answer({ mark, headline, detail, children, action }: AnswerProps) {
  const { icon: Icon, tone, label } = mark;
  return (
    <>
      <div className="flex gap-3.5 max-md:gap-3">
        <Icon
          className={clsx("mt-1 size-7 shrink-0 max-md:mt-0.5 max-md:size-6", TONE_TEXT[tone])}
          strokeWidth={2.25}
          role="img"
          aria-label={label}
        />
        <div className="min-w-0">
          <p
            className={clsx(
              "title text-2xl text-balance max-md:text-xl max-md:[@media(height<44rem)]:text-lg",
              headline.length > SHORT ? "max-w-[26em]" : "max-w-[15em]",
            )}
          >
            <Unbroken>{headline}</Unbroken>
          </p>
          {detail && <div className="mt-2 max-w-[72ch] text-silt max-md:hidden">{detail}</div>}
          {children && (
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 max-md:-ml-9 max-md:mt-3 print:hidden">
              {children}
            </div>
          )}
        </div>
      </div>
      {action && (
        <PageBar>
          <Icon className={clsx("size-5 shrink-0", TONE_TEXT[tone])} aria-hidden />
          <p className="min-w-0 grow truncate font-semibold">
            <span className="max-md:hidden">{headline}</span>
            <span className="md:hidden">{label}</span>
          </p>
          {action}
        </PageBar>
      )}
    </>
  );
}
