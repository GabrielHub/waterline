import clsx from "clsx";
import { Check, CircleHelp } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { common } from "../../../copy/common";
import { setupCopy } from "../../../copy/setup";
import type { Kb } from "../../../data";
import type { Issue, TankDesign } from "../../../domain/types";
import {
  Button,
  Cutaway,
  Disclosure,
  IssueList,
  LevelMark,
  SEVERITY,
  TONE_TEXT,
  useIsPhone,
} from "../../../ui";
import type { Report } from "../report";
import { Lines } from "./Lines";
import { SaveDialog } from "./SaveDialog";

const copy = setupCopy.report;

/** What to do about the finding that floats in the surface, and why. */
function Main({ issue }: { issue: Issue }) {
  const { icon: Icon, tone } = SEVERITY[issue.severity];
  return (
    <section>
      <p className="flex items-center gap-2.5 font-semibold">
        <Icon className={clsx("size-5.5 shrink-0", TONE_TEXT[tone])} aria-hidden />
        {common.issues.severity[issue.severity]}
      </p>
      {issue.fix && (
        <>
          <h2 className="sr-only">{copy.toDo}</h2>
          <p className="title mt-4 max-w-[34em] text-xl leading-9 text-pretty max-md:text-lg max-md:leading-7.5">
            {issue.fix}
          </p>
        </>
      )}
      <p className="mt-4 max-w-[62ch]">{issue.detail}</p>
    </section>
  );
}

/** What the tank asks for each week, under the drawing. */
function Weekly({ report }: { report: Report }) {
  const { stocking, waterChange, minutesPerWeek } = report;
  const rows = [
    {
      id: "water",
      label: copy.water,
      value: copy.waterValue(waterChange.percent, waterChange.volume, waterChange.everyDays),
    },
    { id: "time", label: copy.time, value: copy.timeValue(minutesPerWeek) },
  ];
  return (
    <dl className="mt-5 grid gap-x-10 gap-y-4 sm:grid-cols-[auto_minmax(0,1fr)] lg:max-xl:grid-cols-1">
      <div className="sm:row-span-2 lg:max-xl:row-span-1">
        <dt className="text-sm">{copy.full}</dt>
        <dd>
          <LevelMark percent={stocking.percent} band={stocking.band} className="flex-wrap" />
        </dd>
      </div>
      {rows.map(({ id, label, value }) => (
        <div key={id} className="sm:col-start-2 lg:max-xl:col-start-1">
          <dt className="text-sm">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A part of the report with a name of its own. */
const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-4 text-xl">{title}</h2>
    {children}
  </section>
);

interface CheckupProps {
  design: TankDesign;
  report: Report;
  kb: Kb;
}

/** The health report of a tank that exists: the main finding is the title of the page, the rest follows by weight. */
export function Checkup({ design, report, kb }: CheckupProps) {
  const phone = useIsPhone();
  const [lit, setLit] = useState<readonly string[]>([]);
  /** The page that the saved tank opens on, once saving was asked for. */
  const [to, setTo] = useState<string | null>(null);
  const { main, more, notes, good, unknown } = report;
  const empty = !design.livestock.length;
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div>
          {main ? (
            <Main issue={main} />
          ) : (
            <p className="max-w-[52ch] text-lg">{empty ? copy.emptyBody : copy.fineBody}</p>
          )}
          <div className="mt-7 flex flex-wrap gap-2.5">
            {main && (
              <Button
                size="lg"
                variant="primary"
                // Steps for bad water are on the Plan page. Whatever else is wrong has its button on the Stock page.
                onClick={() => setTo(main.topic === "cycle" ? "/plan#water" : "/stock#fix")}
              >
                {copy.fixFirst}
              </Button>
            )}
            <Button size="lg" variant={main ? "secondary" : "primary"} onClick={() => setTo("/")}>
              {copy.open}
            </Button>
          </div>
        </div>
        <div className="lg:row-span-2">
          <Cutaway
            design={design}
            kb={kb}
            maxHeight={phone ? 230 : 440}
            highlight={lit.length ? lit : null}
            // The findings beside it say so.
            needsNote={false}
          />
          <Weekly report={report} />
        </div>
        {more.length > 0 && (
          <Part title={copy.more}>
            <IssueList issues={more} onHighlight={setLit} />
          </Part>
        )}
        {good.length > 0 && (
          <Part title={copy.good}>
            <Lines
              lines={good}
              icon={<Check className="mt-0.5 size-5 shrink-0 text-fern" aria-hidden />}
            />
          </Part>
        )}
        {unknown.length > 0 && (
          <Part title={copy.unknown}>
            <Lines
              lines={unknown}
              icon={<CircleHelp className="mt-0.5 size-5 shrink-0" aria-hidden />}
            />
          </Part>
        )}
        {notes.length > 0 && (
          <Disclosure look="heading" summary={copy.notes(notes.length)} className="lg:col-span-2">
            <IssueList
              issues={notes}
              onHighlight={setLit}
              className="grid gap-x-16 gap-y-8 space-y-0! pt-3 lg:grid-cols-2"
            />
          </Disclosure>
        )}
      </div>
      <SaveDialog
        design={to === null ? null : design}
        to={to ?? undefined}
        onClose={() => setTo(null)}
      />
    </>
  );
}
