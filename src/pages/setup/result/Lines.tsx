import type { ReactNode } from "react";

export interface Line {
  id: string;
  text: string;
}

interface LinesProps {
  lines: readonly Line[];
  icon: ReactNode;
}

/** Short statements that belong together, each with the same mark. */
export function Lines({ lines, icon }: LinesProps) {
  return (
    <ul className="space-y-3">
      {lines.map(({ id, text }) => (
        <li key={id} className="flex gap-3">
          {icon}
          <span className="max-w-[60ch] min-w-0">{text}</span>
        </li>
      ))}
    </ul>
  );
}
