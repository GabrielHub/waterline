import clsx from "clsx";
import { ChevronDown, CircleAlert } from "lucide-react";
import { useId } from "react";
import type { ComponentProps, ReactNode } from "react";
import { common } from "../copy/common";

/** Ids that tie a control to its label, hint and error. Spread onto the control. */
export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
}

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  /** Keeps the label for screen readers only, when the surroundings already say it. */
  hideLabel?: boolean;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}

/** Label, hint and error around any single control. */
export function Field({
  label,
  hint,
  error,
  optional = false,
  hideLabel = false,
  className,
  children,
}: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ");
  return (
    <div className={clsx("flex min-w-0 flex-col gap-2", className)}>
      <label htmlFor={id} className={clsx("text-sm font-medium", hideLabel && "sr-only")}>
        {label}
        {optional && <span className="font-normal text-silt"> ({common.field.optional})</span>}
      </label>
      {children({
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm text-cardinal">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-sm text-silt">
          {hint}
        </p>
      )}
    </div>
  );
}

const FIELD_LOOK =
  "w-full min-w-0 border border-rim bg-glass px-5 text-base text-ink outline-offset-0 transition-colors duration-160 not-disabled:hover:border-ink aria-invalid:border-2 aria-invalid:border-cardinal disabled:opacity-45";

/** Shared look of everything you can type into. */
export const inputClass = `h-12 rounded-full ${FIELD_LOOK}`;

export function TextInput({ className, type = "text", ...rest }: ComponentProps<"input">) {
  return <input type={type} className={clsx(inputClass, className)} {...rest} />;
}

/** For more than a line of text. It grows with what is written, up to a point. */
export function TextArea({ className, rows = 3, ...rest }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={rows}
      className={clsx(
        "field-sizing-content max-h-72 min-h-28 resize-none rounded-lg py-3 leading-6",
        FIELD_LOOK,
        className,
      )}
      {...rest}
    />
  );
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectProps<T extends string> extends Omit<
  ComponentProps<"select">,
  "value" | "onChange"
> {
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
}

/**
 * The platform's own select: it opens the native picker on phones and needs no re-teaching. With a mouse, browsers that
 * can style the list show it as a pane like every other menu.
 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  className,
  ...rest
}: SelectProps<T>) {
  return (
    <span className={clsx("relative block", rest.disabled && "opacity-45", className)}>
      <select
        value={value}
        onChange={(event) => {
          const next = options.find((option) => option.value === event.target.value);
          if (next) onChange(next.value);
        }}
        className={clsx(inputClass, "wl-select truncate pr-11 disabled:opacity-100")}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-silt"
        aria-hidden
      />
    </span>
  );
}
