import { useEffect, useState } from "react";
import type { Kb } from "../../../data";
import type { Recommendation } from "../../../domain/recommend";
import type { OverBudget } from "../../../domain/savings";
import type { Preferences, TankDesign } from "../../../domain/types";
import { existingDesign, savingsFor, suggestionsFor } from "../finish";
import type { SetupForm } from "../form";
import { healthReport } from "../report";
import type { Report } from "../report";

/** What the answers lead to: plans for a new tank, of which there may be none, or the check-up of an existing one. */
export type Outcome =
  | { kind: "plans"; plans: Recommendation[]; over: OverBudget | null }
  | { kind: "checkup"; design: TankDesign; report: Report };

function outcomeOf(form: SetupForm, kb: Kb, prefs: Preferences): Outcome {
  if (form.start !== "existing") {
    const plans = suggestionsFor(form, kb, prefs);
    return { kind: "plans", plans, over: savingsFor(plans, form, kb, prefs) };
  }
  const design = existingDesign(form, kb);
  return { kind: "checkup", design, report: healthReport(design, form, kb, prefs) };
}

interface Done {
  form: SetupForm;
  kb: Kb;
  prefs: Preferences;
  outcome: Outcome;
}

/**
 * Worked out as soon as it is `wanted`, which is before its screen opens: planning takes long enough to stop whatever
 * moves. The last outcome stays until the next one is `ready`.
 */
export function useOutcome(form: SetupForm, kb: Kb | null, prefs: Preferences, wanted: boolean) {
  const [done, setDone] = useState<Done | null>(null);
  const ready = done?.form === form && done.kb === kb && done.prefs === prefs;
  useEffect(() => {
    if (!wanted || ready || !kb) return;
    // The button that was pressed gets to say so first.
    const timer = window.setTimeout(
      () => setDone({ form, kb, prefs, outcome: outcomeOf(form, kb, prefs) }),
      30,
    );
    return () => window.clearTimeout(timer);
  }, [form, kb, prefs, wanted, ready]);
  return { outcome: done?.outcome ?? null, ready };
}
