import clsx from "clsx";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface MenuItemProps {
  icon: LucideIcon;
  /** For a list with one choice. The icon marks the chosen row and is left out of the others. */
  chosen?: boolean;
  children: ReactNode;
  onClick: () => void;
}

/** One row of a menu in a `Popover`, a `Sheet` or a `Dialog`. Goes into a list. Arrow keys move between rows. */
export function MenuItem({ icon: Icon, chosen, children, onClick }: MenuItemProps) {
  return (
    <li>
      <button
        type="button"
        data-row
        aria-current={chosen || undefined}
        onClick={onClick}
        className={clsx(
          "give flex min-h-11 w-full items-center gap-3 rounded-lg px-3.5 py-2 text-left text-base hover:bg-water",
          chosen && "font-semibold",
        )}
      >
        <Icon
          className={clsx(
            "size-4.5 shrink-0",
            chosen === undefined && "text-silt",
            chosen === false && "invisible",
          )}
          strokeWidth={2}
          aria-hidden
        />
        {children}
      </button>
    </li>
  );
}
