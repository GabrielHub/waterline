import { TriangleAlert } from "lucide-react";
import { useDeferredValue, useMemo } from "react";
import { setupCopy } from "../../../copy/setup";
import { budget } from "../../../domain/budget";
import { DEFAULT_ANSWERS } from "../../../domain/recommend";
import { Chips, NumberField } from "../../../ui";
import { cheapestPlan, roughly, setupBudget, typicalDesign } from "../finish";
import { OWNABLE, sizeOf } from "../form";
import type { StepProps } from "../parts/step";

const copy = setupCopy.budget;
/** Estimates are rough, and rougher for the setup than for a month. */
const range = (low: number, high: number, step: number): string =>
  copy.range(roughly(low, step), roughly(high, step));

export function Budget({ form, patch, design, kb, prefs }: StepProps) {
  const existing = form.start === "existing";
  const space = sizeOf(form).kind === "space";
  // The answer itself shows at once, and what it means for the price a moment later.
  const asked = useDeferredValue(form);
  const cost = useMemo(
    () => kb && budget(typicalDesign(asked, design, kb), kb, { prefs }),
    [asked, design, kb, prefs],
  );
  const least = useMemo(
    () => (kb && asked.start === "new" ? cheapestPlan(asked, kb, prefs) : null),
    [asked, kb, prefs],
  );
  const low = least ?? cost?.setup.low ?? 0;
  const short = !existing && form.budgetUsd !== null && form.budgetUsd < low;
  // Furniture that carries the tank has taken the place of a stand already.
  const parts = OWNABLE.filter((id) => id !== "stand" || form.support !== "furniture");
  return (
    <>
      {cost && (
        <p className="title max-w-[26em] text-xl max-md:text-lg">
          {existing
            ? copy.estimateExisting(range(cost.running.low, cost.running.high, 1))
            : (space ? copy.estimateSpace : copy.estimate)(
                range(low, Math.max(low, cost.setup.high), 5),
                range(cost.running.low, cost.running.high, 1),
              )}
        </p>
      )}
      <div className="grid max-w-xl gap-x-5 gap-y-6 sm:grid-cols-2">
        <NumberField
          label={existing ? copy.setupExisting : copy.setup}
          kind="money"
          min={0}
          max={50000}
          step={50}
          placeholder={
            existing
              ? undefined
              : String(setupBudget({ ...form, budgetUsd: null }, design, kb, prefs))
          }
          value={form.budgetUsd}
          onChange={(budgetUsd) => patch({ budgetUsd })}
          onClear={() => patch({ budgetUsd: null })}
          hint={
            existing ? undefined : (
              <span role="status">
                {short ? (
                  <span className="flex gap-2 text-base text-ink">
                    <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber" aria-hidden />
                    {(space ? copy.startsAtSpace : copy.startsAt)(roughly(low, 5))}
                  </span>
                ) : (
                  copy.setupHint
                )}
              </span>
            )
          }
        />
        <NumberField
          label={copy.monthly}
          kind="money"
          min={0}
          max={2000}
          step={5}
          placeholder={String(DEFAULT_ANSWERS.monthlyUsd)}
          value={form.monthlyUsd}
          onChange={(monthlyUsd) => patch({ monthlyUsd })}
          onClear={() => patch({ monthlyUsd: null })}
          hint={copy.monthlyHint}
        />
      </div>
      {!existing && (
        <Chips
          label={copy.owned}
          options={parts.map((value) => ({ value, label: copy.parts[value] }))}
          value={parts.filter((id) => form.owned.includes(id))}
          onChange={(owned) => patch({ owned })}
        />
      )}
    </>
  );
}
