import clsx from "clsx";
import { ListChecks } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";
import { useSearchParams } from "react-router";
import { setupCopy } from "../../copy/setup";
import { useKbState } from "../../data";
import { defaultDesign } from "../../domain/defaults";
import { usePrefs } from "../../domain/store";
import { Button, Dialog, focusRefused, KbRetry, Sheet } from "../../ui";
import { fmtMoney } from "../../domain/units";
import { designFrom } from "./design";
import { useDraft } from "./draft";
import { blockers, cheapestPlan, setupBudget } from "./finish";
import {
  assume,
  hasAnswers,
  isAnswered,
  isMarked,
  isRequired,
  positionOf,
  questionsIn,
  RESULT,
  screenFor,
  stepsFor,
} from "./form";
import type { ScreenId, SetupForm, StepId } from "./form";
import { Answers } from "./parts/Answers";
import { Aside } from "./parts/Aside";
import { Basin } from "./parts/Basin";
import type { Fill } from "./parts/Basin";
import { Footer } from "./parts/Footer";
import type { StepProps } from "./parts/step";
import { Checkup } from "./result/Checkup";
import { Suggestions } from "./result/Suggestions";
import { useOutcome } from "./result/useOutcome";
import type { Outcome } from "./result/useOutcome";
import { Activity } from "./steps/Activity";
import { Animals } from "./steps/Animals";
import { Budget } from "./steps/Budget";
import { Filter } from "./steps/Filter";
import { Fish } from "./steps/Fish";
import { Look } from "./steps/Look";
import { Place } from "./steps/Place";
import { Planted, Plants } from "./steps/Plants";
import { Size } from "./steps/Size";
import { Start } from "./steps/Start";
import { Stock } from "./steps/Stock";
import { Substrate } from "./steps/Substrate";
import { Temperature } from "./steps/Temperature";
import { Tests } from "./steps/Tests";
import { Water } from "./steps/Water";
import { You } from "./steps/You";
import { plannedWith } from "./summary";

const copy = setupCopy.nav;

const STEP: Record<Exclude<StepId, "start">, (props: StepProps) => ReactNode> = {
  size: Size,
  place: Place,
  water: Water,
  temperature: Temperature,
  substrate: Substrate,
  plants: Plants,
  planted: Planted,
  filter: Filter,
  fish: Fish,
  activity: Activity,
  animals: Animals,
  stock: Stock,
  tests: Tests,
  you: You,
  budget: Budget,
  look: Look,
};

interface Asked {
  title: string;
  intro?: string;
}

/** The question as it floats in the surface, and what helps to answer it. */
const ASKED: Record<StepId, Asked> = setupCopy;
/** The same for a tank that exists, where it differs. */
const ASKED_EXISTING: Partial<Record<StepId, Asked>> = {
  size: { title: setupCopy.size.titleExisting, intro: setupCopy.size.introExisting },
  place: { title: setupCopy.place.titleExisting },
  temperature: { title: setupCopy.temperature.titleExisting },
  substrate: { title: setupCopy.substrate.titleExisting, intro: setupCopy.substrate.intro },
  filter: { title: setupCopy.filter.titleExisting },
  look: { title: setupCopy.look.titleExisting, intro: setupCopy.look.intro },
};
const askedOf = (step: StepId, start: SetupForm["start"]): Asked =>
  (start === "existing" && ASKED_EXISTING[step]) || ASKED[step];

/** Questions whose answers begin with a picture. Words need to start deeper, below the bright ripples. */
const PICTURED: readonly StepId[] = ["substrate", "plants", "fish"];

/** What floats in the surface at the end, and how high the water stands. */
function endOf(
  outcome: Outcome | null,
  form: SetupForm,
  library: "ready" | "loading" | "failed",
): { title: string; fill: Fill } {
  if (library === "failed") return { title: copy.loadFailed, fill: "rising" };
  if (library === "loading") return { title: copy.loading, fill: "rising" };
  if (!outcome)
    return {
      title: form.start === "existing" ? setupCopy.report.working : setupCopy.result.working,
      fill: "rising",
    };
  if (outcome.kind === "plans") {
    const { title, noneTitle, overTank, overSpace } = setupCopy.result;
    if (!outcome.plans.length) return { title: noneTitle, fill: "rising" };
    const over = form.sizeMode === "space" ? overSpace : overTank;
    return {
      title: outcome.over ? over(fmtMoney(outcome.over.limit)) : title(outcome.plans.length),
      fill: "full",
    };
  }
  const { design, report } = outcome;
  return {
    title:
      report.main?.title ??
      (design.livestock.length ? setupCopy.report.fine : setupCopy.report.empty),
    fill: "full",
  };
}

