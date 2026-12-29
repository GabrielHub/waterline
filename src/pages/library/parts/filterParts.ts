import type { FilterPart } from "../../../ui";

/* Filters that several lists have, ready for FilterSentence. */

const ALL = "all";

interface Said<T extends string> {
  label: string;
  /** What the sentence says now. */
  words: string;
  before?: string;
  options: readonly T[];
  labels: Readonly<Record<T, string>>;
}

interface FacetProps<T extends string> extends Said<T> {
  /** The choice that takes the filter off. */
  all: string;
  /** How much each choice leaves. */
  count?: (value: T | null) => number;
  value: T | null;
  onChange: (value: T | null) => void;
}

/** One of several, or all of them. */
export function facet<T extends string>({
  label,
  words,
  before,
  all,
  options,
  labels,
  count,
  value,
  onChange,
}: FacetProps<T>): FilterPart {
  return {
    kind: "one",
    label,
    words,
    before,
    set: value !== null,
    options: [
      { value: ALL, label: all, count: count?.(null) },
      ...options.map((option) => ({
        value: option,
        label: labels[option],
        count: count?.(option),
      })),
    ],
    value: value ?? ALL,
    onChange: (next: string) => onChange(options.find((option) => option === next) ?? null),
  };
}

interface AnyOfProps<T extends string> extends Said<T> {
  value: readonly T[];
  onChange: (value: T[]) => void;
}

/** Any number out of several. The sentence says it only while something is chosen. */
export const anyOf = <T extends string>({
  label,
  words,
  before,
  options,
  labels,
  value,
  onChange,
}: AnyOfProps<T>): FilterPart => ({
  kind: "any",
  label,
  words,
  before,
  set: value.length > 0,
  rare: true,
  options: options.map((option) => ({ value: option, label: labels[option] })),
  value,
  onChange: (next: string[]) => onChange(options.filter((option) => next.includes(option))),
});

interface OrderProps<T extends string> extends Said<T> {
  value: T;
  onChange: (value: T) => void;
}

/** The order of the list, at the end of the sentence. */
export const order = <T extends string>({
  label,
  words,
  options,
  labels,
  value,
  onChange,
}: OrderProps<T>): FilterPart => ({
  kind: "one",
  label,
  words,
  set: false,
  sorts: true,
  options: options.map((option) => ({ value: option, label: labels[option] })),
  value,
  onChange: (next: string) => onChange(options.find((option) => option === next) ?? value),
});
