import { useEffect, useId, useState } from "react";
import { planCopy } from "../../copy/plan";
import { newId } from "../../domain/defaults";
import type { Measure } from "../../domain/readings";
import { useApp } from "../../domain/store";
import type { WaterTest } from "../../domain/types";
import type { Quantity } from "../../domain/units";
import { withTest } from "../../domain/water";
import { Button, Dialog, Field, focusRefused, NumberField, TextInput, toast } from "../../ui";
import { dayOf, FIRST_DAY, fromDay } from "./shared/dates";

const copy = planCopy.water;

/**
 * What each field accepts, in metric units. Wide enough for a tank in trouble, narrow enough to catch a slipped digit.
 * What kills first is asked first.
 */
const FIELD: Record<Measure, { kind?: Quantity; min: number; max: number; step: number }> = {
  ammonia: { min: 0, max: 20, step: 0.25 },
  nitrite: { min: 0, max: 20, step: 0.25 },
  nitrate: { min: 0, max: 500, step: 5 },
  ph: { kind: "ph", min: 3, max: 11, step: 0.1 },
  kh: { kind: "kh", min: 0, max: 40, step: 1 },
  gh: { kind: "gh", min: 0, max: 60, step: 1 },
  tempC: { kind: "temp", min: 0, max: 45, step: 0.5 },
};
const FIELDS = Object.keys(FIELD) as Measure[];

function TestForm({ id, onDone }: { id: string; onDone: () => void }) {
  const update = useApp((s) => s.update);
  const [today] = useState(() => dayOf(new Date().toISOString()));
  const [day, setDay] = useState(today);
  const [values, setValues] = useState<Partial<Record<Measure, number>>>({});
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const at = fromDay(day);
  // Readings belong to the tank they were typed for. Another tab can delete that tank meanwhile.
  const [tank] = useState(() => useApp.getState().activeId);
  const gone = useApp((s) => s.activeId !== tank);
  useEffect(() => {
    if (!gone) return;
    toast({ text: copy.form.gone });
    onDone();
  }, [gone, onDone]);
  const empty = Object.keys(values).length === 0;

  const set = (measure: Measure, value?: number) =>
    setValues(({ [measure]: _old, ...rest }) =>
      value === undefined ? rest : { ...rest, [measure]: value },
    );

  return (
    <form
      id={id}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (focusRefused(event.currentTarget)) return;
        setTried(true);
        if (!at || empty || gone) return;
        const text = note.trim();
        const test: WaterTest = { id: newId(), at, ...values, ...(text && { note: text }) };
        update((design) => withTest(design, test));
        toast({ text: copy.form.saved, tone: "fern", saved: true });
        onDone();
      }}
    >
      <p className="text-sm text-silt">{copy.form.intro}</p>
      <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
        {FIELDS.map((measure) => (
          <NumberField
            key={measure}
            label={copy.measures[measure]}
            unit={FIELD[measure].kind ? undefined : "ppm"}
            {...FIELD[measure]}
            value={values[measure] ?? null}
            onChange={(value) => set(measure, value)}
            onClear={() => set(measure)}
          />
        ))}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Field label={copy.form.date} error={tried && !at ? copy.form.future : undefined}>
          {(control) => (
            <TextInput
              {...control}
              type="date"
              min={FIRST_DAY}
              max={today}
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
          )}
        </Field>
        <Field label={copy.form.note} optional>
          {(control) => (
            <TextInput
              {...control}
              value={note}
              maxLength={300}
              placeholder={copy.form.notePlaceholder}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      </div>
      <p className="mt-4 text-sm text-silt">{copy.form.useAsTarget}</p>
      <p role="alert" className="mt-2 text-sm text-cardinal empty:hidden">
        {tried && empty ? copy.form.empty : null}
      </p>
    </form>
  );
}

export function TestDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const form = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={copy.form.title}
      size="md"
      actions={
        <>
          <Button variant="primary" type="submit" form={form}>
            {copy.form.save}
          </Button>
          <Button onClick={onClose}>{copy.form.cancel}</Button>
        </>
      }
    >
      {open && <TestForm id={form} onDone={onClose} />}
    </Dialog>
  );
}
