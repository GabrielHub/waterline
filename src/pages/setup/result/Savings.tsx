import { useRef, useState } from "react";
import { BUDGET_COPY } from "../../../copy/budget";
import { setupCopy } from "../../../copy/setup";
import type { Recommendation } from "../../../domain/recommend";
import type { OverBudget, WayToSave } from "../../../domain/savings";
import { fmtMoney } from "../../../domain/units";
import { Button, Rolling } from "../../../ui";
import { roughly } from "../finish";
import type { SetupForm } from "../form";

const copy = setupCopy.result.savings;

interface SavingsProps {
  over: OverBudget;
  plans: readonly Recommendation[];
  form: SetupForm;
  /** The next plans are being worked out. */
  busy: boolean;
  onChange: (patch: Partial<SetupForm>) => void;
}

/** What the cheapest plan spends most on, and each choice that would make it cheaper. Taking one plans again. */
export function Savings({ over, plans, form, busy, onChange }: SavingsProps) {
  const price = useRef<HTMLParagraphElement>(null);
  const [taken, setTaken] = useState<WayToSave["id"] | null>(null);
  const cheapest = plans.reduce((best, plan) =>
    plan.budget.setup.mid < best.budget.setup.mid ? plan : best,
  );
  const answer = ({ id, kit, answers }: WayToSave): Partial<SetupForm> => {
    if (id === "unheated") return { temperature: "unheated" };
    if (id !== "kit" || !kit || !answers.size) return { owned: [...form.owned, id] };
    const { lengthCm, widthCm, heightCm } = answers.size;
    // The form keeps which kit it is, and finish.ts buys the plans as it.
    return { sizeMode: "preset", tank: { lengthCm, widthCm, heightCm }, light: "low", kit };
  };
  return (
    <section className="mb-20 grid gap-x-16 gap-y-10 max-md:mb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] xl:gap-x-24">
      <div>
        <p
          ref={price}
          tabIndex={-1}
          className="title text-2xl text-balance outline-none max-md:text-xl"
          role="status"
        >
          {copy.cheapest}{" "}
          <Rolling amount={over.cheapest} prose>
            {fmtMoney(over.cheapest)}
          </Rolling>
        </p>
        <h2 className="mt-6 mb-1 font-sans text-base font-semibold tracking-normal">
          {copy.largest}
        </h2>
        <dl className="max-w-sm">
          {cheapest.budget.drivers.map(({ id, label, low, high }) => (
            <div key={id} className="flex items-baseline justify-between gap-6 py-1">
              <dt>{label}</dt>
              <dd className="font-semibold">{roughly((low + high) / 2, 5)}</dd>
            </div>
          ))}
        </dl>
      </div>
      {over.ways.length > 0 && (
        <div>
          <h2 className="mb-2 text-xl">{copy.title}</h2>
          <ul>
            {over.ways.map((way) => (
              <li
                key={way.id}
                className="grid items-center gap-x-8 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto]"
              >
                <div>
                  <p className="title text-lg">{way.title}</p>
                  <p className="mt-0.5">
                    <span className="font-semibold">{copy.saves(fmtMoney(way.saves))}</span>{" "}
                    {way.why}
                  </p>
                </div>
                <Button
                  busy={busy && way.id === taken}
                  onClick={() => {
                    // The button goes once its way is taken. What it changed is the price.
                    price.current?.focus({ preventScroll: true });
                    setTaken(way.id);
                    onChange(answer(way));
                  }}
                  className="justify-self-start"
                >
                  {way.id === "kit" ? BUDGET_COPY.ways.takeKit : copy.take[way.id]}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
