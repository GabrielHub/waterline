import clsx from "clsx";
import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { tank as copy } from "../../copy/tank";
import { Marker, Tooltip } from "../../ui";
import type { PopoverTriggerProps } from "../../ui";

/** A drop on the glass in front of the 3D view. */
export function Panel({ className, ...rest }: ComponentProps<"div">) {
  return (
    <div
      className={clsx("pane pointer-events-auto rounded-[1.75rem] shadow-float", className)}
      {...rest}
    />
  );
}

/** A drop that holds a row of tools. As high as the question box, so all of them stand on one line. */
export function ToolRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Panel
      role="toolbar"
      aria-label={label}
      // The labels keep clear of the drop, not only of the button in it.
      className="p-1.5 [&_[role=tooltip]]:-translate-y-2"
    >
      <div className="relative flex">
        <Marker active="[data-here] > span" />
        {children}
      </div>
    </Panel>
  );
}

interface ToolButtonProps extends Partial<PopoverTriggerProps> {
  icon: LucideIcon;
  label: string;
  /** Whether there is room for the word beside the icon. */
  words?: boolean;
  /** The red marker stands under it: the tool in the hand, or the view in use. */
  chosen?: boolean;
  /** Says what it does where the word alone does not. */
  hint?: string;
  shortcut?: string;
  onClick?: () => void;
}

/** Icon and word side by side, or stacked where a thumb has to hit it. */
export function ToolButton({
  icon: Icon,
  label,
  words = true,
  chosen,
  hint,
  shortcut,
  ...rest
}: ToolButtonProps) {
  const button = (
    <button
      type="button"
      aria-pressed={chosen}
      data-here={chosen ? "" : undefined}
      aria-keyshortcuts={shortcut}
      className={clsx(
        "give relative flex h-11 min-w-11 items-center justify-center rounded-full font-medium hover:bg-water aria-expanded:bg-water",
        "max-md:h-13 max-md:min-w-0 max-md:flex-1 max-md:rounded-md max-md:text-xs",
        words && "md:px-3.5",
      )}
      {...rest}
    >
      <span className="flex h-9.5 items-center gap-2 max-md:h-full max-md:flex-col max-md:justify-center max-md:gap-0.5">
        <Icon className="size-5 shrink-0" strokeWidth={2} aria-hidden />
        <span className={words ? undefined : "sr-only"}>{label}</span>
      </span>
    </button>
  );
  const text = hint ?? label;
  return (
    <Tooltip
      text={shortcut ? copy.dock.withKey(text, shortcut) : text}
      placement="top"
      naming={!hint}
    >
      {button}
    </Tooltip>
  );
}
