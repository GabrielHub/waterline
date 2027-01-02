import clsx from "clsx";
import { useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import type { AdvisorAction, Answer as AnswerData, Reason, Section } from "../../advisor";
import { ask as copy } from "../../copy/ask";
import { common } from "../../copy/common";
import type { Kb } from "../../data";
import { usePrefs } from "../../domain/store";
import { Button, ButtonLink, QuestionList, SEVERITY, TONE_TEXT, Unbroken } from "../../ui";
import { Basis, MovedOn } from "./Basis";
import { Done } from "./Done";
import { clashes, split, urgencyOf, whole } from "./headline";
import { applyChange, undoChange } from "./history";
import type { Entry } from "./history";
import { Numbers } from "./Numbers";
import { changesDesign, doneText, libraryPath } from "./proposals";
import type { ChangeAction } from "./proposals";
import { Questions } from "./Questions";
import { StockingLine } from "./StockingLine";
import { useMovedOn } from "./useMovedOn";

export interface AnswerProps {
  entry: Entry;
  answer: AnswerData;
  kb: Kb;
  /** Still being written: nothing can be pressed yet. */
  writing: boolean;
  onAsk: (question: string) => void;
  /** The change under the pointer or focus, to try it in the drawing. Null when it leaves. */
  onTry: (action: ChangeAction | null) => void;
  /** In a narrow pane beside the 3D view, where there is no room for large type. */
  compact?: boolean;
  /** Where the buttons that change the tank stay in view while the text scrolls. */
  foot?: HTMLElement | null;
  /** Pictures of what the answer is about, on screens too narrow to keep them beside it. */
  pictures?: ReactNode;
  /** The tank drawing, for the same screens. */
  tank?: ReactNode;
  /** The drawing is on screen, and the stocking level with it. Without one the answer tells the level itself. */
  drawn?: boolean;
}

/** Up to here a headline stands large in a narrow pane. */
const SHORT = 90;

/**
 * On the Ask page the first sentence is the title in the surface, and this is what follows it. In a narrow pane it is
 * all of it.
 */
function Headline({ answer, compact }: Pick<AnswerProps, "answer" | "compact">) {
  const mark = urgencyOf(answer);
  const words = compact ? answer.headline : split(answer.headline).rest;
  if (!mark && !words) return null;
  return (
    <p
      className={clsx(
        "title flex items-start gap-3 text-balance",
        compact && answer.headline.length > SHORT ? "text-lg" : compact ? "text-2xl" : "text-xl",
      )}
    >
      {mark && (
        <mark.icon
          className={clsx("mt-[0.14em] size-[1em] shrink-0", TONE_TEXT[mark.tone])}
          strokeWidth={2.25}
          role={words ? "img" : undefined}
          aria-label={words ? mark.label : undefined}
          aria-hidden={!words}
        />
      )}
      <span className="min-w-0">
        <Unbroken>{words ?? mark?.label ?? ""}</Unbroken>
      </span>
    </p>
  );
}

/** Labels come from the library and can be longer than a phone is wide. */
const WRAPS =
  "h-auto! max-w-full py-1.5 text-left whitespace-normal! max-md:min-h-11 pointer-coarse:min-h-11";

/**
 * The button that stands out: the first change, or the first job when that is what matters. A list of
 * equal suggestions has none, because the choice is up to the reader.
 */
function mainAction({ actions, verdict }: AnswerData): number {
  if (verdict === "info" && actions.filter((a) => a.type === "add-species").length > 1) return -1;
  return actions.findIndex((a) => changesDesign(a) || a.type === "water-change");
}

interface PointsProps {
  points: readonly Reason[];
  compact?: boolean;
}

/** What matters in ink, and how or why in quieter type below it. A problem has its mark after the last word. */
function Point({ text, detail, severity, compact }: Reason & { compact?: boolean }) {
  const mark = severity && severity !== "note" && SEVERITY[severity];
  return (
    <div className="min-w-0">
      <p className={clsx(!compact && "text-lg font-medium")}>
        {whole(text)}
        {mark && severity && (
          <span className="whitespace-nowrap">
            {"\u00a0"}
            <mark.icon
              className={clsx("inline size-[1.05em] align-[-0.16em]", TONE_TEXT[mark.tone])}
              role="img"
              aria-label={common.issues.severity[severity]}
            />
          </span>
        )}
      </p>
      {detail && <p className="mt-0.5 text-silt">{whole(detail)}</p>}
    </div>
  );
}

/** What to do, in this order. */
function Steps({ points, compact }: PointsProps) {
  return (
    <ol className={compact ? "space-y-3" : "space-y-4"}>
      {points.map((step, index) => (
        <li key={step.text} className="flex gap-3">
          <span
            className={clsx("title shrink-0", compact ? "w-5" : "w-8 text-2xl leading-6")}
            aria-hidden
          >
            {index + 1}
          </span>
          <Point {...step} compact={compact} />
        </li>
      ))}
    </ol>
  );
}

function Reasons({ points, compact }: PointsProps) {
  return (
    <ul className={compact ? "space-y-3" : "space-y-4"}>
      {points.map((point) => (
        <li key={point.text}>
          <Point {...point} compact={compact} />
        </li>
      ))}
    </ul>
  );
}

function Part({ title, points, numbered, compact }: Section & { compact?: boolean }) {
  const List = numbered ? Steps : Reasons;
  return (
    <section>
      <h3 className={compact ? "text-base" : "text-xl"}>{title}</h3>
      <div className={compact ? "mt-2" : "mt-4"}>
        <List points={points} compact={compact} />
      </div>
    </section>
  );
}

/** Other things the question could have meant. */
function Choices({ answer, onAsk, compact }: Pick<AnswerProps, "answer" | "onAsk" | "compact">) {
  return (
    <div>
      <h3 className={compact ? "text-base" : "text-xl"}>
        {answer.steps ? copy.answer.closer : copy.answer.choices}
      </h3>
      <ul className="mt-3 flex flex-wrap gap-2">
        {answer.choices?.map((choice) => (
          <li key={choice.question}>
            <Button
              size={compact ? "sm" : "md"}
              className={clsx(WRAPS, compact ? "min-h-9" : "min-h-11")}
              onClick={() => onAsk(choice.question)}
            >
              {choice.label}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Where the actions that only show something lead. */
function linkOf(action: Exclude<AdvisorAction, ChangeAction>): string {
  switch (action.type) {
    case "open":
      return libraryPath(action.kind, action.id);
    case "open-page":
      return `/${action.page}${action.hash ? `#${action.hash}` : ""}`;
    case "water-change":
      return "/plan";
  }
}

function Actions({
  entry,
  answer,
  kb,
  onTry,
  compact,
  offers,
  only,
}: Pick<AnswerProps, "entry" | "answer" | "kb" | "onTry" | "compact"> & {
  offers: (action: AdvisorAction, index: number) => boolean;
  /** Those that change the tank and those that only lead somewhere can stand in two places. */
  only?: "changes" | "links";
}) {
  const prefs = usePrefs();
  const main = mainAction(answer);
  const look = (index: number) =>
    ({
      variant: index === main ? "primary" : "secondary",
      size: index === main && !compact ? "lg" : "md",
      className: clsx(WRAPS, index === main && !compact ? "min-h-13" : "min-h-11"),
    }) as const;
  // A change and its undo replace each other, so the keyboard focus has to move along with them.
  const pressed = useRef<number | null>(null);
  const keepFocus = (index: number) => (el: HTMLButtonElement | null) => {
    if (!el || pressed.current !== index) return;
    pressed.current = null;
    el.focus({ preventScroll: true });
  };
  return (
    <ul className="flex flex-wrap items-center gap-2 print:hidden" aria-label={copy.answer.actions}>
      {answer.actions.map((action, index) => {
        if (!offers(action, index)) return null;
        if (only && (only === "changes") !== changesDesign(action)) return null;
        if (!changesDesign(action))
          return (
            <li key={index}>
              <ButtonLink to={linkOf(action)} {...look(index)}>
                {action.label}
              </ButtonLink>
            </li>
          );
        if (entry.applied[index])
          return (
            <li key={index}>
              <Done
                text={doneText(action, kb, prefs)}
                undoRef={keepFocus(index)}
                onUndo={() => {
                  pressed.current = index;
                  undoChange(entry.id, index);
                }}
              />
            </li>
          );
        return (
          <li key={index}>
            <Button
              {...look(index)}
              ref={keepFocus(index)}
              onClick={() => {
                pressed.current = index;
                applyChange(entry.id, index, action);
                onTry(null);
              }}
              onPointerEnter={() => onTry(action)}
              onPointerLeave={() => onTry(null)}
              onFocus={() => onTry(action)}
              onBlur={() => onTry(null)}
            >
              {action.label}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** The answer first, then why, then what can be changed, and the figures and sources for whoever opens them. */
export function Answer({
  entry,
  answer,
  kb,
  writing,
  onAsk,
  onTry,
  compact = false,
  foot,
  pictures,
  tank,
  drawn,
}: AnswerProps) {
  const old = useMovedOn(entry) && !writing;
  // What it offered to change may be wrong for the tank as it is now. What was done can still be undone.
  const offers = (action: AdvisorAction, index: number): boolean =>
    !old || !changesDesign(action) || index in entry.applied;
  const offered = answer.actions.filter(offers);
  // A button that changes the tank belongs with the advice. One that leads to more reading can wait until the end.
  const helps = offered.some((a) => changesDesign(a) || a.type === "water-change");
  const look = { entry, answer, kb, onTry, compact, offers };
  const apart = foot && offered.some(changesDesign);
  const actions = apart
    ? !offered.every(changesDesign) && <Actions {...look} only="links" />
    : offered.length > 0 && <Actions {...look} />;
  return (
    <div className={compact ? "space-y-6" : "space-y-8"}>
      <Headline answer={answer} compact={compact} />
      {/* The Ask page says so beside the title. */}
      {compact && old && <MovedOn onAsk={() => onAsk(entry.question)} />}
      {/* When something is wrong, what to do comes before what it looks like. */}
      {!answer.steps && pictures}
      {answer.steps && <Steps points={answer.steps} compact={compact} />}
      {answer.steps && pictures}
      {answer.reasons.length > 0 && <Reasons points={answer.reasons} compact={compact} />}
      {!drawn && answer.stocking && !clashes(answer, answer.stocking.band) && (
        <StockingLine {...answer.stocking} />
      )}
      {/* The answer comes before the question whether something else was meant. */}
      {answer.choices && !writing && <Choices answer={answer} onAsk={onAsk} compact={compact} />}
      {/* The drawing stands right above the buttons, so that whoever presses one sees the animals drop in. */}
      {tank}
      {apart && !writing && createPortal(<Actions {...look} only="changes" />, foot)}
      {!writing && helps && actions}
      {!writing && (
        <>
          {answer.sections?.map((section) => (
            <Part key={section.title} {...section} compact={compact} />
          ))}
          {!helps && actions}
          <div className="space-y-1">
            <Numbers entry={entry} answer={answer} kb={kb} />
            <Basis entry={entry} answer={answer} />
          </div>
          {answer.followUps.length > 0 && (
            <section>
              <h3 className={compact ? "text-base" : "sr-only"}>{copy.answer.followUps}</h3>
              {compact ? (
                <QuestionList questions={answer.followUps} onAsk={onAsk} className="mt-1" />
              ) : (
                <Questions questions={answer.followUps} onAsk={onAsk} />
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
