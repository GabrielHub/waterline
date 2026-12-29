/** What to say and offer when no plan stays within the setup budget. */
import { BUDGET_COPY } from "../copy/budget";
import type { Kb } from "../data/kb";
import { substrateOf } from "./chemistry";
import { UNHEATED_C } from "./compatibility";
import { filledWeightKg } from "./geometry";
import { recommend } from "./recommend";
import type { Recommendation, SetupAnswers } from "./recommend";
import { CAP_ID } from "./substrate";
import type { Preferences } from "./types";
import { fmtTemp, fmtWeight, METRIC } from "./units";

export interface WayToSave {
  id: "stand" | "tank" | "unheated";
  title: string;
  why: string;
  /** USD that the cheapest plan costs less with it, and what it costs then. To the nearest $5. */
  saves: number;
  total: number;
  /** The answers that lead there. */
  answers: Partial<SetupAnswers>;
}

export interface OverBudget {
  /** The budget in USD that none of them fits. */
  limit: number;
  /** USD, to the nearest $5. */
  cheapest: number;
  /** What saves most comes first. Each amount is that of a complete plan made with the changed answers. */
  ways: WayToSave[];
}

/** To the nearest $5, as every page shows the estimate for a plan. */
const costOf = ({ budget: { setup } }: Recommendation): number => Math.round(setup.mid / 5) * 5;

const cheapestOf = (plans: readonly Recommendation[]): Recommendation | undefined =>
  plans.toSorted((a, b) => a.budget.setup.mid - b.budget.setup.mid)[0];

/**
 * Null while a plan fits. The planner has already tried what costs the animals nothing, such as a plain stand, sand and
 * fewer plants, so what is left are choices that only the user can make. It plans again for each one, with `plan` where
 * a page adds something to what the planner returns.
 */
export function overBudget(
  plans: readonly Recommendation[],
  answers: SetupAnswers,
  kb: Kb,
  prefs: Preferences = METRIC,
  plan = (changed: SetupAnswers): Recommendation[] => recommend(changed, kb, { prefs }),
): OverBudget | null {
  const best = cheapestOf(plans);
  if (!best || best.budget.setup.over < 1) return null;
  const say = BUDGET_COPY.ways;
  const { design, budget } = best;
  const cheapest = costOf(best);
  const paid = (id: string): boolean => budget.oneOff.some((l) => l.id === id && !l.owned);
  const owning = (id: string): Partial<SetupAnswers> => ({ owned: [...(answers.owned ?? []), id] });
  const ways: WayToSave[] = [];
  const offer = (
    id: WayToSave["id"],
    words: Pick<WayToSave, "title" | "why">,
    change: Partial<SetupAnswers>,
  ): void => {
    const next = cheapestOf(plan({ ...answers, ...change }));
    if (!next) return;
    const total = costOf(next);
    if (total < cheapest)
      ways.push({ id, ...words, saves: cheapest - total, total, answers: change });
  };
  if (paid("stand")) {
    const weight = fmtWeight(
      filledWeightKg(design, substrateOf(design, kb), kb.materialsById.get(CAP_ID)),
      prefs,
    );
    offer("stand", say.stand(weight), owning("stand"));
  }
  if (paid("tank")) offer("tank", say.tank, owning("tank"));
  if (paid("heater"))
    offer("unheated", say.unheated(fmtTemp(UNHEATED_C, prefs)), { temperature: "unheated" });
  return {
    limit: answers.budgetUsd,
    cheapest,
    ways: ways.sort((a, b) => b.saves - a.saves),
  };
}
