import clsx from "clsx";
import { Check, Plus } from "lucide-react";
import { useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { MenuItem } from "./MenuItem";
import { Popover } from "./Popover";
import type { PopoverTriggerProps } from "./Popover";

interface PhraseProps {
  /** Says what it changes and what it is now, with the words in the sentence: "Change filter strength, now strong". */
  label: string;
  /** The words in the sentence. */
  children: string;
  /** What opens under them. */
  panel: (close: () => void) => ReactNode;
  /** Nothing is chosen, so the words stand back in the sentence. */
  quiet?: boolean;
  /** For panels with more than a few choices: on phones they are a sheet from the bottom with this title. */
  sheet?: string;
  /** The main button of that sheet. It stays in view. */
  footer?: (close: () => void) => ReactNode;
  /** See `Popover`. */
  clear?: boolean;
  className?: string;
}

/**
 * Words of a sentence that can be changed: press them to see what else they could say. Takes the type around it. Give
 * the sentence the class `sentence`, which keeps its lines a finger apart on touch screens.
 */
export function Phrase({
  label,
  children,
  panel,
  quiet,
  sheet,
  footer,
  clear,
  className,
}: PhraseProps) {
  return (
    <Popover
      label={label}
      placement="bottom-start"
      sheet={sheet}
      footer={footer}
      clear={clear}
      // The panel stands inside the sentence, but does not speak in its type.
      className={clsx("font-sans text-base font-normal tracking-normal", className)}
      trigger={(props) => (
        <Words {...props} label={label} quiet={quiet}>
          {children}
        </Words>
      )}
    >
      {panel}
    </Popover>
  );
}

interface WordsProps extends PopoverTriggerProps {
  label: string;
  quiet?: boolean;
  children: string;
}

/**
 * Browsers lay out a real button as one block, so a long one leaves half a line empty in the middle of a sentence.
 * These words break over lines like the rest of it, and do by hand what a button does by itself.
 */
function Words({ ref, popoverTarget, onClick, label, quiet, children, ...aria }: WordsProps) {
  const wasOpen = useRef(false);
  const toggle = () => {
    const panel = popoverTarget ? document.getElementById(popoverTarget) : null;
    // A press outside the panel closes it first, and a press on these words is outside.
    if (onClick) onClick();
    else if (wasOpen.current) panel?.hidePopover();
    else panel?.showPopover();
    wasOpen.current = false;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (event.repeat) return;
    wasOpen.current = aria["aria-expanded"];
    toggle();
  };
  return (
    <span
      ref={ref}
      role="button"
      tabIndex={0}
      {...aria}
      aria-label={label}
      onPointerDown={() => {
        wasOpen.current = aria["aria-expanded"];
      }}
      onClick={toggle}
      onKeyDown={onKeyDown}
      className="wl-phrase cursor-pointer whitespace-normal rounded-sm select-none"
      data-quiet={quiet ? "" : undefined}
    >
      {children}
    </span>
  );
}

interface SwitchPhraseProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The same words whether it is on or off. */
  children: string;
}

/** Words that can be added to a sentence and taken out again: "safe with shrimp". The sign before them tells which. */
export function SwitchPhrase({ checked, onChange, children }: SwitchPhraseProps) {
  const Sign = checked ? Check : Plus;
  const [first, ...others] = children.split(" ");
  return (
    <span
      role="button"
      tabIndex={0}
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (!event.repeat) onChange(!checked);
      }}
      className="wl-phrase cursor-pointer whitespace-normal rounded-sm select-none"
      data-quiet={checked ? undefined : ""}
    >
      {/* The sign never ends a line. */}
      <span className="whitespace-nowrap">
        <Sign
          className="mr-0.5 inline size-[0.85em] align-[-0.06em]"
          strokeWidth={2.5}
          aria-hidden
        />
        {first}
      </span>
      {others.map((word) => ` ${word}`)}
    </span>
  );
}

/** So many choices stand in one short column. More are a sheet on phones, and many are set in columns beside it. */
const FEW = 6;
const MANY = 12;

interface ChoicePhraseProps<T extends string> extends Omit<
  PhraseProps,
  "panel" | "footer" | "clear"
> {
  options: readonly { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
}

/** A `Phrase` with a list of choices, and how much each leaves where that is known. */
export function ChoicePhrase<T extends string>({
  options,
  value,
  onChange,
  sheet,
  ...rest
}: ChoicePhraseProps<T>) {
  const several = options.length > FEW;
  const many = options.length > MANY;
  return (
    <Phrase
      {...rest}
      sheet={several ? (sheet ?? rest.label) : undefined}
      clear={many}
      className={many ? "w-[58rem] p-1.5" : "min-w-60 p-1.5"}
      panel={(close) => (
        // In a sheet the words of the rows stand under its title.
        <ul
          className={clsx(
            several && "max-md:-mx-3.5",
            many && "md:columns-[13rem] md:gap-1.5 md:pointer-fine:[&_[data-row]]:min-h-9",
          )}
        >
          {options.map((option) => (
            <MenuItem
              key={option.value}
              icon={Check}
              chosen={option.value === value}
              onClick={() => {
                onChange(option.value);
                close();
              }}
            >
              <span className="min-w-0 grow">{option.label}</span>
              {option.count !== undefined && (
                <span className="pl-4 text-sm font-normal text-silt">{option.count}</span>
              )}
            </MenuItem>
          ))}
        </ul>
      )}
    />
  );
}
