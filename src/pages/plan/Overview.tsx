import { Check } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { common } from "../../copy/common";
import { planCopy } from "../../copy/plan";
import { SCHEDULE_COPY } from "../../copy/schedule";
import type { Kb } from "../../data";
import { animalsInside } from "../../domain/readings";
import type { Task } from "../../domain/schedule";
import { stageText } from "../../domain/stage";
import { useApp } from "../../domain/store";
import type { Preferences, TankDesign } from "../../domain/types";
import {
  Button,
  ButtonLink,
  Disclosure,
  Field,
  MenuItem,
  Phrase,
  TextInput,
  TextLink,
} from "../../ui";
import { applyWithUndo } from "../stock/shared/undo";
import { dueJobs, nextJob, todayText } from "./logic/jobs";
import { fixFor } from "./logic/next";
import type { NextStep } from "./logic/next";
import { linkTo } from "./logic/places";
import { dayOf, FIRST_DAY, fmtDay, fromDay } from "./shared/dates";
import { DoneButtons } from "./shared/DoneButtons";
import { HealthMark, WithMark } from "./shared/Section";

const copy = planCopy.overview;
const ask = SCHEDULE_COPY.stage;
/** Steps after the first that show without being asked for. */
const SHOWN = 3;
type Stage = TankDesign["status"];
const STAGES = Object.keys(copy.statuses) as Stage[];

/** Saves whole dates only, and keeps what is typed until then to itself. */
function FilledOn({ startedAt, label }: Pick<TankDesign, "startedAt"> & { label: string }) {
  const update = useApp((s) => s.update);
  const [typed, setTyped] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  return (
    <Field label={label} error={left && typed !== null ? planCopy.water.form.future : undefined}>
      {(control) => (
        <TextInput
          {...control}
          type="date"
          min={FIRST_DAY}
          max={dayOf(new Date().toISOString())}
          value={typed ?? (startedAt ? dayOf(startedAt) : "")}
          onChange={(event) => {
            const at = fromDay(event.target.value);
            setLeft(false);
            setTyped(at ? null : event.target.value);
            if (at) update({ startedAt: at });
          }}
          onBlur={() => setLeft(true)}
        />
      )}
    </Field>
  );
}

/** The row that was pressed is gone, and the keyboard goes on from here. */
const focusFirst = (panel: HTMLElement | null) => panel?.querySelector("button")?.focus();

/** The stage of the tank and then, for one that holds water, since when. Nobody's day is guessed. */
function StagePanel({
  status,
  startedAt,
  close,
}: Pick<TankDesign, "status" | "startedAt"> & { close: () => void }) {
  const update = useApp((s) => s.update);
  const [asking, setAsking] = useState(false);
  const question = useId();
  if (asking)
    return (
      <div role="group" aria-labelledby={question} ref={focusFirst}>
        <p id={question} className="title px-3.5 pt-3 pb-1.5 text-lg">
          {ask.ask}
        </p>
        <ul>
          <MenuItem
            icon={Check}
            chosen={false}
            onClick={() => {
              update({ startedAt: new Date().toISOString() });
              close();
            }}
          >
            {ask.today}
          </MenuItem>
          <MenuItem icon={Check} chosen={false} onClick={close}>
            {ask.unsure}
          </MenuItem>
        </ul>
        <div className="px-3.5 pt-1.5 pb-3.5">
          <FilledOn startedAt={startedAt} label={ask.pick} />
        </div>
      </div>
    );
  return (
    <ul>
      {STAGES.map((stage) => (
        <MenuItem
          key={stage}
          icon={Check}
          chosen={stage === status}
          onClick={() => {
            const day = stage === "planning" ? null : startedAt;
            update({ status: stage, startedAt: day });
            if (stage === "planning" || day) close();
            else setAsking(true);
          }}
        >
          {copy.statuses[stage]}
        </MenuItem>
      ))}
    </ul>
  );
}

