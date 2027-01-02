import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { planCopy } from "../../copy/plan";
import { MEASURES } from "../../domain/readings";
import type { Measure } from "../../domain/readings";
import type { Preferences, TankDesign, WaterTest } from "../../domain/types";
import { toDisplay, unitLabel } from "../../domain/units";
import { withoutTest } from "../../domain/water";
import { Field, IconButton, LineChart, Select } from "../../ui";
import { applyWithUndo } from "../stock/shared/undo";
import { formatMeasure } from "./logic/water";
import { fmtDay } from "./shared/dates";
import { TestDialog } from "./TestDialog";

const copy = planCopy.water;
const DAY_MS = 86_400_000;

/** Every test, newest first, and a chart of any value that was measured at least twice. */
export function TestHistory({ design, prefs }: { design: TankDesign; prefs: Preferences }) {
  const { tests } = design;
  const [edited, setEdited] = useState<WaterTest | null>(null);
  // It stays filled in while the dialog closes.
  const [last, setLast] = useState<WaterTest>();
  if (edited && edited !== last) setLast(edited);
  const drawable = MEASURES.filter((m) => tests.filter((t) => t[m] !== undefined).length > 1);
  const [wanted, setWanted] = useState<Measure>("nitrate");
  const measure = drawable.includes(wanted) ? wanted : drawable[0];
  const oldest = [...tests].sort((a, b) => a.at.localeCompare(b.at));
  const points = measure ? oldest.filter((t) => t[measure] !== undefined) : [];
  // Fahrenheit has another zero, so the axis has to be in the unit that is read.
  const shown = (value: number): number =>
    measure === "tempC" ? toDisplay("temp", value, prefs) : value;
  const format = (value: number): string => {
    if (measure === "tempC") return `${Math.round(value * 10) / 10} ${unitLabel("temp", prefs)}`;
    return measure ? formatMeasure(measure, value, prefs) : "";
  };

  return (
    <div>
      {measure && (
        <div className="mb-6">
          {drawable.length > 1 && (
            <Field label={copy.history.choose} className="mb-4 max-w-56">
              {(control) => (
                <Select
                  {...control}
                  value={measure}
                  options={drawable.map((value) => ({ value, label: copy.measures[value] }))}
                  onChange={setWanted}
                />
              )}
            </Field>
          )}
          <LineChart
            title={copy.history.chart(copy.measures[measure])}
            x={points.map((t) => Date.parse(t.at) / DAY_MS)}
            series={[
              {
                id: measure,
                name: copy.measures[measure],
                values: points.map((t) => shown(t[measure] ?? 0)),
              },
            ]}
            xLabel={copy.history.dayLabel}
            formatX={(day) => fmtDay(new Date(day * DAY_MS).toISOString())}
            formatY={format}
            height={240}
          />
        </div>
      )}
      <ul className="max-w-3xl">
        {oldest.toReversed().map((test) => (
          <li key={test.id} className="flex items-start justify-between gap-4 py-2">
            <div className="min-w-0">
              <span className="font-medium">{fmtDay(test.at)}</span>
              <span className="ml-3 text-silt max-sm:ml-0 max-sm:block">
                {MEASURES.flatMap((m) => {
                  const value = test[m];
                  if (value === undefined) return [];
                  const text = formatMeasure(m, value, prefs);
                  // These carry no name of their own, while "pH 7" and "4 dKH" do.
                  return [
                    m === "ammonia" || m === "nitrite" || m === "nitrate"
                      ? `${copy.measures[m].toLowerCase()} ${text}`
                      : text,
                  ];
                }).join(", ")}
              </span>
              {test.note && <p className="mt-0.5 max-w-[60ch]">{test.note}</p>}
            </div>
            <div className="flex shrink-0">
              <IconButton
                icon={Pencil}
                size="sm"
                label={copy.history.edit(fmtDay(test.at))}
                onClick={() => setEdited(test)}
              />
              <IconButton
                icon={Trash2}
                size="sm"
                label={copy.history.remove(fmtDay(test.at))}
                onClick={() => applyWithUndo(withoutTest(design, test.id), copy.history.removed)}
              />
            </div>
          </li>
        ))}
      </ul>
      <TestDialog open={edited !== null} test={last} onClose={() => setEdited(null)} />
    </div>
  );
}
