import clsx from "clsx";
import { Check, Info } from "lucide-react";
import { useState } from "react";
import { mixCopy } from "../../../copy/compatibility";
import { setupCopy } from "../../../copy/setup";
import type { Kb } from "../../../data";
import type { Species } from "../../../data/schema";
import { tankSizeName } from "../../../domain/tankSize";
import { countName, listNames, lowerName, sentence } from "../../../domain/names";
import type { Line, Recommendation } from "../../../domain/recommend";
import type { OverBudget } from "../../../domain/savings";
import { bandFor } from "../../../domain/stocking";
import type { Preferences, TankDesign } from "../../../domain/types";
import { Button, Disclosure, LevelMark, SpeciesFigure, useIsPhone, useMedia } from "../../../ui";
import { roughly, setupPrice } from "../finish";
import { sizeOf } from "../form";
import type { SetupForm } from "../form";
import { fmtDims } from "../summary";
import { Filling } from "./Filling";
import { Lines } from "./Lines";
import { SaveDialog } from "./SaveDialog";
import { Savings } from "./Savings";

const copy = setupCopy.result;

const WATCH = <Info className="mt-0.5 size-5 shrink-0" aria-hidden />;
const GOOD = <Check className="mt-0.5 size-5 shrink-0 text-fern" aria-hidden />;

/* ---------------------------------------------------------------- what the plans have in common */

/** Prices this close together are one price. */
const ALIKE = 0.08;

const span = (values: readonly number[], step: number, write: (n: number) => string): string => {
  const [low, high] = [Math.min(...values), Math.max(...values)].map(
    (n) => Math.round(n / step) * step,
  );
  return low === high ? write(low) : setupCopy.budget.range(write(low), write(high));
};

/** The lines that every plan has, word for word. */
const inAll = (lists: readonly (readonly Line[])[]): Line[] =>
  lists.length < 2
    ? []
    : lists[0].filter(({ text }) =>
        lists.every((lines) => lines.some((line) => line.text === text)),
      );
const without = (lines: readonly Line[], said: readonly Line[]): Line[] =>
  lines.filter(({ text }) => !said.some((line) => line.text === text));

/**
 * What is said once: the costs, and every line about all the plans. The price stays with each plan where it differs.
 * Over the budget it is the one of the cheapest plan, which stands right above.
 */
function sharedBy(plans: readonly Recommendation[], over: OverBudget | null) {
  const prices = plans.map(({ budget: { setup } }) => setup.mid);
  const onePrice = Math.max(...prices) - Math.min(...prices) <= Math.max(...prices) * ALIKE;
  const price = over?.cheapest ?? prices.reduce((sum, usd) => sum + usd, 0) / prices.length;
  const monthly = span(
    plans.map(({ budget: { running } }) => running.mid),
    1,
    (usd) => roughly(usd, 1),
  );
  const minutes = span(
    plans.map(({ minutesPerWeek }) => minutesPerWeek),
    5,
    String,
  );
  return {
    costs: copy.costs({
      many: plans.length > 1,
      setup: onePrice ? roughly(price, 5) : null,
      monthly,
      minutes,
    }),
    onePrice,
    cautions: inAll(plans.map((plan) => plan.cautions)),
    reasons: inAll(plans.map((plan) => plan.reasons)),
  };
}

/** Its id names the animal it is about, one that somebody asked for. */
const aboutWish = ({ id }: Line): boolean => id.includes(":");
/** Said by the title, for all plans together. */
const aboutBudget = ({ id }: Line): boolean => id === "overBudget";

/* ---------------------------------------------------------------- one plan */

interface PlanProps {
  plan: Recommendation;
  kb: Kb;
  /** Its place in the row, from 0. */
  order: number;
  /** Has the whole width to itself. */
  alone: boolean;
  /** Said only when the plans differ in it. */
  size: string | null;
  price: string | null;
  onChoose: () => void;
}