/** What the tank is and how far along, as a sentence whose parts can be changed. */
export function TankState({ design, own }: { design: TankDesign; own: boolean }) {
  const { status, startedAt } = design;
  const { sentence } = copy;
  const now = copy.statusesNow[status];
  const inside = animalsInside(design);
  const filled = (words: string) => (
    <Phrase
      label={startedAt ? copy.changeDay(words) : words}
      className="w-64 p-5"
      panel={() => <FilledOn startedAt={startedAt} label={copy.started} />}
    >
      {words}
    </Phrase>
  );
  return (
    <div className="max-w-[46rem]">
      <div role="group" aria-label={copy.status} className="title sentence text-xl max-md:text-lg">
        {own ? sentence.own : sentence.sample}{" "}
        <Phrase
          label={copy.changeStatus(now)}
          className="w-64 p-1.5"
          panel={(close) => <StagePanel status={status} startedAt={startedAt} close={close} />}
        >
          {now}
        </Phrase>
        {startedAt && (
          <>
            , {sentence.filled} {filled(fmtDay(startedAt).replaceAll(" ", "\u00a0"))}
          </>
        )}
        .
        {own && !startedAt && status !== "planning" && (
          <>
            {" "}
            {sentence.youCan} {filled(sentence.addDay)}.
          </>
        )}
      </div>
      <p className="mt-1.5 text-silt">
        {own ? (
          <>
            {stageText(design)} <TextLink to="/stock">{copy.editTank}</TextLink>
          </>
        ) : (
          <>
            {copy.sample} <TextLink to="/setup">{common.shell.setUp}</TextLink> {copy.sampleOwn}
          </>
        )}
      </p>
      {status === "cycling" && inside !== "no" && (
        <p className="mt-1.5 max-w-[58ch]">
          {inside === "yes" ? copy.cyclingAnimalsIn : copy.cyclingAnimals}{" "}
          <TextLink to="/library/articles/fish-in-cycling">{copy.cyclingGuide}</TextLink>
        </p>
      )}
    </div>
  );
}

function OtherSteps({ steps }: { steps: readonly NextStep[] }) {
  return (
    <ul>
      {steps.map((step) => (
        <li key={step.id}>
          <Disclosure
            summary={
              <span className="flex items-start gap-2.5 text-base leading-6 font-medium text-ink">
                <HealthMark health={step.health} className="mt-0.75 size-4.5" />
                <span className="min-w-0">{step.title}</span>
              </span>
            }
          >
            <p className="max-w-[54ch] pb-2 pl-10.5 text-silt">
              {step.detail}{" "}
              <TextLink
                to={linkTo(step.place)}
                preventScrollReset
                className="inline-block max-w-full"
              >
                {copy.links[step.place]}
              </TextLink>
            </p>
          </Disclosure>
        </li>
      ))}
    </ul>
  );
}

/** So many jobs show without being asked for. The first day of a tank has more. */
const JOBS = 5;

/** The jobs of the day, each with the button that finishes it. */
function DueJobs({ tasks, onDone }: { tasks: readonly Task[]; onDone: () => void }) {
  const row = (task: Task) => (
    <li key={task.id} className="flex items-center justify-between gap-x-3 py-1.5">
      <span className="min-w-0">
        <span className="title block text-lg max-md:text-base">{task.title}</span>
        <span className="flex items-center gap-1.5 text-sm text-silt empty:hidden">
          {task.overdue && <HealthMark health="warn" className="size-4" />}
          {todayText(task)}
        </span>
      </span>
      <DoneButtons task={task} onDone={onDone} />
    </li>
  );
  const more = tasks.slice(JOBS);
  return (
    <>
      <ul className="max-w-xl">{tasks.slice(0, JOBS).map(row)}</ul>
      {more.length > 0 && (
        <Disclosure summary={copy.more(more.length)}>
          <ul className="max-w-xl">{more.map(row)}</ul>
        </Disclosure>
      )}
      <TextLink to={linkTo("jobs")} preventScrollReset className="mt-2 inline-block max-md:py-2">
        {planCopy.jobs.all}
      </TextLink>
    </>
  );
}

