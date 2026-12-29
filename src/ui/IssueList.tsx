import clsx from "clsx";
import { CircleCheck } from "lucide-react";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { common } from "../copy/common";
import type { Issue, Severity } from "../domain/types";
import { SEVERITY, TONE_TEXT } from "./tones";
import { Unbroken } from "./Unbroken";
import { usePointed } from "./usePointed";

interface IssueListProps {
  issues: readonly Issue[];
  /** Shown when there are none. */
  empty?: string;
  /** Called with the animals of the issue that is pointed at or has the focus, and with an empty list after. */
  onHighlight?: (speciesIds: readonly string[]) => void;
  /** Buttons for one issue, for example "Remove goldfish". */
  actions?: (issue: Issue) => ReactNode;
  className?: string;
}

const ORDER: Record<Severity, number> = { stop: 0, warn: 1, note: 2 };

export function IssueList({
  issues,
  empty = common.issues.none,
  onHighlight,
  actions,
  className,
}: IssueListProps) {
  const { pointed, row } = usePointed<readonly string[]>(issues.map((i) => i.id).join());
  useEffect(() => {
    if (!pointed || !onHighlight) return;
    onHighlight(pointed);
    return () => onHighlight([]);
  }, [pointed, onHighlight]);
  if (!issues.length)
    return (
      <p className={clsx("flex items-center gap-2.5 text-base", className)}>
        <CircleCheck className="size-5.5 shrink-0 text-fern" aria-hidden />
        {empty}
      </p>
    );
  const sorted = [...issues].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  return (
    <ul className={clsx("space-y-8", className)}>
      {sorted.map((issue) => {
        const { icon: Icon, tone } = SEVERITY[issue.severity];
        return (
          <li key={issue.id} className="flex gap-3.5" {...row(issue.id, issue.speciesIds)}>
            <Icon
              className={clsx("mt-0.5 size-5.5 shrink-0", TONE_TEXT[tone])}
              role="img"
              aria-label={common.issues.severity[issue.severity]}
            />
            <div className="min-w-0 flex-1">
              <h3 className="text-lg">
                <Unbroken>{issue.title}</Unbroken>
              </h3>
              <p className="mt-1.5 max-w-[62ch] text-base text-silt">{issue.detail}</p>
              {issue.fix && (
                <p className="mt-2 max-w-[62ch] text-base">
                  <span className="sr-only">{common.issues.fix}: </span>
                  {issue.fix}
                </p>
              )}
              {actions && (
                <div className="mt-4 flex flex-wrap gap-2 empty:hidden">{actions(issue)}</div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
