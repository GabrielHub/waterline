import clsx from "clsx";
import { useId } from "react";
import type { ReactNode } from "react";
import { Marker } from "../../../ui";

export interface Option<T extends string> {
  value: T;
  title: string;
  /** A figure beside the title, for comparing the options: a price, a count. */
  note?: ReactNode;
  hint?: ReactNode;
  /** A picture of the answer. Decorative: the title has to say it as well. */
  figure?: ReactNode;
}

interface GroupProps<T extends string> {
  /** Names the group. */
  legend: string;
  /** Shows the name over the answers. Otherwise the question above already says it. */
  named?: boolean;
  options: readonly Option<T>[];
  className?: string;
}

interface ChoiceProps<T extends string> extends GroupProps<T> {
  value: T | null;
  onChange: (value: T) => void;
}

/** The whole answer gives way under the finger. Wide ones less, or their far end would jump. */
const PRESS =
  "transition-[scale,background-color] duration-420 ease-press active:duration-60 active:scale-[0.975]";
const FOCUS =
  "outline-offset-2 has-focus-visible:outline-2 has-focus-visible:outline-ink has-focus-visible:outline-solid";
/** As large as the answer, so that all of it comes into view with the focus. */
const INPUT = "absolute inset-0 cursor-[inherit] appearance-none outline-none";

export function Legend({ children }: { children: ReactNode }) {
  return <legend className="mb-2 text-base font-semibold">{children}</legend>;
}

interface NameProps {
  /** Chosen: the drop of the `Marker` around the answers runs behind it. */
  on: boolean;
  className?: string;
  children: ReactNode;
}

/** The words of an answer. Its first letter stands in line with the text around it, whether or not it is chosen. */
export const Name = ({ on, className, children }: NameProps) => (
  <span
    data-here={on ? "" : undefined}
    className={clsx(
      "title relative -mx-3.5 block w-fit rounded-full px-3.5 pt-0.5 pb-1.5 transition-colors duration-200",
      on && "text-paper",
      className,
    )}
  >
    {children}
  </span>
);

