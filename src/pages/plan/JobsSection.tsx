import { CalendarPlus } from "lucide-react";
import { common } from "../../copy/common";
import { planCopy } from "../../copy/plan";
import { useKb } from "../../data";
import type { Kb } from "../../data";
import { calendarFile } from "../../domain/calendar";
import { scheduleSummary } from "../../domain/schedule";
import type { Task } from "../../domain/schedule";
import { useApp } from "../../domain/store";
import type { Preferences, TankDesign } from "../../domain/types";
import { Button, DeviceFigure, Disclosure, TextLink, toast } from "../../ui";
import { libraryPath } from "../library/lib/paths";
import { toolFor } from "./logic/devices";
import { groupOf, rhythmOf } from "./logic/jobs";
import type { JobGroup } from "./logic/jobs";
import { DoneButtons } from "./shared/DoneButtons";
import { Section, Status } from "./shared/Section";
import { NumberPhrase } from "./shared/NumberPhrase";

const copy = planCopy.jobs;
const GUIDES = ["articles"] as const;
const ORDER: readonly JobGroup[] = ["due", "soon", "once", "regular", "done"];

/** The jobs as a file for the calendar of a phone or computer, which can remind where a page cannot. */
function saveCalendar(design: TankDesign, kb: Kb, prefs: Preferences): void {
  const name = `${fileName(design.name)}.ics`;
  const text = calendarFile(design, kb, prefs, new Date());
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
  toast({ text: copy.calendarSaved(name), tone: "fern" });
}

const fileName = (name: string): string =>
  name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "tank";

/** The guides that explain a job step by step. Nothing else on this page needs them, so they come later than the rest. */
function Guides({ ids }: { ids: readonly string[] }) {
  const kb = useKb(GUIDES);
  const guides = ids.flatMap((id) => kb?.articlesById.get(id) ?? []);
  return (
    guides.length > 0 && (
      <ul className="mt-1">
        {guides.map(({ id, title }) => (
          <li key={id}>
            <TextLink to={libraryPath("articles", id)} className="inline-block max-md:py-2">
              {title}
            </TextLink>
          </li>
        ))}
      </ul>
    )
  );
}

/** What a job is for. */
function Why({ task, className }: { task: Task; className: string }) {
  return (
    <div className={`max-w-[62ch] ${className}`}>
      <p>{task.why}</p>
      {task.guides && <Guides ids={task.guides} />}
    </div>
  );
}

/** One job, with what it is done with. */
function TaskRow({
  task,
  design,
  group,
  dated,
}: {
  task: Task;
  design: TankDesign;
  group: JobGroup;
  dated: boolean;
}) {
  const { dueIn } = task;
  return (
    <li className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-7 max-md:grid-cols-[min(3.5rem,15vw)_minmax(0,1fr)] max-md:gap-x-4">
      <DeviceFigure id={toolFor(task.id, design)} className="mx-auto max-h-24 max-md:max-h-16" />
      <div className="flex min-w-0 items-start justify-between gap-x-8 gap-y-3 max-sm:flex-col">
        {group === "due" ? (
          <div className="min-w-0">
            <h4 className="text-lg">{task.title}</h4>
            <p className="mt-0.5 text-silt">{rhythmOf(task)}</p>
            <Why task={task} className="mt-1.5" />
          </div>
        ) : (
          // Read once, and then only looked up.
          <Disclosure
            look="heading"
            className="-mt-1 min-w-0"
            summary={
              <>
                <h4>{task.title}</h4>
                <span className="block font-sans text-base font-normal tracking-normal text-silt">
                  {rhythmOf(task)}
                </span>
              </>
            }
          >
            <Why task={task} className="pl-5.5" />
          </Disclosure>
        )}
        {dated && group !== "done" && (
          <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 max-sm:flex-row-reverse">
            {dueIn !== null &&
              (task.overdue ? (
                <Status health="warn">{copy.dueIn(dueIn)}</Status>
              ) : (
                <span className="text-silt">{copy.dueIn(dueIn)}</span>
              ))}
            <DoneButtons task={task} />
          </div>
        )}
      </div>
    </li>
  );
}

interface JobsSectionProps {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  tasks: readonly Task[];
  /** False for the sample tank, which nobody looks after. */
  own: boolean;
}

/** The regular work, with a button to record each job as done. */
export function JobsSection({ design, kb, prefs, tasks, own }: JobsSectionProps) {
  const update = useApp((s) => s.update);
  const planning = design.status === "planning";
  const dated = own && !planning;
  const { minutesPerWeek, goalMinutes, fits } = scheduleSummary(design, [...tasks]);
  const groups = new Map<JobGroup, Task[]>();
  for (const task of tasks) {
    const group = groupOf(task, dated);
    groups.set(group, [...(groups.get(group) ?? []), task]);
  }
  return (
    <Section
      id="jobs"
      headline={copy.headline(Math.round(minutesPerWeek))}
      health={fits ? "good" : "note"}
      detail={
        <p className="text-silt">
          {!fits && `${copy.over(Math.round(minutesPerWeek - goalMinutes))} `}
          {!own ? (
            <>
              <TextLink to="/setup">{common.shell.setUp}</TextLink> {copy.sampleNote}
            </>
          ) : (
            planning && copy.planningNote
          )}
        </p>
      }
      aside={
        <div className="w-full max-w-xl space-y-5">
          <div
            role="group"
            aria-label={copy.time}
            className="title sentence text-xl max-md:text-lg"
          >
            {copy.sentence.have}{" "}
            <NumberPhrase
              label={copy.time}
              unit="min"
              value={design.goals.minutesPerWeek}
              min={0}
              max={2000}
              step={5}
              onChange={(minutes) =>
                update((d) => ({ goals: { ...d.goals, minutesPerWeek: minutes } }))
              }
            >
              {copy.minutes(design.goals.minutesPerWeek)}
            </NumberPhrase>{" "}
            {copy.sentence.week}
          </div>
          {dated && tasks.some((task) => task.due !== null) && (
            <div>
              <Button icon={CalendarPlus} onClick={() => saveCalendar(design, kb, prefs)}>
                {copy.calendar}
              </Button>
              <p className="mt-2 max-w-[46ch] text-sm text-silt">{copy.calendarNote}</p>
            </div>
          )}
        </div>
      }
    >
      <div className="mt-12 space-y-14">
        {ORDER.map((group) => {
          const list = groups.get(group);
          if (!list) return null;
          const rows = (
            <ul
              className={
                dated ? "space-y-8 lg:pt-0.5" : "grid gap-x-14 gap-y-9 lg:pt-0.5 xl:grid-cols-2"
              }
            >
              {list.map((task) => (
                <TaskRow key={task.id} task={task} design={design} group={group} dated={dated} />
              ))}
            </ul>
          );
          // They begin weeks after the shopping and the filling, which come first.
          if (planning && own && group === "regular")
            return (
              <Disclosure
                key={group}
                look="heading"
                lazy
                summary={
                  <>
                    <h3 className="text-xl">{copy.groups.regular}</h3>
                    <span className="block font-sans text-base font-normal tracking-normal text-silt">
                      {copy.count(list.length)}
                    </span>
                  </>
                }
              >
                <div className="pt-3">{rows}</div>
              </Disclosure>
            );
          return (
            <section
              key={group}
              className="grid gap-x-16 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,4fr)]"
            >
              <h3 className="text-xl">{copy.groups[group]}</h3>
              {rows}
            </section>
          );
        })}
      </div>
    </Section>
  );
}
