import { Plus } from "lucide-react";
import { useState } from "react";
import { useLocation } from "react-router";
import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import { daysSince } from "../../domain/days";
import { useApp } from "../../domain/store";
import type { Preferences, TankDesign, WaterSpec } from "../../domain/types";
import { Button, Disclosure, Field, NumberField, Select } from "../../ui";
import type { SelectOption } from "../../ui";
import { Gauges } from "./Gauges";
import { byGravity, formatMeasure } from "./logic/water";
import type { Reading } from "./logic/water";
import { HealthMark, Section } from "./shared/Section";
import { TestDialog } from "./TestDialog";
import { TestHistory } from "./TestHistory";

const copy = planCopy.water;
const TREATMENTS = (Object.keys(copy.tap.treatments) as WaterSpec["tapTreatment"][]).map(
  (value): SelectOption<WaterSpec["tapTreatment"]> => ({
    value,
    label: copy.tap.treatments[value],
  }),
);

/** What a reading outside its range means and what to do, the most serious first. `told` stands at the top of the page. */
function Advice({
  rows,
  prefs,
  told,
}: {
  rows: readonly Reading[];
  prefs: Preferences;
  told?: string;
}) {
  const wrong = byGravity(rows)
    .map((r) => (r.action === told ? { ...r, action: null } : r))
    .filter((r) => r.health !== "good" && (r.meaning || r.action));
  if (!wrong.length) return null;
  return (
    <section className="mt-12">
      <h3 className="sr-only">{copy.details}</h3>
      <ul className="grid gap-x-16 gap-y-9 lg:grid-cols-2">
        {wrong.map(({ measure, value, health, meaning, action, urgent }) => (
          <li key={measure} className="flex gap-3.5">
            {health && <HealthMark health={health} className="mt-1 size-5.5" />}
            <div className="min-w-0">
              <h4 className="text-lg">
                {copy.measures[measure]}
                {value !== null && `, ${formatMeasure(measure, value, prefs)}`}
              </h4>
              {(urgent ? [action, meaning] : [meaning, action])
                .filter((text) => text !== null)
                .map((text, i) => (
                  <p
                    key={text}
                    className={i ? "mt-1.5 max-w-[62ch] text-silt" : "mt-1.5 max-w-[62ch]"}
                  >
                    {text}
                  </p>
                ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TapWater({ design }: { design: TankDesign }) {
  const update = useApp((s) => s.update);
  const set = (water: Partial<WaterSpec>) => update((d) => ({ water: { ...d.water, ...water } }));
  return (
    <div className="max-w-xl space-y-5 pb-2">
      <p>{copy.tap.body}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField
          label={copy.tap.nitrate}
          unit="ppm"
          value={design.water.tapNitrate}
          min={0}
          max={100}
          onChange={(tapNitrate) => set({ tapNitrate })}
        />
        <Field label={copy.tap.treatment}>
          {(control) => (
            <Select
              {...control}
              options={TREATMENTS}
              value={design.water.tapTreatment}
              onChange={(tapTreatment) => set({ tapTreatment })}
            />
          )}
        </Field>
      </div>
    </div>
  );
}

interface WaterSectionProps {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  rows: readonly Reading[];
  /** What the top of the page already says to do. */
  told?: string;
}

/** The newest readings on their scales, against what these animals need. */
export function WaterSection({ design, kb, prefs, rows, told }: WaterSectionProps) {
  const [logging, setLogging] = useState(false);
  const { hash } = useLocation();
  const newest = design.tests.reduce<string | null>((a, t) => (!a || t.at > a ? t.at : a), null);
  // Nobody can call the water safe without the two values that kill.
  const partial = rows.some(
    (r) => (r.measure === "ammonia" || r.measure === "nitrite") && r.value === null,
  );
  const good = rows.every(({ health }) => !health || health === "good");
  // There is no water to test yet, and what it should be like is read by whoever looks for it.
  const dry = design.status === "planning" && !newest;
  const gauges = <Gauges design={design} kb={kb} prefs={prefs} rows={rows} newest={newest} />;
  return (
    <Section
      id="water"
      headline={newest ? copy.title(copy.when(daysSince(newest))) : dry ? copy.planned : copy.none}
      detail={
        newest ? (
          partial ? (
            <p>{copy.partialDetail}</p>
          ) : (
            good && <p>{copy.good}</p>
          )
        ) : (
          <p>{dry ? copy.plannedDetail : copy.noneDetail}</p>
        )
      }
      aside={
        <Button
          variant={dry ? undefined : "primary"}
          size={dry ? undefined : "lg"}
          icon={Plus}
          onClick={() => setLogging(true)}
        >
          {copy.log}
        </Button>
      }
    >
      {!dry && gauges}
      <Advice rows={rows} prefs={prefs} told={told} />
      <div className={dry ? "mt-3" : "mt-6"}>
        {dry && (
          <Disclosure summary={copy.targets} open={hash === "#water"}>
            {gauges}
          </Disclosure>
        )}
        {design.tests.length > 0 && (
          <Disclosure summary={copy.history.title(design.tests.length)}>
            <TestHistory design={design} prefs={prefs} />
          </Disclosure>
        )}
        <Disclosure summary={copy.tap.title}>
          <TapWater design={design} />
        </Disclosure>
      </div>
      <TestDialog open={logging} onClose={() => setLogging(false)} />
    </Section>
  );
}
