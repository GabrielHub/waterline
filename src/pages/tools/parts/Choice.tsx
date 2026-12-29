import clsx from "clsx";
import { Check } from "lucide-react";
import { tools as copy } from "../../../copy/tools";
import { sentence as capital } from "../../../domain/names";
import { ChoicePhrase, MenuItem, Phrase } from "../../../ui";
import type { ToolContext } from "../context";

interface ChoiceProps<T extends string> {
  /** What is chosen, in the middle of a sentence: "tank type". */
  name: string;
  /** The words of each choice in the sentence. */
  now: Record<T, string>;
  /** The same in the list that opens, where there is room for more. */
  labels?: Record<T, string>;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  hint?: string;
}

/**
 * Words in the sentence with a short list of what else they could be. The answer floats right under the sentence, so
 * the list lies flat above it, and on phones it is a sheet below it.
 */
export function Choice<T extends string>({
  name,
  now,
  labels,
  options,
  value,
  onChange,
  hint,
}: ChoiceProps<T>) {
  return (
    <Phrase
      label={copy.shared.change(name, now[value])}
      sheet={capital(name)}
      className="max-w-[37rem] p-1.5"
      panel={(close) => (
        <>
          <ul
            className={clsx(
              "max-md:-mx-3.5 md:flex md:flex-wrap",
              // So that a long list leaves the answer in view.
              options.length > 6 && "max-md:columns-2 max-md:gap-0",
            )}
          >
            {options.map((option) => (
              <MenuItem
                key={option}
                icon={Check}
                chosen={option === value}
                onClick={() => {
                  onChange(option);
                  close();
                }}
              >
                {labels ? labels[option] : capital(now[option])}
              </MenuItem>
            ))}
          </ul>
          {hint && <p className="text-sm text-silt md:px-3.5 md:pt-0.5 md:pb-2">{hint}</p>}
        </>
      )}
    >
      {now[value]}
    </Phrase>
  );
}

interface EitherProps {
  name: string;
  now: { on: string; off: string };
  value: boolean;
  onChange: (value: boolean) => void;
  hint?: string;
}

/** A choice between yes and no, in words: "with a lid", "without a lid". */
export function Either({ value, onChange, ...rest }: EitherProps) {
  return (
    <Choice
      {...rest}
      options={["on", "off"]}
      value={value ? "on" : "off"}
      onChange={(next) => onChange(next === "on")}
    />
  );
}

interface MaterialChoiceProps {
  ctx: ToolContext;
  value: string;
  onChange: (id: string) => void;
}

/** Every substrate in the knowledge base. */
export function MaterialChoice({ ctx, value, onChange }: MaterialChoiceProps) {
  const beds = (ctx.kb?.materials ?? [])
    .filter((m) => m.type === "substrate")
    .map((m) => ({ value: m.id, label: m.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const known = beds.find((bed) => bed.value === value);
  const now = known?.label ?? copy.shared.unknownMaterial.toLowerCase();
  return (
    <ChoicePhrase
      label={copy.shared.change(copy.shared.material.toLowerCase(), now)}
      sheet={copy.shared.material}
      options={known ? beds : [{ value, label: copy.shared.unknownMaterial }, ...beds]}
      value={value}
      onChange={onChange}
    >
      {now}
    </ChoicePhrase>
  );
}
