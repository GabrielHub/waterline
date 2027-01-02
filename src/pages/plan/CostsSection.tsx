import clsx from "clsx";
import type { ReactNode } from "react";
import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import type { BudgetLine, BudgetResult, BudgetTotal } from "../../domain/budget";
import { unitPrice } from "../../domain/budget";
import { useApp } from "../../domain/store";
import type { Goals, TankDesign } from "../../domain/types";
import { fmtMoney, fmtMoneyRange } from "../../domain/units";
import { Button, Disclosure, Rolling } from "../../ui";
import { applyWithUndo } from "../stock/shared/undo";
import { costsOf } from "./logic/sizing";
import { swapLabel } from "./logic/swaps";
import { NumberPhrase } from "./shared/NumberPhrase";
import { Section, Status } from "./shared/Section";
import "./plan.css";

const copy = planCopy.costs;
const middle = ({ low, high }: Pick<BudgetLine, "low" | "high">): number => (low + high) / 2;

interface CostsProps {
  design: TankDesign;
  kb: Kb;
  costs: BudgetResult;
}

/** What a year costs, and the rest of the sentence under it. What the tank costs to set up heads the shopping list. */
export function CostsFigure({ costs }: Pick<CostsProps, "costs">) {
  const amount = fmtMoney(costs.running.mid * 12);
  return (
    <Section
      id="costs"
      // The edge of the stand comes into view with it.
      className="scroll-mt-56! max-md:scroll-mt-44!"
      headline={
        <>
          <span className="@container block">
            {/* A digit is less than 0.62em wide, so a price of any length stays on its line. */}
            <span
              className="block leading-[0.95] font-bold tracking-[-0.04em] whitespace-nowrap"
              style={{
                fontSize: `min(clamp(4.5rem, 11vw, 9.5rem), ${100 / (amount.length * 0.62)}cqw)`,
              }}
            >
              <Rolling>{amount}</Rolling>
            </span>
          </span>{" "}
          <span className="mt-3 block max-w-[17em]">{copy.yearly}</span>
        </>
      }
    />
  );
}

/** What the reader wants to spend, as a sentence whose figures can be changed. */
export function BudgetSentence({ design }: { design: TankDesign }) {
  const update = useApp((s) => s.update);
  const { goals } = design;
  const home = costsOf(design);
  const { sentence } = copy;
  const setGoal = (patch: Partial<Goals>) => update((d) => ({ goals: { ...d.goals, ...patch } }));
  return (
    <div
      role="group"
      aria-label={copy.limits}
      className="title sentence relative max-w-[22em] text-xl max-md:text-lg"
    >
      {sentence.setup}{" "}
      <NumberPhrase
        label={copy.budget}
        kind="money"
        value={goals.budgetUsd}
        min={0}
        max={100000}
        step={50}
        onChange={(budgetUsd) => setGoal({ budgetUsd })}
      >
        {fmtMoney(goals.budgetUsd)}
      </NumberPhrase>{" "}
      {sentence.monthly}{" "}
      <NumberPhrase
        label={copy.monthlyBudget}
        kind="money"
        value={goals.monthlyUsd}
        min={0}
        max={5000}
        step={5}
        onChange={(monthlyUsd) => setGoal({ monthlyUsd })}
      >
        {fmtMoney(goals.monthlyUsd)}
      </NumberPhrase>{" "}
      {sentence.electricity}{" "}
      <NumberPhrase
        label={copy.electricity}
        hint={copy.perKwh}
        kind="money"
        value={home.pricePerKwh}
        min={0}
        max={5}
        step={0.01}
        onChange={(pricePerKwh) => update((d) => ({ costs: { ...costsOf(d), pricePerKwh } }))}
      >
        {`${unitPrice(home.pricePerKwh)} ${copy.perKwh}`}
      </NumberPhrase>
      .
    </div>
  );
}

