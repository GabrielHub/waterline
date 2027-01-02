import { library } from "../../../copy/library";
import type { Equipment, Kb } from "../../../data";
import { averageRoomC, unitPrice } from "../../../domain/budget";
import { grossLitres } from "../../../domain/geometry";
import { useDesign, usePrefs } from "../../../domain/store";
import { fmtRange, fmtTemp, fmtVolume } from "../../../domain/units";
import { DeviceFigure, markOf, TextLink, useCarried } from "../../../ui";
import { deviceKey } from "../lib/devices";
import { guidesForEquipment, useGuides } from "../lib/guides";
import { libraryPath } from "../lib/paths";
import { pricePerKwh, runningCost } from "../lib/running";
import { moneyRange } from "../lib/text";
import { Answer, AnswerDetail } from "../parts/Answer";
import { DetailFrame } from "../parts/DetailFrame";
import { Fact, Facts } from "../parts/Facts";
import { DetailFoot } from "../parts/Foot";
import { READING } from "../parts/Prose";
import { Chapter } from "../parts/Section";
import { SoldAs } from "../parts/SoldAs";

const copy = library.equipment;

export function EquipmentPage({ kb, item: e }: { kb: Kb; item: Equipment }) {
  const prefs = usePrefs();
  const guides = useGuides(guidesForEquipment, e);
  const picture = useCarried<HTMLDivElement>(deviceKey(e));
  return (
    <DetailFrame
      kind="equipment"
      title={e.name}
      subtitle={<p className="text-silt">{copy.categories[e.category]}</p>}
      doubt={e.confidence === "low" ? copy.lowConfidence : null}
      answer={<EquipmentAnswer kb={kb} item={e} />}
      after={
        <DetailFoot
          guides={guides}
          more={{
            to: `${libraryPath("equipment")}?category=${e.category}`,
            label: library.animal.more(copy.categories[e.category]),
          }}
          sources={e.sources}
          confidence={e.confidence}
        />
      }
    >
      <div className="grid gap-x-16 gap-y-10 pt-24 max-md:pt-18 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <AnswerDetail>
            <EquipmentDetail kb={kb} item={e} />
          </AnswerDetail>
          <p className="title max-w-[26em] text-2xl font-normal max-md:text-xl">{e.summary}</p>
        </div>
        <div ref={picture} className="max-lg:order-first">
          <DeviceFigure id={e.id} className="mx-auto max-h-100 w-auto max-w-full max-md:max-h-72" />
        </div>
      </div>
      <div className="mt-20 space-y-20 max-md:mt-14 max-md:space-y-14">
        <Chapter title={copy.numbers}>
          <Facts>
            <Fact label={copy.price} note={library.animal.priceNote} large>
              {moneyRange(e.priceUsd)}
            </Fact>
            <Fact label={copy.forTank} large>
              {fmtRange("volume", e.forTankL, prefs)}
            </Fact>
            <Fact label={copy.power}>
              {e.watts && e.watts[1] > 0
                ? copy.watts(
                    e.watts[0] === e.watts[1]
                      ? String(e.watts[0])
                      : library.span(String(e.watts[0]), String(e.watts[1])),
                  )
                : copy.noPower}
            </Fact>
            <Fact label={copy.parts}>
              {e.replacementUsdPerYear[1] > 0
                ? copy.partsValue(moneyRange(e.replacementUsdPerYear))
                : copy.partsNone}
            </Fact>
          </Facts>
        </Chapter>
        <SoldAs of={{ equipmentId: e.id }} />
        {(
          [
            ["sizing", e.sizing],
            ["bestFor", e.bestFor],
            ["drawbacks", e.drawbacks],
            ["maintenance", e.maintenance],
          ] as const
        ).map(([key, text]) => (
          <Chapter key={key} title={copy[key]}>
            <p className={READING}>{text}</p>
          </Chapter>
        ))}
      </div>
    </DetailFrame>
  );
}

/** How the size of the tank compares with what it is made for. */
function sizeFor({ forTankL: [least, most] }: Equipment, litres: number): "small" | "large" | null {
  return litres > most ? "small" : litres < least ? "large" : null;
}

/** Whether the size is right for the tank. */
function EquipmentAnswer({ kb, item: e }: { kb: Kb; item: Equipment }) {
  const wrong = sizeFor(e, grossLitres(useDesign().tank));
  return (
    <Answer
      mark={markOf(wrong ? "no" : "yes")}
      headline={wrong ? { small: copy.tooSmall, large: copy.tooBig }[wrong] : copy.fits}
      detail={<EquipmentDetail kb={kb} item={e} />}
    />
  );
}

/** What it adds to the electricity bill of this tank, or where to find the right size. */
function EquipmentDetail({ kb, item: e }: { kb: Kb; item: Equipment }) {
  const design = useDesign();
  const prefs = usePrefs();
  const litres = grossLitres(design.tank);
  const wrong = sizeFor(e, litres);
  const cost = wrong ? null : runningCost(e, design, kb);
  return (
    <>
      {copy.holds(fmtVolume(litres, prefs))}
      {cost && (
        <span className="mt-2 block">
          <span className="font-semibold text-ink">{copy.runningValue(moneyRange(cost.usd))}.</span>{" "}
          {copy.runningBasis[cost.basis]({
            price: unitPrice(pricePerKwh(design)),
            hours: design.equipment.lightHours,
            room: fmtTemp(averageRoomC(design.costs?.roomTempC), prefs),
          })}
        </span>
      )}
      {wrong && (
        <span className="mt-2 block">
          <TextLink to={`${libraryPath("equipment")}?category=${e.category}&size=mine`}>
            {copy.rightSize}
          </TextLink>
        </span>
      )}
    </>
  );
}
