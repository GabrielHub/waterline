import { useMemo } from "react";
import { setupCopy } from "../../../copy/setup";
import type { Species } from "../../../data/schema";
import { fmtRange, fmtTemp } from "../../../domain/units";
import { NumberField, SpeciesFigure, Switch } from "../../../ui";
import { bestOf, LOOK_SCORE, showcase, suits, TEMPERATURE } from "../design";
import { MARKS } from "../form";
import { Lines } from "../parts/Options";
import type { StepProps } from "../parts/step";
import { Thermometer } from "../parts/Thermometer";

const copy = setupCopy.temperature;
/** From the top of the thermometer to its foot. */
const KINDS = ["warm", "tropical", "cool", "unheated"] as const;
type Kind = (typeof KINDS)[number];

const SCALE_C = [10, 35] as const;
const LABELLED_C = [10, 15, 20, 25, 30, 35];
const shareOf = (tempC: number): number =>
  Math.min(1, Math.max(0, (tempC - SCALE_C[0]) / (SCALE_C[1] - SCALE_C[0])));

/** An existing tank: read the thermometer. */
function Reading({ form, patch, prefs }: StepProps) {
  return (
    <div className="flex gap-x-24 max-sm:gap-x-20">
      <div className="h-72 shrink-0 max-md:h-64">
        <Thermometer
          share={form.tempC === null ? 0 : shareOf(form.tempC)}
          marks={LABELLED_C.map((c) => ({ at: shareOf(c), label: fmtTemp(c, prefs) }))}
        />
      </div>
      <div className="min-w-0 max-w-80 flex-1 space-y-8 self-center">
        <NumberField
          label={copy.now}
          kind="temp"
          step={0.5}
          min={5}
          max={36}
          value={form.tempC}
          onChange={(tempC) => patch({ tempC })}
          onClear={() => patch({ tempC: null })}
          hint={copy.nowHint}
        />
        <Switch
          label={copy.heater}
          checked={form.heater}
          onChange={(heater) => patch({ heater })}
        />
      </div>
    </div>
  );
}

function Range({ form, patch, design, kb, prefs }: StepProps) {
  const { temperature: _answer, ...others } = form;
  const key = JSON.stringify(others);
  const suited = useMemo(() => {
    const out = new Map<Kind, { count: number; example: Species | null }>();
    if (!kb) return out;
    const used = new Set<string>();
    for (const kind of KINDS) {
      const list = kb.species.filter((s) => suits(s, { ...form, temperature: kind }, design));
      const [low, high] = TEMPERATURE[kind];
      // The example should belong to this range, not merely put up with a part of it.
      const home = (s: Species): number =>
        -Math.abs((s.tempC[0] + s.tempC[1] - low - high) / 2) * 0.8;
      const example =
        bestOf(
          list.filter((s) => s.kind === "fish" && !used.has(s.id)),
          (s) => showcase(s) + home(s) + LOOK_SCORE.colourful(s) * 1.5,
        ) ?? null;
      if (example) used.add(example.id);
      out.set(kind, { count: list.length, example });
    }
    return out;
    // `key` holds every answer but this one, and the design follows from the answers.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [kb, key]);

  const hint = (kind: Kind): string =>
    kind === "unheated"
      ? copy.hints.unheated(fmtTemp(TEMPERATURE.unheated[0], prefs))
      : copy.hints[kind](fmtRange("temp", TEMPERATURE[kind], prefs));
  const { temperature } = MARKS.temperature(form);
  const line = KINDS.indexOf(temperature as Kind);
  /** Every line is as high as the next, and the foot of the scale stands beside the last one. */
  const middleOf = (i: number): number => 1 - (i + 0.5) / KINDS.length;
  return (
    <div className="flex gap-x-10 max-sm:gap-x-[min(1.75rem,8%)]">
      <div className="shrink-0 py-1">
        <Thermometer
          share={line < 0 ? 0 : middleOf(line)}
          marks={KINDS.map((_, i) => ({ at: middleOf(i) }))}
        />
      </div>
      <Lines
        className="min-w-0 flex-1"
        legend={copy.legend}
        even
        value={temperature}
        onChange={(value) => patch({ temperature: value })}
        options={[
          ...KINDS.map((kind) => {
            const { count, example } = suited.get(kind) ?? {};
            return {
              value: kind,
              title: copy.options[kind],
              note: count === undefined ? undefined : copy.animals(count),
              hint: hint(kind),
              figure: example && (
                <SpeciesFigure species={example} decorative className="max-h-14 w-full" />
              ),
            };
          }),
          { value: "any" as const, title: copy.options.any, hint: copy.hints.any },
        ]}
      />
    </div>
  );
}

export const Temperature = (props: StepProps) =>
  props.form.start === "existing" ? <Reading {...props} /> : <Range {...props} />;
