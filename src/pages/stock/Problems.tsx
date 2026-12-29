import { memo } from "react";
import type { Ref } from "react";
import { stockCopy } from "../../copy/stock";
import type { Kb } from "../../data";
import { canWatch, keepAndWatch, stopWatching } from "../../domain/toFix";
import type { ToFix } from "../../domain/toFix";
import type { Issue, Preferences, TankDesign } from "../../domain/types";
import { Button, IssueList, Disclosure } from "../../ui";
import { useFixes } from "./hooks";
import { applyWithUndo } from "./shared/undo";

const copy = stockCopy.issues;

interface ProblemsProps {
  /** For the button beside the stocking level, which leads here. */
  headingRef: Ref<HTMLHeadingElement>;
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  fix: ToFix;
  onHighlight: (speciesIds: readonly string[]) => void;
}

/**
 * What is wrong with the mix, each with a button that puts it right, or takes note that the owner lives with it. Plain
 * advice is folded away below.
 */
export const Problems = memo(function Problems({
  headingRef,
  design,
  kb,
  prefs,
  fix,
  onHighlight,
}: ProblemsProps) {
  const { items, notes, watched } = fix;
  const { fixes, current } = useFixes(items, design, kb, prefs);
  // The advice waits for the buttons, because one of them may be the whole of it.
  const shown = (issue: Issue): Issue => {
    const known = fixes.get(issue.id);
    return !known || known.some(({ isAdvice }) => isAdvice) ? { ...issue, fix: undefined } : issue;
  };
  return (
    <section className="mt-14">
      <h2 id="fix" ref={headingRef} tabIndex={-1} className="text-xl outline-none">
        {copy.title}
      </h2>
      <IssueList
        className="mt-4"
        issues={items.map(shown)}
        empty={copy.none}
        onHighlight={onHighlight}
        actions={(issue) => (
          <>
            {fixes.get(issue.id)?.map((offer) => (
              <Button
                key={offer.id}
                size="sm"
                onClick={() => {
                  const now = current(issue, offer);
                  if (now) applyWithUndo(now.patch, now.done);
                }}
              >
                {offer.label}
              </Button>
            ))}
            {canWatch(issue) && (
              <Button
                size="sm"
                onClick={() => applyWithUndo(keepAndWatch(design, kb, issue), copy.watch.done)}
              >
                {copy.watch.label}
              </Button>
            )}
          </>
        )}
      />
      {notes.length > 0 && (
        <Disclosure summary={copy.notes(notes.length)} className="mt-3">
          <IssueList
            issues={notes}
            onHighlight={onHighlight}
            actions={(issue) =>
              watched.has(issue.id) && (
                <Button
                  size="sm"
                  onClick={() => applyWithUndo(stopWatching(design, issue), copy.unwatch.done)}
                >
                  {copy.unwatch.label}
                </Button>
              )
            }
          />
        </Disclosure>
      )}
    </section>
  );
});
