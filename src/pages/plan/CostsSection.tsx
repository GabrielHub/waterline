import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";
import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import type { BudgetLine, BudgetResult, BudgetTotal } from "../../domain/budget";
import { unitPrice } from "../../domain/budget";
import { listNames } from "../../domain/names";
import { useApp } from "../../domain/store";
import type { Goals, TankDesign } from "../../domain/types";
import { fmtMoney, fmtMoneyRange } from "../../domain/units";
import {
  Button,
  Checkbox,
  DeviceFigure,
  Disclosure,
  Phrase,
  PlantFigure,
  Rolling,
  SpeciesFigure,
} from "../../ui";
import { applyWithUndo } from "../stock/shared/undo";
import { FILTER_DEVICE } from "./logic/devices";
import { ownedNames, SUMS, sumsOf } from "./logic/sums";
import type { Sum, SumId } from "./logic/sums";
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

/** Whoever still plans wants to know what to buy. With a filled tank it is the year that counts. */
const isBuying = ({ status }: TankDesign, { setup }: BudgetResult): boolean =>
  status === "planning" && setup.mid > 0;

/** The one figure that says it all, and the rest of the sentence under it. */
export function CostsFigure({ design, costs }: Omit<CostsProps, "kb">) {
  const buying = isBuying(design, costs);
  const amount = fmtMoney(buying ? costs.setup.mid : costs.running.mid * 12);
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
          <span className="mt-3 block max-w-[17em]">{buying ? copy.first : copy.yearly}</span>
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

/** One of the things that stand for a part of the money. */
function SumPicture({ id, design, kb }: { id: SumId; design: TankDesign; kb: Kb }) {
  const look = "max-h-full w-auto max-w-full object-contain object-bottom";
  switch (id) {
    case "tank":
      return (
        <DeviceFigure
          id={design.tank.frame === "rimless" ? "tank-rimless" : "tank"}
          className={look}
        />
      );
    case "equipment":
      return (
        <DeviceFigure
          id={FILTER_DEVICE[design.equipment.filterType] ?? "light-bar"}
          className={look}
        />
      );
    case "plants": {
      const plant = design.plants.flatMap(({ plantId }) => kb.plantsById.get(plantId) ?? [])[0];
      return plant ? (
        <PlantFigure plant={plant} decorative className={look} />
      ) : (
        <DeviceFigure id="tool-set" className={look} />
      );
    }
    case "animals": {
      const [most] = design.livestock.toSorted((a, b) => b.count - a.count);
      const species = most && kb.speciesById.get(most.speciesId);
      return species ? (
        <SpeciesFigure species={species} decorative className={look} />
      ) : (
        <DeviceFigure id="net" className={look} />
      );
    }
    case "care":
      return <DeviceFigure id="test-kit" className={look} />;
  }
}

/** A part of the setup costs with what is in it. */
function SumItem({ sum, most, children }: { sum: Sum; most: number; children: ReactNode }) {
  const { id, lines, low, high } = sum;
  const owned = lines.every((l) => l.owned);
  return (
    <li className="min-w-0 max-lg:grid max-lg:grid-cols-[min(5.5rem,23vw)_minmax(0,1fr)] max-lg:gap-x-5">
      <div
        className="flex h-44 items-end justify-center max-lg:h-20 max-lg:items-center"
        aria-hidden
      >
        {children}
      </div>
      <div className="min-w-0 lg:mt-5">
        <h4 className="text-lg">{copy.sums[id]}</h4>
        <p className={clsx("title text-xl", owned && "text-silt")}>
          {owned ? copy.owned : <Rolling>{fmtMoneyRange(low, high)}</Rolling>}
        </p>
        <Bar share={middle(sum) / most} className="mt-2" />
        <Disclosure summary={copy.parts(lines.length)} className="mt-1">
          <ul className="space-y-3 pb-3">
            {lines.map((line) => (
              <li key={line.id}>
                <span className="flex flex-wrap justify-between gap-x-4">
                  <span className={clsx("flex-[1_1_6rem] font-medium", line.owned && "text-silt")}>
                    {line.label}
                  </span>
                  <span className="shrink-0 text-right">
                    {line.owned ? copy.owned : fmtMoneyRange(line.low, line.high)}
                  </span>
                </span>
                {line.detail && <span className="block text-sm text-silt">{line.detail}</span>}
              </li>
            ))}
          </ul>
        </Disclosure>
      </div>
    </li>
  );
}

/** "You already own the tank and the stand." Nothing of that is counted. */
function OwnedSentence({ lines }: { lines: readonly BudgetLine[] }) {
  const update = useApp((s) => s.update);
  const names = ownedNames(lines);
  const words =
    !names.length || lines.every((l) => l.owned)
      ? copy.own.everything
      : names.length > 3
        ? copy.own.more(names.slice(0, 2).join(", "), names.length - 2)
        : listNames(names);
  const set = (id: string, owned: boolean) =>
    update((d) => {
      const now = costsOf(d);
      const rest = now.owned.filter((o) => o !== id);
      return { costs: { ...now, owned: owned ? [...rest, id] : rest } };
    });
  return (
    <div className="title sentence text-lg">
      {names.length ? copy.own.start : copy.own.need}{" "}
      <Phrase
        label={names.length ? copy.own.change(words) : copy.own.choose(words)}
        quiet={!names.length}
        sheet={copy.own.question}
        className="max-h-96 w-88 p-5"
        panel={() => (
          <div role="group" aria-label={copy.own.question}>
            {SUMS.map((id) => {
              const mine = lines.filter((l) => sumsOf([l])[0]?.id === id);
              return (
                mine.length > 0 && (
                  <ul key={id} className="not-first:mt-3">
                    {mine.map((line) => (
                      <li key={line.id}>
                        <Checkbox
                          label={line.label}
                          checked={line.owned}
                          onChange={(owned) => set(line.id, owned)}
                        />
                      </li>
                    ))}
                  </ul>
                )
              );
            })}
          </div>
        )}
      >
        {words}
      </Phrase>
      .
    </div>
  );
}

const againstLimit = ({ over, limit }: BudgetTotal): string =>
  over > 0 ? copy.over(fmtMoney(over), fmtMoney(limit)) : copy.within(fmtMoney(limit));

/** A total against what the reader wants to spend. */
function Total({
  title,
  total,
  children,
}: {
  title: string;
  total: BudgetTotal;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-3">
      <div>
        <h3 className="text-2xl">{title}</h3>
        <Status health={total.over > 0 ? "warn" : "good"} className="mt-1.5">
          {againstLimit(total)}
        </Status>
      </div>
      {children}
    </div>
  );
}

function Setup({ design, kb, costs }: CostsProps) {
  const sums = sumsOf(costs.oneOff);
  const most = Math.max(...sums.map(middle), 1);
  return (
    <section>
      <Total
        title={costs.setup.mid > 0 ? copy.headline(fmtMoney(costs.setup.mid)) : copy.nothingToBuy}
        total={costs.setup}
      >
        <OwnedSentence lines={costs.oneOff} />
      </Total>
      <ul
        className="mt-8 grid gap-x-10 gap-y-8 lg:grid-cols-[repeat(var(--sums),minmax(0,1fr))]"
        style={{ "--sums": sums.length } as CSSProperties}
      >
        {sums.map((sum) => (
          <SumItem key={sum.id} sum={sum} most={most}>
            <SumPicture id={sum.id} design={design} kb={kb} />
          </SumItem>
        ))}
      </ul>
      {costs.stages.length > 0 && (
        <Disclosure summary={copy.stages} className="mt-6">
          <ul className="max-w-xl">
            <li className="flex flex-wrap justify-between gap-x-4 py-2">
              <span>{copy.beforeAnimals}</span>
              <span>{fmtMoneyRange(costs.beforeAnimals.low, costs.beforeAnimals.high)}</span>
            </li>
            {costs.stages.map((stage) => (
              <li key={stage.week} className="flex flex-wrap justify-between gap-x-4 py-2">
                <span className="flex-[1_1_8rem]">
                  {copy.week(stage.week)}
                  <span className="block text-silt">{stage.label}</span>
                </span>
                <span className="whitespace-nowrap">{fmtMoneyRange(stage.low, stage.high)}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </section>
  );
}

function Running({ costs: { running, monthly } }: Pick<CostsProps, "costs">) {
  const lines = monthly.toSorted((a, b) => middle(b) - middle(a));
  const most = Math.max(...lines.map(middle), 1);
  return (
    <section>
      <Total title={copy.running(fmtMoney(running.mid))} total={running} />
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

/** The best ways to spend less show without being asked for. */
const SAVINGS = 4;

function Savings({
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

/** Where the money goes, and where less would do. */
export function CostsDetail(props: CostsProps) {
  const { design, kb, costs } = props;
  const setup = <Setup key="setup" {...props} />;
  const running = <Running key="running" costs={costs} />;
  return (
    <div className="space-y-18 max-md:space-y-14">
      {isBuying(design, costs) ? [setup, running] : [running, setup]}
      {costs.swaps.length > 0 && (
        <section>
          <h3 className="text-2xl">{copy.save}</h3>
          <Savings swaps={costs.swaps.slice(0, SAVINGS)} design={design} kb={kb} />
          {costs.swaps.length > SAVINGS && (
            <Disclosure
              summary={planCopy.overview.more(costs.swaps.length - SAVINGS)}
              className="mt-4"
            >
              <Savings swaps={costs.swaps.slice(SAVINGS)} design={design} kb={kb} />
            </Disclosure>
          )}
        </section>
      )}
      <p className="max-w-[68ch] text-silt">{copy.note}</p>
    </div>
  );
}
