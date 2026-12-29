import { setupCopy } from "../../../copy/setup";
import { NumberField } from "../../../ui";
import type { Quantity } from "../../../domain/units";
import { MARKS, withReading } from "../form";
import type { Age, Readings } from "../form";
import { Group } from "../parts/Group";
import { Words } from "../parts/Options";
import type { StepProps } from "../parts/step";

const copy = setupCopy.tests;
const AGES: readonly Age[] = ["weeks", "months", "year", "years", "unsure"];
const FIELDS: readonly {
  key: keyof Readings;
  kind?: Quantity;
  min: number;
  max: number;
  step: number;
}[] = [
  { key: "ammonia", min: 0, max: 8, step: 0.25 },
  { key: "nitrite", min: 0, max: 5, step: 0.25 },
  { key: "nitrate", min: 0, max: 300, step: 5 },
  { key: "ph", kind: "ph", min: 4, max: 10, step: 0.1 },
  { key: "gh", kind: "gh", min: 0, max: 40, step: 1 },
  { key: "kh", kind: "kh", min: 0, max: 40, step: 1 },
];

export function Tests({ form, patch }: StepProps) {
  const { age } = MARKS.tests(form);
  return (
    <>
      <Words
        legend={copy.age}
        value={age}
        onChange={(value) => patch({ age: value })}
        options={AGES.map((value) => ({ value, title: copy.ages[value] }))}
        hint={age === "unsure" && copy.ageHint}
      />
      <Group title={copy.readings}>
        <p className="mb-5">{copy.readingsHint}</p>
        <div className="grid max-w-2xl grid-cols-[repeat(auto-fill,minmax(min(8rem,100%),1fr))] gap-x-3 gap-y-5 sm:grid-cols-3">
          {FIELDS.map(({ key, ...field }) => (
            <NumberField
              key={key}
              label={copy[key]}
              unit={field.kind ? undefined : copy.ppm}
              {...field}
              value={form.readings[key] ?? null}
              onChange={(v) => patch({ readings: withReading(form.readings, key, v) })}
              onClear={() => patch({ readings: withReading(form.readings, key, undefined) })}
              className="justify-end"
            />
          ))}
        </div>
      </Group>
    </>
  );
}
