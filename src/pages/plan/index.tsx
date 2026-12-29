import { useMemo } from "react";
import { common } from "../../copy/common";
import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import { budget } from "../../domain/budget";
import { defaultDesign } from "../../domain/defaults";
import { animalsInside } from "../../domain/readings";
import { schedule } from "../../domain/schedule";
import { useApp, usePrefs } from "../../domain/store";
import type { TankDesign } from "../../domain/types";
import { Band, KbGate, Page } from "../../ui";
import { usePlannedTank } from "../stock/shared/usePlannedTank";
import { BudgetSentence, CostsDetail, CostsFigure } from "./CostsSection";
import { EquipmentSection } from "./EquipmentSection";
import { ForecastSection } from "./ForecastSection";
import { GroundSection } from "./GroundSection";
import { JobsSection } from "./JobsSection";
import { isGround, tankIssues } from "./logic/conflicts";
import { nextSteps } from "./logic/next";
import { checkEquipment, costsOf } from "./logic/sizing";
import { readings } from "./logic/water";
import { NextSteps, TankState } from "./Overview";
import { PlantsSection } from "./PlantsSection";
import { PrintSheet } from "./PrintSheet";
import { SectionNav } from "./SectionNav";
import { toDoCount } from "./shared/count";
import { useDive } from "./shared/dive";
import { useNow } from "./shared/useNow";
import { Stand } from "./Stand";
import { WaterSection } from "./WaterSection";

const SAMPLE = defaultDesign().name;
/** The sample tank still, though something in it was changed: nobody has said when it was filled, or tested its water. */
const isSample = ({ name, startedAt, tests }: TankDesign): boolean =>
  name === SAMPLE && !startedAt && !tests.length;

/** From the room into the water, through the tank bottom and out into the room under the stand. */
function Plan({ kb }: { kb: Kb }) {
  const design = usePlannedTank(kb);
  const prefs = usePrefs();
  const own = useApp((s) => s.hasOwnTank) && !isSample(design);
  const now = useNow();
  const rows = useMemo(() => readings(design, kb, prefs), [design, kb, prefs]);
  const checks = useMemo(() => checkEquipment(design, kb, prefs), [design, kb, prefs]);
  const tasks = useMemo(() => schedule(design, kb, { now, prefs }), [design, kb, now, prefs]);
  const issues = useMemo(() => tankIssues(design, kb, prefs), [design, kb, prefs]);
  const ground = useMemo(() => issues.filter(isGround), [issues]);
  const costs = useMemo(
    () => budget(design, kb, { ...costsOf(design), prefs }),
    [design, kb, prefs],
  );
  // A plan holds no water yet, and the sample tank is nobody's to look after.
  const due = own && design.status !== "planning" ? tasks : null;
  const steps = useMemo(() => {
    const buying =
      own && design.status === "planning"
        ? {
            price: costs.beforeAnimals,
            tank: costs.oneOff.some((l) => l.id === "tank" && !l.owned),
          }
        : null;
    const { setup } = costs;
    return nextSteps(design, { issues, rows, checks, tasks: due, setup, buying }, now);
  }, [design, own, issues, rows, checks, due, costs, now]);
  const count = toDoCount(steps, due);
  useDive();

  return (
    <>
      <div className="flex grow flex-col print:hidden">
        <SectionNav />
        <Page
          title={planCopy.overview.toDo(count)}
          name={common.pages.plan.title}
          spokenTitle={planCopy.overview.toDoSpoken(count)}
          above={<TankState design={design} own={own} />}
          // The plants stand on the tank bottom, which begins right under them.
          className="pb-0!"
          after={
            <>
              <Band kind="bed" className="plan-ground pt-6! pb-24!">
                <GroundSection design={design} kb={kb} prefs={prefs} issues={ground} />
              </Band>
              <Stand stand={design.scene.stand}>
                <CostsFigure design={design} costs={costs} />
                <BudgetSentence design={design} />
              </Stand>
              <Band kind="air" className="plan-floor">
                <div className="space-y-24 max-md:space-y-18">
                  <CostsDetail design={design} kb={kb} costs={costs} />
                  <JobsSection design={design} tasks={tasks} own={own} />
                </div>
              </Band>
            </>
          }
        >
          <div className="space-y-24 max-md:space-y-18">
            <NextSteps steps={steps} tasks={due} design={design} kb={kb} prefs={prefs} />
            <WaterSection
              design={design}
              kb={kb}
              prefs={prefs}
              rows={rows}
              told={steps[0]?.detail}
            />
            {/* What is being tried belongs to one tank, and so does the way it is started. */}
            <ForecastSection
              key={`${design.id}:${design.status}:${animalsInside(design)}`}
              design={design}
              kb={kb}
              prefs={prefs}
            />
            <EquipmentSection design={design} kb={kb} prefs={prefs} checks={checks} />
            <PlantsSection design={design} kb={kb} prefs={prefs} />
          </div>
        </Page>
      </div>
      <PrintSheet
        design={design}
        own={own}
        kb={kb}
        prefs={prefs}
        rows={rows}
        checks={checks}
        costs={costs}
        tasks={tasks}
      />
    </>
  );
}

export default function PlanPage() {
  return (
    <KbGate page={{ title: common.pages.plan.title }} loading={planCopy.loading}>
      {(kb) => <Plan kb={kb} />}
    </KbGate>
  );
}