/** Enter in these fields picks or commits something. It must not also turn the page. */
const keepsEnter = (target: EventTarget): boolean =>
  target instanceof HTMLInputElement &&
  (target.getAttribute("role") === "combobox" || target.inputMode === "numeric");

export default function SetupPage() {
  const [params, setParams] = useSearchParams();
  const { form: said, screen: stored, reached, patch, setScreen, reset } = useDraft();
  const { kb, error } = useKbState();
  const prefs = usePrefs();
  const [moved, setMoved] = useState(false);
  const [asking, setAsking] = useState(false);
  const [listing, setListing] = useState(false);
  const [missing, setMissing] = useState(false);
  /** The screen that opens once what it shows has been worked out. */
  const [opening, setOpening] = useState<ScreenId | null>(null);
  /** Where the tank that was picked stood on the shelf, for the one that grows out of it. */
  const [shelf, setShelf] = useState<DOMRect | null>(null);

  // A link to a new set-up clears the last one, but answers in it are not thrown away without a question.
  const fresh = params.has("new") && !hasAnswers(said);
  const unsure = params.has("new") && !fresh;
  const wanted = params.get("step");
  const screen: ScreenId = fresh ? "start" : screenFor(wanted ?? stored, said);
  const steps = stepsFor(said.start);
  const at = positionOf(screen, said.start);
  const furthest = Math.max(at, reached);
  const { outcome, ready } = useOutcome(said, kb, prefs, screen === RESULT || opening === RESULT);

  // What is marked on the screens seen so far counts, chosen or not. The drawing and the checks follow it.
  const form = useMemo(
    () => assume(said, stepsFor(said.start).slice(0, furthest + 1)),
    [said, furthest],
  );
  const design = useMemo(
    () => (form.start === null ? defaultDesign() : designFrom(form, kb)),
    [form, kb],
  );

  // The address follows the screen, so back, forward and reload all work.
  useEffect(() => {
    if (fresh) reset();
    if (fresh || (!unsure && wanted !== screen)) setParams({ step: screen }, { replace: true });
    setScreen(screen);
  }, [fresh, unsure, wanted, screen, reset, setParams, setScreen]);

  const go = (next: ScreenId) => {
    setShelf(document.querySelector("[data-chosen-tank]")?.getBoundingClientRect() ?? null);
    setMoved(true);
    setMissing(false);
    setListing(false);
    setOpening(null);
    setParams({ step: next });
  };
  /** Planning takes a moment. It goes by before the water moves, not while it does. */
  const open = (next: ScreenId) => {
    setListing(false);
    if (kb && (next === RESULT || (next === "budget" && said.start === "new"))) setOpening(next);
    else go(next);
  };
  const arrive = useEffectEvent(() => {
    if (opening === null) return;
    if (kb && opening === "budget") cheapestPlan(form, kb, prefs);
    go(opening);
  });
  useEffect(() => {
    if (opening === null || (opening === RESULT && !ready)) return;
    const timer = window.setTimeout(arrive, 30);
    return () => window.clearTimeout(timer);
  }, [opening, ready]);
  const restart = () => {
    setAsking(false);
    reset();
    // Without answers, the address that asked for a new set-up leads to the first question by itself.
    if (!unsure) go("start");
  };
  const keep = () => {
    setAsking(false);
    if (unsure) setParams({ step: screen }, { replace: true });
  };

  const spend = () => setupBudget({ ...form, budgetUsd: said.budgetUsd }, design, kb, prefs);

  const started = form.start !== null;
  const existing = form.start === "existing";
  const finish = existing ? copy.finishExisting : copy.finishNew;
  const jump = existing ? copy.jumpExisting : copy.jumpNew;
  const last = screen === RESULT || steps.indexOf(screen) === steps.length - 1;
  // The end can be reached as soon as there is a size to work with.
  const canJump = isAnswered("size", form) && !last;
  const question = (open: boolean, title: string, body: string) => (
    <Dialog
      open={open}
      onClose={keep}
      title={title}
      actions={
        <>
          <Button variant="primary" onClick={restart}>
            {copy.restartConfirm}
          </Button>
          <Button onClick={keep}>{copy.restartCancel}</Button>
        </>
      }
    >
      <p>{body}</p>
    </Dialog>
  );
  const over = (
    <>
      <Sheet
        open={listing}
        onClose={() => setListing(false)}
        title={copy.answers}
        footer={
          <div className="flex flex-wrap gap-2">
            {canJump && <Button onClick={() => open(RESULT)}>{jump}</Button>}
            <Button
              variant="quiet"
              onClick={() => {
                setListing(false);
                setAsking(true);
              }}
            >
              {copy.restart}
            </Button>
          </div>
        }
      >
        <Answers
          form={said}
          kb={kb}
          prefs={prefs}
          passed={steps.slice(0, furthest)}
          spend={spend}
          current={screen === RESULT ? null : screen}
          onGo={open}
        />
      </Sheet>
      {question(asking, copy.restartTitle, copy.restartBody)}
      {question(unsure, copy.resumeTitle, copy.resumeBody)}
    </>
  );
  const review = (
    <Button size="sm" icon={ListChecks} onClick={() => setListing(true)}>
      {copy.answers}
    </Button>
  );

  if (screen === RESULT) {
    const library = kb ? "ready" : error ? "failed" : "loading";
    const { title, fill } = endOf(outcome, said, library);
    const body = library === "failed" ? copy.loadFailedBody : setupCopy.result.noneBody;
    const stuck = library === "failed" || (outcome?.kind === "plans" && !outcome.plans.length);
    return (
      <Basin
        title={title}
        fill={fill}
        focus={moved}
        above={
          // While it is worked out there is nothing to go back over yet.
          <div className={clsx("relative z-[4] pt-4", !outcome && "invisible")}>{review}</div>
        }
      >
        <div
          key={title}
          className={clsx(
            "wl-arrive",
            fill === "full" ? "pt-36 max-md:pt-24" : "pt-20 max-md:pt-14",
          )}
        >
          {stuck ? (
            <div role="alert">
              <p className="max-w-[52ch] text-lg">{body}</p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                {library === "failed" || !kb ? (
                  <KbRetry variant="primary" />
                ) : (
                  blockers(said, kb).map((step) => (
                    <Button key={step} onClick={() => go(step)}>
                      {setupCopy.result.noneFix[step]}
                    </Button>
                  ))
                )}
              </div>
            </div>
          ) : !outcome || !kb ? (
            <p className="sr-only" role="status">
              {title}
            </p>
          ) : outcome.kind === "plans" ? (
            <Suggestions
              plans={outcome.plans}
              over={outcome.over}
              form={said}
              kb={kb}
              prefs={prefs}
              busy={!ready}
              onChange={(cheaper) => {
                setMoved(true);
                patch(cheaper);
              }}
            />
          ) : (
            <Checkup design={outcome.design} report={outcome.report} kb={kb} />
          )}
        </div>
        {over}
      </Basin>
    );
  }

  const next: ScreenId = last ? RESULT : steps[at + 1];
  const answered = isAnswered(screen, said);
  const marked = isMarked(screen, said);
  // One rule for every question: with an answer marked the way on is a strong "Continue". Without one it is
  // quieter, and the line beside it says what the plan assumes, or that it cannot go on without an answer.
  const unanswered = !answered && !marked;
  const skips = unanswered && !isRequired(screen, said);
  const assumed = skips && plannedWith(screen, said, kb, prefs, spend);
  const words = said.start === "existing" ? copy.checkup : copy.plan;
  const note = assumed ? words.skipped(assumed) : answered || unanswered ? null : words.marked;
  const blocked = missing && unanswered;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (focusRefused(event.currentTarget)) return;
    if (unanswered && !skips) setMissing(true);
    else open(next);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && keepsEnter(event.target)) event.preventDefault();
  };

  const Step = screen === "start" ? null : STEP[screen];
  const { title, intro } =
    screen === "plants" && form.bed === "walstad"
      ? setupCopy.plants.walstad
      : askedOf(screen, form.start);
  const total = questionsIn(said.start);
  // The shelf of tanks needs the whole width, and shows the tank already.
  const shelved = screen === "size" && form.sizeMode === "preset";
  return (
    <Basin
      title={title}
      fill={{ at, total }}
      focus={moved}
      above={
        <div className="relative z-[4]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
            {at > 0 && (
              <p
                role="progressbar"
                aria-label={copy.progress}
                aria-valuemin={1}
                aria-valuemax={total}
                aria-valuenow={at}
                aria-valuetext={copy.step(at, total)}
                className="mr-3 font-semibold"
              >
                {copy.step(at, total)}
              </p>
            )}
            {started && review}
            {canJump && (
              <Button
                size="sm"
                variant="quiet"
                busy={opening === RESULT}
                onClick={() => open(RESULT)}
                className="max-md:hidden"
              >
                {jump}
              </Button>
            )}
          </div>
          {/* On phones it comes after the answers, which have to be in sight. */}
          {intro && <p className="mt-3 max-w-[62ch] text-lg text-silt max-md:hidden">{intro}</p>}
        </div>
      }
    >
      {Step === null ? (
        <Start
          form={form}
          kb={kb}
          onChoose={(start) => {
            // A space on a shelf and suggestions to fill it only make sense for a plan.
            patch({ start, ...(start === "existing" ? { sizeMode: "preset" as const } : {}) });
            go("size");
          }}
        />
      ) : (
        <form
          onSubmit={submit}
          onKeyDown={onKeyDown}
          noValidate
          className="flex min-h-[calc(100svh-var(--bar-top)-var(--air))] flex-col"
        >
          <div
            className={clsx(
              "grid grow content-start gap-x-16 gap-y-12 pb-12 max-md:pb-8",
              !shelved && "lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] xl:gap-x-24",
            )}
          >
            <div
              key={screen}
              className={clsx(
                "wl-arrive min-w-0 space-y-10 max-md:space-y-8",
                PICTURED.includes(screen) ? "pt-20" : "pt-28",
                // Only the plants stand over their words there.
                screen === "plants" ? "max-md:pt-14" : "max-md:pt-25",
              )}
            >
              <Step form={form} patch={patch} design={design} kb={kb} prefs={prefs} />
              {(intro || note) && (
                <div className="max-w-[60ch] space-y-3 text-sm empty:hidden">
                  {intro && <p className="md:hidden">{intro}</p>}
                  {note && <p>{note}</p>}
                </div>
              )}
            </div>
            {!shelved && (
              <div className="min-w-0 lg:sticky lg:top-[calc(var(--bar-top)+5rem)] lg:self-start">
                <Aside
                  step={screen}
                  from={shelf}
                  form={form}
                  design={design}
                  kb={kb}
                  prefs={prefs}
                />
              </div>
            )}
          </div>
          <Footer>
            <div className="flex items-center gap-1.5 max-md:flex-wrap">
              {blocked && (
                <p
                  role="alert"
                  className="px-3 text-sm font-semibold text-pretty text-cardinal max-md:w-full max-md:pt-1 md:max-w-80 md:pr-3 md:pl-5"
                >
                  {setupCopy.size.needed}
                </p>
              )}
              <Button
                size="lg"
                variant="quiet"
                className="max-md:h-11 max-md:px-4"
                onClick={() => go(steps[at - 1] ?? "start")}
              >
                {copy.back}
              </Button>
              <Button
                type="submit"
                size="lg"
                variant={unanswered ? "secondary" : "primary"}
                busy={opening !== null}
                className="max-md:h-11 max-md:flex-1"
              >
                {last ? finish : skips ? copy.skip : copy.next}
              </Button>
            </div>
          </Footer>
        </form>
      )}
      {over}
    </Basin>
  );
}
