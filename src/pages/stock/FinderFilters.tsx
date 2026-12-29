import type { ReactNode } from "react";
import { stockCopy } from "../../copy/stock";
import type { Species } from "../../data/schema";
import { FilterSentence } from "../../ui";
import type { FilterPart, SelectOption } from "../../ui";
import { NO_FILTERS } from "./logic/filters";
import type { Filters } from "./logic/filters";

const copy = stockCopy.filters;

const options = <T extends string>(labels: Record<T, string>): SelectOption<T>[] =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));

const KINDS = options<Filters["kind"]>(copy.kinds);
const LEVELS = options<Filters["level"]>(copy.levels);
const TEMPERS = options<Filters["temperament"]>(copy.temperaments);
const CARE = options<Filters["difficulty"]>(copy.difficulties);
const FITS = options<"any" | "yes">(copy.fit.choices);
const SORTS = options<Filters["sort"]>(copy.sorts);
const GROUPS: SelectOption<Filters["group"]>[] = [
  { value: "all", label: copy.allGroups },
  ...options<Species["group"]>(copy.groups).sort((a, b) => a.label.localeCompare(b.label)),
];

interface FinderFiltersProps {
  value: Filters;
  onChange: (filters: Filters) => void;
  /** On the button of the panel, with how many are left: "Show 214 animals". */
  show: string;
  /** How many are left, under the sentence. */
  children: ReactNode;
}

/** What the search shows, as a sentence. */
export function FinderFilters({ value, onChange, show, children }: FinderFiltersProps) {
  type OneOf = "kind" | "group" | "level" | "temperament" | "difficulty" | "sort";
  type OnOff = "plantSafe" | "shrimpSafe";
  const set = <K extends keyof Filters>(key: K, next: Filters[K]) =>
    onChange({ ...value, [key]: next });
  const pick = <K extends OneOf>(
    key: K,
    label: string,
    choices: readonly SelectOption<Filters[K]>[],
    words: string,
  ): FilterPart => ({
    kind: "one",
    label,
    words,
    options: choices,
    value: value[key],
    set: value[key] !== NO_FILTERS[key],
    onChange: (next: Filters[K]) => set(key, next),
  });
  const turn = (key: OnOff): FilterPart => ({
    kind: "switch",
    label: copy[key],
    words: copy.now[key],
    set: value[key],
    onChange: (on) => set(key, on),
  });
  const { now } = copy;
  return (
    <FilterSentence
      parts={[
        pick("kind", copy.kind, KINDS, now.kinds[value.kind]),
        pick(
          "group",
          copy.group,
          GROUPS,
          value.group === "all" ? now.allGroups : now.group(copy.groups[value.group]),
        ),
        pick("level", copy.level, LEVELS, now.levels[value.level]),
        {
          ...pick("temperament", copy.temperament, TEMPERS, now.temperaments[value.temperament]),
          rare: true,
        },
        pick("difficulty", copy.difficulty, CARE, now.difficulties[value.difficulty]),
        {
          kind: "one",
          label: copy.fit.label,
          words: now.fit[value.fitsOnly ? "yes" : "any"],
          options: FITS,
          value: value.fitsOnly ? "yes" : "any",
          set: value.fitsOnly,
          onChange: (fit) => set("fitsOnly", fit === "yes"),
        },
        { ...turn("plantSafe"), rare: true },
        { ...turn("shrimpSafe"), rare: true },
        { ...pick("sort", copy.sort, SORTS, now.sorts[value.sort]), sorts: true },
      ]}
      show={show}
      onClear={() => onChange({ ...NO_FILTERS, sort: value.sort })}
    >
      {children}
    </FilterSentence>
  );
}