/** How much of the money goes into one thing. */
function Bar({ share, className }: { share: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx("relative block h-2 overflow-hidden rounded-full bg-water", className)}
    >
      <span
        className="plan-share"
        style={{ translate: `${share > 0 ? (Math.max(0.02, share) - 1) * 100 : -101}% 0` }}
      />
    </span>
  );
}

/** What is still to be paid against what the reader wants to spend. Both ends of a price can lie on other sides of it. */
export function SetupLimit({ total: { mid, over, limit } }: { total: BudgetTotal }) {
  const [about, most] = [fmtMoney(mid), fmtMoney(limit)];
  return (
    <Status health={over > 0 ? "warn" : "good"} className="mt-1.5">
      {over > 0 ? copy.aboutOver(about, fmtMoney(over), most) : copy.aboutWithin(about, most)}
    </Status>
  );
}

function Running({ costs: { running, monthly } }: Pick<CostsProps, "costs">) {
  const lines = monthly.toSorted((a, b) => middle(b) - middle(a));
  const most = Math.max(...lines.map(middle), 1);
  return (
    <section>
      <h3 className="text-2xl">{copy.running(fmtMoney(running.mid))}</h3>
      <Status health={running.over > 0 ? "warn" : "good"} className="mt-1.5">
        {running.over > 0
          ? copy.over(fmtMoney(running.over), fmtMoney(running.limit))
          : copy.within(fmtMoney(running.limit))}
      </Status>
      <ul className="mt-6 grid gap-x-16 gap-y-6 lg:grid-cols-2">
        {lines.map((line) => (
          <li key={line.id} className="min-w-0">
            <span className="flex flex-wrap items-baseline justify-between gap-x-6">
              <span className="flex-[1_1_9rem] font-medium">{line.label}</span>
              <span className="title shrink-0 text-lg">
                <Rolling>{fmtMoneyRange(line.low, line.high)}</Rolling>
              </span>
            </span>
            <Bar share={middle(line) / most} className="mt-1.5" />
            {line.detail && <p className="mt-1.5 text-sm text-silt">{line.detail}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What would cost less, each with the button that does it. */
export function Savings({
  swaps,
  design,
  kb,
}: Pick<BudgetResult, "swaps"> & Pick<CostsProps, "design" | "kb">) {
  return (
    <ul className="mt-6 grid gap-x-16 gap-y-8 lg:grid-cols-2">
      {swaps.map((swap) => (
        <li key={swap.id} className="max-w-[62ch]">
          <h4 className="text-lg">{swap.title}</h4>
          <p className="mt-1 text-silt">
            {swap.why}{" "}
            {copy.saves(
              swap.saves >= 1 ? fmtMoney(swap.saves) : null,
              swap.savesMonthly >= 1 ? fmtMoney(swap.savesMonthly) : null,
            )}
          </p>
          <Button
            size="sm"
            className="mt-3"
            onClick={() => applyWithUndo(swap.patch, copy.swapped)}
          >
            {swapLabel(swap, design, kb)}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** The best ways to spend less show without being asked for. */
const SAVINGS = 4;

/**
 * Where the money goes each month, and where less would do. While the tank is only planned, the ways to spend less
 * belong to the shopping list.
 */
export function CostsDetail({
  design,
  kb,
  costs,
  children,
}: CostsProps & { children?: ReactNode }) {
  const { swaps } = costs;
  const planning = design.status === "planning";
  return (
    <div className="space-y-18 max-md:space-y-14">
      <Running costs={costs} />
      {children}
      {!planning && swaps.length > 0 && (
        <section>
          <h3 className="text-2xl">{copy.save}</h3>
          <Savings swaps={swaps.slice(0, SAVINGS)} design={design} kb={kb} />
          {swaps.length > SAVINGS && (
            <Disclosure summary={planCopy.overview.more(swaps.length - SAVINGS)} className="mt-4">
              <Savings swaps={swaps.slice(SAVINGS)} design={design} kb={kb} />
            </Disclosure>
          )}
        </section>
      )}
      {!planning && <p className="max-w-[68ch] text-silt">{copy.note}</p>}
    </div>
  );
}
