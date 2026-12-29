import { Ban, CircleHelp, Scale } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const ICON = { unsuitable: Ban, law: Scale, doubt: CircleHelp } satisfies Record<
  string,
  LucideIcon
>;

export interface Notice {
  kind: keyof typeof ICON;
  text: string;
}

/** What somebody has to know before reading any figure on the page. */
export function Notices({ items }: { items: readonly Notice[] }) {
  if (!items.length) return null;
  return (
    <ul className="max-w-[60ch] space-y-2">
      {items.map(({ kind, text }) => {
        const Icon = ICON[kind];
        return (
          <li key={kind} className="flex gap-2.5">
            <Icon className="mt-0.5 size-5 shrink-0 text-amber" aria-hidden />
            <span>{text}</span>
          </li>
        );
      })}
    </ul>
  );
}