/** One thing to do, as large as a verdict and with the button that does it. */
function FirstStep({
  step,
  design,
  kb,
  prefs,
  onDone,
}: Pick<NextStepsProps, "design" | "kb" | "prefs"> & { step: NextStep; onDone: () => void }) {
  const fix = useMemo(() => fixFor(step, design, kb, prefs), [step, design, kb, prefs]);
  return (
    <>
      <p className="mt-3 max-w-[54ch] text-lg max-md:text-base">
        {(fix && step.issue?.detail) || step.detail}
      </p>
      {fix ? (
        <Button
          variant="primary"
          size="lg"
          className="mt-6 max-md:mt-5"
          onClick={() => {
            applyWithUndo(fix.patch, fix.done);
            onDone();
          }}
        >
          {fix.label}
        </Button>
      ) : (
        <ButtonLink
          variant="primary"
          size="lg"
          to={linkTo(step.place)}
          preventScrollReset
          className="mt-6 max-md:mt-5"
        >
          {copy.links[step.place]}
        </ButtonLink>
      )}
    </>
  );
}

interface NextStepsProps {
  steps: readonly NextStep[];
  /** Null for a tank that nobody looks after yet. */
  tasks: readonly Task[] | null;
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
}

/**
 * What to do next. The jobs of the day come first, since they are what brings a keeper back, and only danger stands
 * before them. Without any, the first step is as large as a verdict. The rest is a short list.
 */
export function NextSteps({ steps, tasks, design, kb, prefs }: NextStepsProps) {
  const due = tasks ? dueJobs(tasks) : [];
  const jobsLead = due.length > 0 && steps[0]?.health !== "stop";
  const first = jobsLead ? undefined : steps[0];
  const others = first ? steps.slice(1) : steps;
  const more = others.slice(SHOWN);
  const heading = useRef<HTMLHeadingElement>(null);
  const jobs = useRef<HTMLDivElement>(null);
  const next = !first && !jobsLead && tasks ? nextJob(tasks) : undefined;
  /** The button that was pressed is gone, and the next thing to do stands in its place. */
  const goOn = (job = false) =>
    requestAnimationFrame(() => {
      const button = job ? jobs.current?.querySelector("button") : null;
      (button ?? heading.current)?.focus({ preventScroll: true });
    });
  const dueList = (
    <div ref={jobs}>
      <DueJobs tasks={due} onDone={() => goOn(true)} />
    </div>
  );
  return (
    <section
      aria-label={copy.title}
      // So close to the surface the water is too bright for quiet words.
      className="grid items-start gap-x-16 gap-y-8 [--silt:var(--ink)] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"
    >
      <div key={jobsLead ? "jobs" : first?.id} className="wl-arrive">
        <h2
          ref={heading}
          tabIndex={-1}
          className="max-w-[24ch] text-3xl tracking-[-0.025em] outline-none max-md:text-2xl"
        >
          {jobsLead ? (
            copy.due(due.length)
          ) : first ? (
            <WithMark health={first.health}>{first.title}</WithMark>
          ) : (
            copy.nothing
          )}
        </h2>
        {jobsLead && <div className="mt-3">{dueList}</div>}
        {first && (
          <FirstStep step={first} design={design} kb={kb} prefs={prefs} onDone={() => goOn()} />
        )}
        {next && (
          <p className="mt-3 max-w-[54ch] text-lg max-md:text-base">
            {copy.nextJob(next.title, planCopy.jobs.dueIn(next.dueIn ?? 0))}
          </p>
        )}
      </div>
      {((due.length > 0 && !jobsLead) || others.length > 0) && (
        // Below the glitter of the surface.
        <div className="space-y-6 lg:pt-5">
          {due.length > 0 && !jobsLead && (
            <div>
              <h3 className="mb-1.5 text-xl max-md:text-lg">{copy.due(due.length)}</h3>
              {dueList}
            </div>
          )}
          {others.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-xl max-md:text-lg">{copy.others}</h3>
              <OtherSteps steps={others.slice(0, SHOWN)} />
              {more.length > 0 && (
                <Disclosure summary={copy.more(more.length)}>
                  <OtherSteps steps={more} />
                </Disclosure>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
