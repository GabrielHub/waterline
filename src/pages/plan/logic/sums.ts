import { planCopy } from "../../../copy/plan";
import type { BudgetGroup, BudgetLine } from "../../../domain/budget";

/** The setup costs in as few sums as say something, in the order of buying. */
export const SUMS = ["tank", "equipment", "plants", "animals", "care"] as const;
export type SumId = (typeof SUMS)[number];

const SUM_OF: Readonly<Record<BudgetGroup, SumId>> = {
  tank: "tank",
  equipment: "equipment",
  scape: "plants",
  plants: "plants",
  animals: "animals",
  care: "care",
  running: "care",
};

export interface Sum {
  id: SumId;
  /** USD, without what is already owned. */
  low: number;
  high: number;
  lines: BudgetLine[];
}

export const sumsOf = (lines: readonly BudgetLine[]): Sum[] =>
  SUMS.flatMap((id) => {
    const mine = lines.filter((l) => SUM_OF[l.group] === id);
    const total = (key: "low" | "high"): number =>
      mine.reduce((sum, l) => sum + (l.owned ? 0 : l[key]), 0);
    return mine.length ? [{ id, low: total("low"), high: total("high"), lines: mine }] : [];
  });

const { names } = planCopy.costs.own;
const isNamed = (id: string): id is keyof typeof names => Object.hasOwn(names, id);

/** What is already owned, in words for a sentence: "the tank", "the stand". All animals go under one name. */
export const ownedNames = (lines: readonly BudgetLine[]): string[] => [
  ...new Set(
    lines.flatMap(({ id, owned }) => (owned ? [isNamed(id) ? names[id] : names.animals] : [])),
  ),
];