/** Who lives in it, large enough to know them by. */
function Residents({ design, kb }: { design: TankDesign; kb: Kb }) {
  const residents = design.livestock.flatMap(
    ({ speciesId, count }): { species: Species; count: number }[] => {
      const species = kb.speciesById.get(speciesId);
      return species ? [{ species, count }] : [];
    },
  );
  return (
    <ul className="space-y-3" aria-label={copy.animals}>
      {residents.map(({ species, count }) => (
        <li key={species.id} className="flex min-h-18 flex-wrap items-center gap-x-5">
          <SpeciesFigure
            species={species}
            decorative
            className="max-h-24 w-38 max-w-full lg:max-xl:w-28"
          />
          <span className="title min-w-[min(7rem,100%)] flex-1 text-xl text-balance">
            {sentence(countName(species, count))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What else there is to know about it. Folded, because it takes reading. */
function More({
  plan: { design, summary, reasons, cautions },
  kb,
}: Pick<PlanProps, "plan" | "kb">) {
  const plants = design.plants.flatMap(({ plantId }) => {
    const plant = kb.plantsById.get(plantId);
    return plant ? [lowerName(plant.name)] : [];
  });
  return (
    <Disclosure summary={copy.more} look="heading">
      <div className="max-w-[56ch] space-y-3 pt-1 pb-4">
        <p>{summary}</p>
        {plants.length > 0 && <p>{copy.plants(listNames(plants))}</p>}
        <Lines lines={cautions} icon={WATCH} />
        <Lines lines={reasons} icon={GOOD} />
      </div>
    </Disclosure>
  );
}

/** One plan as a tank of its own: who lives in it, how full that makes it, and the way to have it. */
function Plan({ plan, kb, order, alone, size, price, onChoose }: PlanProps) {
  const phone = useIsPhone();
  const { design, stockedPercent } = plan;
  const { lengthCm, heightCm } = design.tank;
  const tank = (
    <Filling design={design} kb={kb} order={order} maxHeight={phone ? 240 : alone ? 480 : 320} />
  );
  const parts = (
    <>
      <div className={alone ? undefined : "mt-3"}>
        <h2 className="text-2xl text-balance max-xl:text-xl">{plan.title}</h2>
        {size && <p className="mt-1.5">{size}</p>}
        {price && <p className="mt-1.5">{copy.price(price)}</p>}
      </div>
      <div className="mt-6">
        <Residents design={design} kb={kb} />
      </div>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-x-8 gap-y-5 self-end">
        <LevelMark percent={stockedPercent} band={bandFor(stockedPercent)} className="flex-wrap">
          {copy.stocked}
        </LevelMark>
        <Button size="lg" variant="primary" onClick={onChoose}>
          {copy.choose}
        </Button>
      </div>
      <div className="mt-4">
        <More plan={plan} kb={kb} />
      </div>
    </>
  );
  return alone ? (
    <article
      className={clsx(
        "grid items-start gap-x-16 gap-y-6",
        // A cube does not fill a wide column.
        lengthCm > heightCm * 1.5
          ? "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
          : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]",
      )}
    >
      {tank}
      <div>{parts}</div>
    </article>
  ) : (
    // Its parts line up with those of the plans beside it.
    <article className="min-w-0 lg:row-span-5 lg:grid lg:grid-rows-subgrid lg:gap-y-0">
      <div className="self-end">{tank}</div>
      {parts}
    </article>
  );
}

/* ---------------------------------------------------------------- all of them */

interface SuggestionsProps {
  plans: readonly Recommendation[];
  over: OverBudget | null;
  form: SetupForm;
  kb: Kb;
  prefs: Preferences;
  /** The next plans are being worked out. */
  busy: boolean;
  onChange: (patch: Partial<SetupForm>) => void;
}

/** Up to three complete tanks. What they have in common is said once, so that each shows only what sets it apart. */
export function Suggestions({ plans, over, form, kb, prefs, busy, onChange }: SuggestionsProps) {
  const wide = useMedia("(width >= 64rem)");
  const [chosen, setChosen] = useState<TankDesign | null>(null);
  const shared = sharedBy(plans, over);
  const alone = plans.length === 1;
  const { cautions, reasons } = shared;
  const wishes = (alone ? plans[0].cautions : cautions).filter(aboutWish);
  // A wish can bring a warning with it, and then the mix takes care.
  const fits = plans.every(({ issues }) => issues.every((i) => i.severity === "note"));
  const common = without(cautions, wishes).filter((line) => !aboutBudget(line));
  return (
    <>
      {over && <Savings over={over} plans={plans} form={form} busy={busy} onChange={onChange} />}
      <div className="mb-10 max-w-[68ch] space-y-3 text-lg max-md:mb-8 max-md:text-base">
        {over && <h2 className="text-2xl max-md:text-xl">{copy.closest(plans.length)}</h2>}
        <p>{shared.costs}</p>
        <p>{fits ? copy.mix(plans.length) : mixCopy.doNotBuy}</p>
        <Lines lines={wishes} icon={WATCH} />
      </div>
      <div
        className={clsx(
          "grid gap-x-12 gap-y-16 max-xl:gap-x-8",
          plans.length === 3 && "lg:grid-cols-3",
          plans.length === 2 && "lg:grid-cols-2 xl:gap-x-20",
        )}
      >
        {plans.map((plan, i) => (
          <Plan
            // Another plan of the same kind takes its place, and the tank stays full.
            key={plan.id}
            plan={{
              ...plan,
              cautions: without(plan.cautions, [...cautions, ...wishes]).filter(
                (line) => !aboutBudget(line),
              ),
              reasons: without(plan.reasons, reasons),
            }}
            kb={kb}
            order={wide ? i : 0}
            alone={alone}
            size={
              sizeOf(form).kind === "space"
                ? copy.size(fmtDims(plan.design.tank, prefs), tankSizeName(plan.design.tank, prefs))
                : null
            }
            price={shared.onePrice ? null : setupPrice(plan.budget)}
            onChoose={() => setChosen(plan.design)}
          />
        ))}
      </div>
      {common.length + reasons.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-4 text-xl">{copy.shared(plans.length)}</h2>
          <div className="space-y-3">
            <Lines lines={common} icon={WATCH} />
            <Lines lines={reasons} icon={GOOD} />
          </div>
        </section>
      )}
      <SaveDialog design={chosen} onClose={() => setChosen(null)} />
    </>
  );
}
