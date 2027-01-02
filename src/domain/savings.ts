/** What to say and offer when no plan stays within the setup budget. */
import { BUDGET_COPY } from "../copy/budget";
import type { Kb } from "../data/kb";
import { budget as costsFor, KIT_REACH, kitFor, kitSizes, litresOf } from "./budget";
import type { KitSize } from "./budget";
import { substrateOf } from "./chemistry";
import { UNHEATED_C } from "./compatibility";
import { filledWeightKg } from "./geometry";
import { recommend } from "./recommend";
import type { Recommendation, SetupAnswers } from "./recommend";
import { CAP_ID } from "./substrate";
import { tankInSentence } from "./tankSize";
import type { Preferences } from "./types";
import { fmtTemp, fmtWeight, METRIC } from "./units";

export interface WayToSave {
  id: "stand" | "tank" | "unheated" | "kit";
  title: string;
  why: string;
  /** USD that the cheapest plan costs less with it, and what it costs then. To the nearest $5. */
  saves: number;
  total: number;
  /** The answers that lead there. */
  answers: Partial<SetupAnswers>;
  /** For a starter kit, which one: an equipment record. The finished plan is bought as it. */
  kit?: string;
}

export interface OverBudget {
  /** The budget in USD that none of them fits. */
  limit: number;
  /** USD, to the nearest $5. */
  cheapest: number;
  /** What saves most comes first. Each amount is that of a complete plan made with the changed answers. */
  ways: WayToSave[];
}

/** Each kit takes a whole planning, so only the closest ones get one. */
const KITS_TRIED = 2;

/** To the nearest $5, as every page shows the estimate for a plan. */
const costOf = ({ budget: { setup } }: Pick<Recommendation, "budget">): number =>
  Math.round(setup.mid / 5) * 5;

const cheapestOf = (plans: readonly Recommendation[]): Recommendation | undefined =>
  plans.toSorted((a, b) => a.budget.setup.mid - b.budget.setup.mid)[0];

/** Whether a kit's tank is one that the answers leave room for. A tank of a known size may become one of the next size. */
function hasRoomFor({ tank }: KitSize, { size }: SetupAnswers): boolean {
  const litres = litresOf(tank);
  return size.kind === "space"
    ? tank.lengthCm <= size.lengthCm &&
        tank.widthCm <= size.widthCm &&
        tank.heightCm <= size.heightCm &&
        litres <= (size.maxL ?? Infinity)
    : Math.abs(Math.log(litres / litresOf(size))) <= KIT_REACH;
}

/**
 * Null while a plan fits. The planner has already tried what costs the animals nothing, such as a plain stand, sand and
 * fewer plants, so what is left are choices that only the user can make. It plans again for each one, with `plan` where
 * a page adds something to what the planner returns. `kits` offers a starter kit as well, for a page that can finish a
 * plan as one: see `WayToSave.kit`.
 */
export function overBudget(
  plans: readonly Recommendation[],
  answers: SetupAnswers,
  kb: Kb,
  prefs: Preferences = METRIC,
  plan = (changed: SetupAnswers): Recommendation[] => recommend(changed, kb, { prefs }),
  kits = false,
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
  /** The first kit close to the plan in size that animals are found for. Its light decides which plants can go in. */
  const cheapestKit = (): Omit<WayToSave, "saves"> | null => {
    const from = litresOf(design.tank);
    const away = ({ tank }: KitSize): number => Math.abs(Math.log(litresOf(tank) / from));
    const near = kitSizes(kb)
      .filter((k) => hasRoomFor(k, answers))
      .toSorted((a, b) => away(a) - away(b))
      .slice(0, KITS_TRIED);
    for (const { kit, tank } of near) {
      const change: Partial<SetupAnswers> = { size: { kind: "tank", ...tank }, light: "low" };
      const totals = plan({ ...answers, ...change }).flatMap((made) => {
        const found = kitFor(made.design, kb, answers.owned, kit.id);
        return found
          ? [costOf({ budget: costsFor({ ...made.design, ...found.patch }, kb, { prefs }) })]
          : [];
      });
      if (totals.length)
        return {
          id: "kit",
          ...say.kit(tankInSentence({ ...design.tank, ...tank }, prefs)),
          total: Math.min(...totals),
          answers: change,
          kit: kit.id,
        };
    }
    return null;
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
  if (kits && paid("tank")) {
    const kit = cheapestKit();
    if (kit && kit.total < cheapest) ways.push({ ...kit, saves: cheapest - kit.total });
  }
  return {
    limit: answers.budgetUsd,
    cheapest,
    ways: ways.sort((a, b) => b.saves - a.saves),
  };
}