/** One answer from a few that need a word of explanation: big lines, a drop behind the one that counts. */
export function Lines<T extends string>({
  legend,
  named = false,
  options,
  value,
  onChange,
  even = false,
  className,
}: ChoiceProps<T> & {
  /** All lines get the same height, for a scale that stands beside them. */
  even?: boolean;
}) {
  const name = useId();
  const pictured = options.some((o) => o.figure);
  const explained = options.some((o) => o.hint);
  return (
    <fieldset className={clsx("@container min-w-0", className)}>
      {named ? <Legend>{legend}</Legend> : <legend className="sr-only">{legend}</legend>}
      {/* As wide as the drop, which starts a little before the words. */}
      <div className={clsx("relative -mx-4", even && "grid auto-rows-fr")}>
        <Marker shape="behind" />
        {options.map(({ value: v, title, note, hint, figure }) => (
          <label
            key={v}
            className={clsx(
              PRESS,
              FOCUS,
              "relative grid origin-left cursor-pointer items-center gap-x-6 rounded-lg px-4 hover:bg-water",
              explained ? "py-2 @xl:grid-cols-[13.5rem_minmax(0,1fr)]" : "py-0.5",
              pictured &&
                // With large text the picture gives way, not the words.
                "grid-cols-[minmax(0,1fr)_min(6rem,26%)] @xl:grid-cols-[14.5rem_minmax(0,1fr)_6rem]!",
            )}
          >
            <input
              type="radio"
              name={name}
              value={v}
              checked={v === value}
              onChange={() => onChange(v)}
              className={INPUT}
            />
            <span
              className={clsx(
                // Clear of the drop, which reaches a little beyond the words.
                "flex flex-wrap items-baseline gap-x-6.5 gap-y-1.5",
                pictured && "@max-xl:col-start-1",
              )}
            >
              <Name
                on={v === value}
                className={
                  explained
                    ? "text-xl tracking-[-0.025em] sm:text-[1.75rem] sm:leading-8"
                    : "text-lg sm:text-xl"
                }
              >
                {title}
              </Name>
              {note && <span className="text-sm">{note}</span>}
            </span>
            {hint && (
              <span className="max-w-[60ch] text-pretty @max-xl:text-sm @xl:py-1.5">{hint}</span>
            )}
            {pictured && (
              <span
                className="flex h-20 items-center justify-center @max-xl:col-start-2 @max-xl:row-span-2 @max-xl:row-start-1"
                aria-hidden
              >
                {figure}
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One answer from a few that say everything themselves: words in a row. */
export function Words<T extends string>({
  legend,
  named = true,
  options,
  value,
  onChange,
  hint,
  className,
}: ChoiceProps<T> & {
  /** What the marked answer means. */
  hint?: ReactNode;
}) {
  const name = useId();
  return (
    <fieldset className={clsx("min-w-0", className)}>
      {named ? <Legend>{legend}</Legend> : <legend className="sr-only">{legend}</legend>}
      <div className="relative -ml-4 flex flex-wrap gap-1">
        <Marker shape="behind" />
        {options.map(({ value: v, title }) => (
          <label
            key={v}
            data-here={v === value ? "" : undefined}
            className={clsx(
              "give title relative flex min-h-11 cursor-pointer items-center rounded-full px-4 pb-1 text-xl",
              v === value ? "text-paper" : "hover:bg-water",
              FOCUS,
            )}
          >
            <input
              type="radio"
              name={name}
              value={v}
              checked={v === value}
              onChange={() => onChange(v)}
              className={INPUT}
            />
            {title}
          </label>
        ))}
      </div>
      {hint && <p className="mt-2 max-w-[60ch]">{hint}</p>}
    </fieldset>
  );
}

/** One answer from a few that are best seen: the picture is what you press. */
export function Pictures<T extends string>({
  legend,
  named = false,
  options,
  value,
  onChange,
  grid = "grid-cols-2 sm:grid-cols-3",
  rows = false,
  about,
  className,
}: ChoiceProps<T> & {
  /** What the marked answer means. Stands over the pictures. */
  about?: ReactNode;
  /** Columns of the pictures. */
  grid?: string;
  /** On phones each picture stands beside its words, for answers that need explaining. */
  rows?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={clsx("min-w-0", className)}>
      {named ? <Legend>{legend}</Legend> : <legend className="sr-only">{legend}</legend>}
      {about && (
        <p className="mb-5 max-w-[60ch]" aria-live="polite">
          {about}
        </p>
      )}
      <div
        className={clsx(
          "relative -ml-3.5 grid gap-x-5 gap-y-7 pl-3.5 max-sm:gap-x-4",
          rows && "max-sm:gap-y-4",
          grid,
        )}
      >
        <Marker shape="behind" />
        {options.map(({ value: v, title, hint, figure }) => (
          <label
            key={v}
            className={clsx(
              PRESS,
              FOCUS,
              "group/picture relative cursor-pointer rounded-sm",
              rows && "max-sm:grid max-sm:grid-cols-[min(7rem,32%)_minmax(0,1fr)] max-sm:gap-x-4",
            )}
          >
            <input
              type="radio"
              name={name}
              value={v}
              checked={v === value}
              onChange={() => onChange(v)}
              className={clsx(INPUT, "z-1 rounded-sm")}
            />
            {figure}
            <span className={clsx("block", rows ? "sm:mt-2.5" : "mt-2")}>
              <Name on={v === value} className="text-lg">
                {title}
              </Name>
              {hint && <span className="block text-sm">{hint}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface PicksProps<T extends string> extends GroupProps<T> {
  values: readonly T[];
  onChange: (values: T[]) => void;
  /** The picture stands over its words, where there are many to look through. */
  tall?: boolean;
}

/** Any number of animals to tick. One that is ticked swims forward. */
export function Picks<T extends string>({
  legend,
  named = false,
  options,
  values,
  onChange,
  tall = false,
  className,
}: PicksProps<T>) {
  return (
    <fieldset className={clsx("@container min-w-0", className)}>
      {named ? <Legend>{legend}</Legend> : <legend className="sr-only">{legend}</legend>}
      <div
        className={clsx(
          "grid gap-x-6 gap-y-2",
          tall ? "@md:grid-cols-2 @xl:grid-cols-3" : "@xl:grid-cols-2",
        )}
      >
        {options.map(({ value: v, title, hint, figure }) => {
          const on = values.includes(v);
          return (
            <label
              key={v}
              className={clsx(
                PRESS,
                FOCUS,
                "group/pick relative -mx-3 grid cursor-pointer grid-cols-[min(1.5rem,8%)_minmax(0,1fr)_min(6.5rem,28%)] items-center gap-x-[min(0.75rem,3.4%)] rounded-lg px-3 py-2.5 hover:bg-water",
                tall
                  ? "@md:grid-cols-[1.5rem_minmax(0,1fr)] @md:grid-rows-[6.5rem_auto] @md:items-start"
                  : "@xl:min-h-24 xl:grid-cols-[1.5rem_minmax(0,1fr)_8rem]",
              )}
            >
              <span className={clsx("relative aspect-square w-full", tall && "@md:row-start-2")}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => onChange(on ? values.filter((o) => o !== v) : [...values, v])}
                  className="wl-check peer absolute inset-0 cursor-[inherit] appearance-none rounded-[8px] border border-rim bg-glass outline-none group-hover/pick:border-ink forced-colors:appearance-auto"
                />
                <span
                  className="wl-check-fill pointer-events-none absolute inset-0 rounded-[8px] bg-ink forced-colors:hidden"
                  aria-hidden
                />
                <svg
                  viewBox="0 0 24 24"
                  className="wl-check-tick pointer-events-none absolute inset-0 fill-none stroke-paper stroke-3 [stroke-linecap:round] [stroke-linejoin:round] forced-colors:hidden"
                  aria-hidden
                >
                  <path d="m6.5 12.6 3.7 3.7 7.3-8.2" />
                </svg>
              </span>
              <span className={clsx("min-w-0", tall && "@md:row-start-2")}>
                <span className="title block text-lg text-balance">{title}</span>
                {hint && <span className="mt-0.5 block text-sm">{hint}</span>}
              </span>
              <span
                className={clsx(
                  "flex justify-center transition-[translate,scale] duration-700 ease-float",
                  tall && "@md:col-span-2 @md:row-start-1 @md:self-center @md:px-4",
                  on && "-translate-x-2 scale-[1.14]",
                )}
                aria-hidden
              >
                {figure}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
