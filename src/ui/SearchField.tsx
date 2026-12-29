import clsx from "clsx";
import { Search, X } from "lucide-react";
import { useRef } from "react";
import type { ReactNode, Ref } from "react";
import { common } from "../copy/common";

interface SearchBoxProps {
  size: "md" | "lg";
  /** Set while there is something to clear. */
  onClear?: () => void;
  /** Gets the classes of the input. */
  children: (input: string) => ReactNode;
  ref?: Ref<HTMLDivElement>;
  className?: string;
  role?: "search";
}

/** The pale glass drop around everything that searches. */
export function SearchBox({ size, onClear, children, ref, className, role }: SearchBoxProps) {
  const large = size === "lg";
  return (
    <div
      ref={ref}
      role={role}
      className={clsx(
        "pane relative min-w-0 rounded-full border border-rim transition-colors duration-160 hover:border-ink",
        className,
      )}
    >
      <Search
        className={clsx(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-silt",
          large ? "left-5.5 size-5.5" : "left-4.5 size-5",
        )}
        aria-hidden
      />
      {children(
        // The ring is dark like the text, so it stands inside the pale glass: around it is water.
        clsx(
          "block w-full min-w-0 rounded-full bg-transparent text-ellipsis text-ink outline-offset-[-3px] [&::-webkit-search-cancel-button]:hidden",
          large ? "h-13.5 pl-14 text-lg" : "h-11.5 pl-12 text-base",
          onClear ? (large ? "pr-14" : "pr-12") : "pr-5",
        ),
      )}
      {onClear && (
        <button
          type="button"
          aria-label={common.combobox.clear}
          // Keeps the cursor in the input.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClear}
          className={clsx(
            "pinch absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-silt hover:text-ink",
            large ? "right-1.5" : "right-0.5",
          )}
        >
          <X className="size-5" aria-hidden />
        </button>
      )}
    </div>
  );
}

interface SearchFieldProps {
  /** For screen readers. */
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  size?: "md" | "lg";
  className?: string;
}

/** Searches what is on the page while you type. For choosing one thing from the library use `Combobox`. */
export function SearchField({
  label,
  placeholder,
  value,
  onChange,
  size = "md",
  className,
}: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange("");
    input.current?.focus();
  };
  return (
    <SearchBox role="search" size={size} onClear={value ? clear : undefined} className={className}>
      {(look) => (
        <input
          ref={input}
          type="search"
          aria-label={label}
          placeholder={placeholder}
          value={value}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && value) onChange("");
          }}
          className={look}
        />
      )}
    </SearchBox>
  );
}
