import { setupCopy } from "../../../copy/setup";
import type { WaterSpec } from "../../../domain/types";
import { fmt } from "../../../domain/units";
import { Disclosure, NumberField } from "../../../ui";
import { MARKS, TAP_WATER, withReading } from "../form";
import { Lines, Words } from "../parts/Options";
import type { StepProps } from "../parts/step";

const copy = setupCopy.water;
const TREATMENTS: readonly WaterSpec["tapTreatment"][] = [
  "chlorine",
  "chloramine",
  "none",
  "unknown",
];

export function Water({ form, patch, prefs }: StepProps) {
  const typical = `${fmt("ph", TAP_WATER.medium.ph, prefs)}, ${fmt("gh", TAP_WATER.medium.gh, prefs)}`;
  const { tap, treatment } = MARKS.water(form);
  const reading = (key: keyof typeof form.measured) => ({
    value: form.measured[key] ?? null,
    onChange: (v: number) => patch({ measured: withReading(form.measured, key, v) }),
    onClear: () => patch({ measured: withReading(form.measured, key, undefined) }),
  });
  return (
    <>
      <div>
        <Lines
          legend={copy.legend}
          value={tap}
          onChange={(value) => patch({ tap: value })}
          options={[
            { value: "soft", title: copy.soft, hint: copy.softHint },
            { value: "medium", title: copy.medium, hint: copy.mediumHint },
            { value: "hard", title: copy.hard, hint: copy.hardHint },
            { value: "measured", title: copy.measured, hint: copy.measuredHint },
            { value: "unsure", title: copy.unsure, hint: copy.unsureHint(typical) },
          ]}
        />
        {tap === "measured" && (
          <div className="mt-5">
            <div className="grid max-w-lg grid-cols-[repeat(auto-fill,minmax(min(8rem,100%),1fr))] gap-x-3 gap-y-4 sm:grid-cols-2">
              <NumberField
                label={copy.ph}
                kind="ph"
                step={0.1}
                min={4}
                max={10}
                {...reading("ph")}
              />
              <NumberField label={copy.gh} kind="gh" min={0} max={40} {...reading("gh")} />
              <NumberField label={copy.kh} kind="kh" min={0} max={40} {...reading("kh")} />
              <NumberField
                label={copy.nitrate}
                unit={copy.ppm}
                min={0}
                max={150}
                {...reading("nitrate")}
              />
            </div>
            <p className="mt-3">{copy.partial}</p>
          </div>
        )}
        <Disclosure summary={copy.how} className="mt-3">
          <ul className="max-w-[60ch] list-disc space-y-2 pl-5">
            {Object.entries(copy.howSteps).map(([id, step]) => (
              <li key={id}>{step}</li>
            ))}
          </ul>
        </Disclosure>
      </div>
      <Words
        legend={copy.treatment}
        value={treatment}
        onChange={(value) => patch({ treatment: value })}
        options={TREATMENTS.map((value) => ({ value, title: copy.treatments[value] }))}
        hint={copy.treatmentHint[treatment]}
      />
    </>
  );
}
