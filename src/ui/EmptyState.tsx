import clsx from "clsx";
import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  /** Says what to do next. */
  body?: ReactNode;
  action?: ReactNode;
  figure?: ReactNode;
  className?: string;
}

export function EmptyState({ title, body, action, figure, className }: EmptyStateProps) {
  return (
    <div className={clsx("max-w-[52ch] py-6", className)}>
      {figure && <div className="mb-5">{figure}</div>}
      <h2 className="text-xl">{title}</h2>
      {body && <p className="mt-2">{body}</p>}
      {action && <div className="mt-5 flex flex-wrap gap-2.5">{action}</div>}
    </div>
  );
}
