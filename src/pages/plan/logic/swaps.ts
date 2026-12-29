import { BUDGET_COPY } from "../../../copy/budget";
import { planCopy } from "../../../copy/plan";
import type { Kb } from "../../../data";
import type { BudgetSwap } from "../../../domain/budget";
import { countName } from "../../../domain/names";
import type { TankDesign } from "../../../domain/types";

const copy = planCopy.costs.swaps;
const hasOwnWords = (id: string): id is keyof typeof copy.fixed => Object.hasOwn(copy.fixed, id);

/** Says what a cheaper choice does to the plan, for its button. */
export function swapLabel({ id, title, patch }: BudgetSwap, design: TankDesign, kb: Kb): string {
  if (hasOwnWords(id)) return copy.fixed[id];
  if (id === "filter" && patch.equipment)
    return copy.filter(BUDGET_COPY.filters[patch.equipment.filterType]);
  const fewer = patch.livestock?.find(
    ({ speciesId, count }) =>
      count !== design.livestock.find((l) => l.speciesId === speciesId)?.count,
  );
  const species = fewer && kb.speciesById.get(fewer.speciesId);
  return species ? copy.reduce(countName(species, fewer.count)) : title;
}
