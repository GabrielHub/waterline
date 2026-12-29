import { SlidersHorizontal } from "lucide-react";
import { Fragment, useState } from "react";
import type { ReactNode } from "react";
import { common } from "../copy/common";
import { Button } from "./Button";
import { Chips } from "./Chips";
import { Checkbox, Switch } from "./Choice";
import { Field, Select } from "./Field";
import { useIsPhone } from "./hooks";
import { ChoicePhrase, Phrase, SwitchPhrase } from "./Phrase";
import { Sheet } from "./Sheet";
import { Slider } from "./Slider";

const copy = common.filters;

interface Said {
  /** Names the filter where it stands alone, and for screen readers: "Care level". */
  label: string;
  /** What the sentence says now, set or not: "any care level", "easy to keep". */
  words: string;
  /** What goes before the words. A comma and a space if it is left out. */
  before?: string;
  /** It narrows the list now. The words of the others stand back. */
  set: boolean;
  /** Changes the order only, so it is not counted among the filters. */
  sorts?: true;
  /** Used less often: the sentence says it only while it is set. Until then it waits in the panel with all of them. */
  rare?: true;
}

interface Option {
  value: string;
  label: string;
  count?: number;
}

/* `onChange` is written as a method, so that a page can take its own union of values and not any string. */

/** One of several. */
interface OneOf extends Said {
  kind: "one";
  options: readonly Option[];
  value: string;
  onChange(value: string): void;
}
/** Any number out of several. None is no filter. */
interface AnyOf extends Said {
  kind: "any";
  options: readonly Option[];
  value: readonly string[];
  onChange(value: string[]): void;
}
/** On or off. The words are the same for both. */
interface OnOff extends Said {
  kind: "switch";
  onChange(on: boolean): void;
}
/** An upper limit from a few round numbers. Null is no limit. */
interface UpTo extends Said {
  kind: "limit";
  stops: readonly number[];
  value: number | null;
  /** "Up to 5 cm" */
  format: (limit: number) => string;
  /** "Any size" */
  none: string;
  onChange(value: number | null): void;
}

export type FilterPart = OneOf | AnyOf | OnOff | UpTo;

/** An upper limit on a scale of round numbers. One more step at the end means no limit. */
function Limit({ part }: { part: UpTo }) {
  const { stops, value } = part;
  const at = value === null ? -1 : stops.findIndex((stop) => stop >= value);
  return (
    <Slider
      label={part.label}
      min={0}
      max={stops.length}
      value={at < 0 ? stops.length : at}
      onChange={(next) => part.onChange(stops[next] ?? null)}
      format={(next) => (next < stops.length ? part.format(stops[next]) : part.none)}
    />
  );
}

/** The words of one part, and what opens under them. */
function Words({ part }: { part: FilterPart }) {
  const { label, words, set, sorts } = part;
  const said = {
    label: copy.change(label, words),
    quiet: !set && !sorts,
    children: words,
  };
  switch (part.kind) {
    case "one":
      return (
        <ChoicePhrase
          {...said}
          sheet={label}
          options={part.options}
          value={part.value}
          onChange={(value) => part.onChange(value)}
        />
      );
    case "any":
      return (
        <Phrase
          {...said}
          className="min-w-60 px-5 py-3"
          panel={() => (
            <ul>
              {part.options.map(({ value, label: name }) => (
                <li key={value}>
                  <Checkbox
                    label={name}
                    checked={part.value.includes(value)}
                    onChange={(on) =>
                      part.onChange(
                        part.options
                          .map((option) => option.value)
                          .filter((v) => (v === value ? on : part.value.includes(v))),
                      )
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        />
      );
    case "switch":
      return (
        <SwitchPhrase checked={set} onChange={(on) => part.onChange(on)}>
          {words}
        </SwitchPhrase>
      );
    case "limit":
      return (
        <Phrase {...said} className="w-80 px-6 pt-5 pb-4" panel={() => <Limit part={part} />} />
      );
  }
}

/** So many choices can all be in view in the panel. */
const FEW = 6;

/** The same part as a control of its own, in the panel with all of them. */
function Control({ part }: { part: FilterPart }) {
  const { label } = part;
  switch (part.kind) {
    case "one":
      return part.options.length <= FEW ? (
        <Chips
          label={label}
          single
          options={part.options}
          value={[part.value]}
          onChange={([value]) => part.onChange(value)}
        />
      ) : (
        <Field label={label}>
          {(control) => (
            <Select
              {...control}
              options={part.options}
              value={part.value}
              onChange={(value) => part.onChange(value)}
            />
          )}
        </Field>
      );
    case "any":
      return (
        <Chips
          label={label}
          options={part.options}
          value={part.value}
          onChange={(value) => part.onChange(value)}
        />
      );
    case "switch":
      return <Switch label={label} checked={part.set} onChange={(on) => part.onChange(on)} />;
    case "limit":
      return <Limit part={part} />;
  }
}

interface FilterSentenceProps {
  /** In the order in which the sentence says them. */
  parts: readonly FilterPart[];
  /** On the main button of the panel, with how many are left: "Show 214 animals". */
  show: string;
  /** Turns every filter off. */
  onClear: () => void;
  /** How many are left, or what else belongs under the sentence, beside the button that clears it. */
  children?: ReactNode;
}

/**
 * The filters of a list as a sentence: each part can be changed where it stands, and those that are not set stand
 * back. On phones it is a button beside what is set, and all filters are in a sheet.
 */
export function FilterSentence({ parts, show, onClear, children }: FilterSentenceProps) {
  const isPhone = useIsPhone();
  const [open, setOpen] = useState(false);
  const on = parts.filter((part) => part.set && !part.sorts);
  const said = parts.filter((part) => part.set || !part.rare);
  const clear = on.length > 0 && (
    <Button size="sm" variant="quiet" onClick={onClear}>
      {copy.clear}
    </Button>
  );
  const opener = (
    <Button size="sm" icon={SlidersHorizontal} onClick={() => setOpen(true)}>
      {on.length ? copy.openOn(on.length) : copy.open}
    </Button>
  );
  const whole = isPhone || said.length < parts.length;

  return (
    <div role="group" aria-label={copy.label}>
      {isPhone ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {opener}
          {on.length > 0 && (
            <p className="min-w-0 flex-1 basis-40 text-sm">
              {on.map((part) => part.words).join(", ")}
            </p>
          )}
        </div>
      ) : (
        // Room for two lines, so that the list does not move when a word gets longer.
        <div className="sentence min-h-[2lh] text-lg">
          {said.map((part, i) => (
            <Fragment key={part.label}>
              {part.before ?? (i ? ", " : "")}
              <Words part={part} />
            </Fragment>
          ))}
          .
        </div>
      )}
      {/* Keeps its height without the buttons, for the same reason. */}
      <div className="mt-1 flex min-h-9 flex-wrap items-center gap-x-2 max-md:min-h-11">
        {children}
        {/* On a phone both are in the sheet. */}
        {whole && !isPhone && opener}
        {!isPhone && clear}
      </div>
      {whole && (
        <Sheet
          open={open}
          onClose={() => setOpen(false)}
          title={copy.title}
          footer={
            <div className="flex flex-wrap items-center gap-2 max-md:*:last:grow md:justify-between">
              {clear}
              <Button variant="primary" onClick={() => setOpen(false)} className="md:ml-auto">
                {show}
              </Button>
            </div>
          }
        >
          <div className="space-y-6">
            {parts.map((part) => (
              <Control key={part.label} part={part} />
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
