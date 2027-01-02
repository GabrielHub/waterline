import { useMemo, useState } from "react";
import { common } from "../../copy/common";
import { planCopy } from "../../copy/plan";
import { FACTS, useKb } from "../../data";
import type { Kb } from "../../data";
import { budget } from "../../domain/budget";
import { defaultDesign } from "../../domain/defaults";
import { animalsInside } from "../../domain/readings";
import { schedule } from "../../domain/schedule";
import { shoppingList } from "../../domain/shopping";
import { useApp, usePrefs } from "../../domain/store";
import { sortIssues } from "../../domain/toFix";
import type { TankDesign } from "../../domain/types";
import { Band, KbGate, Page } from "../../ui";
import { usePlannedTank } from "../stock/shared/usePlannedTank";
import { BudgetSentence, CostsDetail, CostsFigure } from "./CostsSection";
import { DiarySection } from "./DiarySection";
import { EquipmentSection } from "./EquipmentSection";
import { ForecastSection } from "./ForecastSection";
import { GroundSection } from "./GroundSection";
import { JobsSection } from "./JobsSection";
import { isGround, tankIssues } from "./logic/conflicts";
import { dueJobs } from "./logic/jobs";
import { nextSteps } from "./logic/next";
import { toStart } from "./logic/shopping";
import { checkEquipment, costsOf } from "./logic/sizing";
import { readings } from "./logic/water";
import { NextSteps, TankState } from "./Overview";
import { PlantsSection } from "./PlantsSection";
import { PrintSheet } from "./PrintSheet";
import { SectionNav } from "./SectionNav";
import { ShoppingFolded, ShoppingSection } from "./ShoppingSection";
import { useDive } from "./shared/dive";
import { useNow } from "./shared/useNow";
import { usePrinting } from "./shared/usePrinting";
import { Stand } from "./Stand";
import { WaterSection } from "./WaterSection";

const SAMPLE = defaultDesign().name;
/**
 * The sample tank still, though something in it was changed: nobody has said when it was filled, tested its water or
 * written about it.
 */
const isSample = ({ name, startedAt, tests, diary }: TankDesign): boolean =>
  name === SAMPLE && !startedAt && !tests.length && !diary?.length;

/**
 * The shop’s own products come later than the rest, and the list stands without them until then. Whom a bottle or a hide
 * may harm stands partly in its notes, which come last. Until then the list leaves out what they could be about.
 */
const SHOP = [...FACTS, "products"] as const;
const SHOP_NOTES = [...SHOP, "products-texts"] as const;

/**
 * What was ticked since this tank was opened. In a tank that holds water it would leave the list at once: the next row
 * would jump under the thumb, and a slip could not be taken back.
 */
function useTicked({ id, costs }: TankDesign): ReadonlySet<string> {
  const owned = costs?.owned;
  const [before, setBefore] = useState({ id, owned });
  if (before.id !== id) setBefore({ id, owned });
  return useMemo(
    () => new Set(owned?.filter((item) => !before.owned?.includes(item))),
    [owned, before],
  );
}

/** From the room into the water, through the tank bottom and out into the room under the stand. */
function Plan({ kb }: { kb: Kb }) {
  const design = usePlannedTank(kb);
  const prefs = usePrefs();
  const own = useApp((s) => s.hasOwnTank) && !isSample(design);
  const now = useNow();
  const rows = useMemo(() => readings(design, kb, prefs), [design, kb, prefs]);
  const checks = useMemo(() => checkEquipment(design, kb, prefs), [design, kb, prefs]);
  const tasks = useMemo(() => schedule(design, kb, { now, prefs }), [design, kb, now, prefs]);
  const fix = useMemo(
    () => sortIssues(tankIssues(design, kb, prefs), design.watching),
    [design, kb, prefs],
  );
  const ground = useMemo(() => [...fix.items, ...fix.notes].filter(isGround), [fix]);
  const unread = useKb(SHOP);
  const shop = useKb(SHOP_NOTES) ?? unread;
  const ticked = useTicked(design);
  const list = useMemo(
    () => shoppingList(design, shop ?? kb, prefs, ticked),
    [design, shop, kb, prefs, ticked],
  );
  const planning = design.status === "planning";
  const costs = useMemo(
    () => budget(design, kb, { ...costsOf(design), prefs, kits: planning }),
    [design, kb, prefs, planning],
  );
  // A plan holds no water yet, and the sample tank is nobody's to look after.
  const due = own && !planning ? tasks : null;
  const steps = useMemo(() => {
    const buying =
      own && planning
        ? {
            price: toStart(list),
            tank: costs.oneOff.some((l) => (l.id === "tank" || l.id === "kit") && !l.owned),
          }
        : null;
    const { setup } = costs;
    return nextSteps(
      design,
      { issues: fix.items, rows, checks, inUse: own && !planning, setup, buying },
      now,
    );
  }, [design, own, planning, fix, rows, checks, costs, list, now]);
  const count = steps.length + (due ? dueJobs(due).length : 0);
  const [paper, printList] = usePrinting();
  const shopping = { list, kb, products: shop?.productsById, onPrint: printList };
  useDive();

  return (
    <>
      <div className="flex grow flex-col print:hidden">
        <SectionNav planning={planning} />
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
                <CostsFigure costs={costs} />
                <BudgetSentence design={design} />
              </Stand>
              <Band kind="air" className="plan-floor">
                <div className="space-y-24 max-md:space-y-18">
                  <CostsDetail design={design} kb={kb} costs={costs}>
                    {!planning && <ShoppingFolded id={design.id} {...shopping} />}
                  </CostsDetail>
                  <JobsSection design={design} kb={kb} prefs={prefs} tasks={tasks} own={own} />
                  <DiarySection key={design.id} design={design} prefs={prefs} />
                </div>
              </Band>
            </>
          }
        >
          <div className="space-y-24 max-md:space-y-18">
            <NextSteps steps={steps} tasks={due} design={design} kb={kb} prefs={prefs} />
            {planning && <ShoppingSection design={design} costs={costs} {...shopping} />}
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
        paper={paper}
        fixes={steps.filter((step) => step.health !== "note")}
        watched={fix.notes.filter(({ id }) => fix.watched.has(id))}
        list={list}
        products={shop?.productsById}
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
