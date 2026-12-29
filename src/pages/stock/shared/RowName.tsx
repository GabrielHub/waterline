import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Unbroken } from "../../../ui";

interface RowNameProps {
  name: string;
  /** Id of the details that it unfolds. */
  controls: string;
  open: boolean;
  onToggle: () => void;
  /** A small sign behind the name. */
  mark?: ReactNode;
}

/** The name of an animal, which unfolds its details. The signs stay with the last word when a long name wraps. */
export function RowName({ name, controls, open, onToggle, mark }: RowNameProps) {
  const last = name.lastIndexOf(" ") + 1;
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      // The padding makes a target of 44 px for fingers, and the margin takes it back from the layout.
      className="relative max-w-full rounded-sm text-left title text-lg max-md:-my-2.5 max-md:py-2.5 pointer-coarse:-my-2.5 pointer-coarse:py-2.5"
    >
      <Unbroken>{name.slice(0, last)}</Unbroken>
      <span className="whitespace-nowrap">
        {name.slice(last)} {mark}{" "}
        <ChevronDown
          className={clsx(
            "inline size-4 align-[-0.15em] text-silt transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </span>
    </button>
  );
}
