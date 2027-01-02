import { useMemo, useState } from "react";
import { library } from "../../../copy/library";
import type { Kb, Material } from "../../../data";
import { bedEstimate } from "../../../domain/calculators";
import { bedLitres } from "../../../domain/geometry";
import { useApp, useDesign, usePrefs } from "../../../domain/store";
import { CAP_ID, DIRT_ID, WALSTAD_BED } from "../../../domain/substrate";
import type { Issue, Preferences, TankDesign } from "../../../domain/types";
import { fmtLength, fmtVolume, fmtWeight, KG_PER_LB, L_PER_US_GAL } from "../../../domain/units";
import { Button, markOf, useMedia, withUndo } from "../../../ui";
import { useAssetIndex } from "../../../ui/figures/assetIndex";
import { levelOf } from "../lib/fit";
import { guidesForMaterial, useGuides } from "../lib/guides";
import { pictureFor } from "../lib/materialPictures";
import { effectLine, materialIssues } from "../lib/materials";
import { libraryPath } from "../lib/paths";
import { moneyRange } from "../lib/text";
import { useMaterialShow } from "../lib/useMaterialShow";
import { Answer, AnswerDetail } from "../parts/Answer";
import { DetailFrame } from "../parts/DetailFrame";
import { Fact, Facts } from "../parts/Facts";
import { DetailFoot } from "../parts/Foot";
import { Checked, Findings, WhichTank } from "../parts/InYourTank";
import { READING } from "../parts/Prose";
import { Chapter } from "../parts/Section";
import { SoldAs } from "../parts/SoldAs";
import { MaterialStage } from "./MaterialStage";

const copy = library.material;

const priceOf = ([low, high]: Material["priceUsdPerKg"], prefs: Preferences): string =>
  prefs.length === "in"
    ? copy.pricePound(moneyRange([low * KG_PER_LB, high * KG_PER_LB]))
    : copy.priceValue(moneyRange([low, high]));

const densityOf = (kgPerL: number, prefs: Preferences): string =>
  prefs.volume === "gal"
    ? copy.densityGallon(fmtWeight(kgPerL * L_PER_US_GAL, { ...prefs, length: "in" }))
    : copy.densityValue(fmtWeight(kgPerL, { ...prefs, length: "cm" }));

export function MaterialPage({ kb, material: m }: { kb: Kb; material: Material }) {
  const design = useDesign();
  const prefs = usePrefs();
  const own = useApp((s) => s.hasOwnTank);
  const beside = useMedia("(width >= 1024px)");
  const show = useMaterialShow(m);
  const [poured, setPoured] = useState(0);
  const guides = useGuides(guidesForMaterial, m);
  const issues = useMemo(() => materialIssues(design, kb, m), [design, kb, m]);

  const effect = (
    <p className="title max-w-[18em] text-3xl text-balance max-md:text-2xl">{effectLine(m)}.</p>
  );
  const uses = (
    <>
      <AnswerDetail>
        <MaterialDetail material={m} kb={kb} />
      </AnswerDetail>
      <p className={READING}>{m.bestFor}</p>
      {m.aliases.length > 0 && (
        <p className="mt-4 text-sm">{copy.alsoSold(m.aliases.join(", "))}</p>
      )}
    </>
  );

  return (
    <DetailFrame
      kind="materials"
      title={m.name}
      subtitle={<p className="text-silt">{copy.typeOne[m.type]}</p>}
      // Nobody should be told to try out a material that does not belong in the water.
      doubt={m.confidence === "low" && m.safeForBottomDwellers !== "no" ? copy.lowConfidence : null}
      answer={
        <MaterialAnswer
          material={m}
          kb={kb}
          issues={issues}
          onUse={() => setPoured((n) => n + 1)}
        />
      }
      className={show === null ? undefined : "pb-0!"}
      after={
        <DetailFoot
          guides={guides}
          more={{
            to: `${libraryPath("materials")}?type=${m.type}`,
            label: library.animal.more(copy.types[m.type]),
          }}
          sources={m.sources}
          confidence={m.confidence}
        >
          {!beside && show !== null && <div>{uses}</div>}
          <Chapter title={copy.does}>
            <Facts>
              <Fact label={copy.ph}>{copy.phValues[m.ph]}</Fact>
              <Fact label={copy.hardness}>{copy.hardnessValues[m.hardness]}</Fact>
              <Fact label={copy.tannins}>{copy.tanninValues[m.tannins]}</Fact>
              <Fact label={copy.lasts} note={m.activeMonths === null ? undefined : copy.lastsNote}>
                {m.activeMonths === null ? copy.lastsForever : copy.lastsMonths(m.activeMonths)}
              </Fact>
            </Facts>
          </Chapter>
          {issues.length > 0 && (
            <Chapter
              title={own ? library.yours.title : library.yours.titleSample}
              note={<WhichTank />}
            >
              <Findings issues={issues} className="" />
            </Chapter>
          )}
          <Chapter title={copy.avoid}>
            <p className={READING}>{m.avoidWhen}</p>
          </Chapter>
          <Chapter title={copy.prep}>
            <p className={READING}>{m.prep}</p>
          </Chapter>
          <Chapter title={copy.facts}>
            <Facts>
              {m.grainMm && (
                <Fact label={copy.grain}>{copy.grainValue(m.grainMm[0], m.grainMm[1])}</Fact>
              )}
              <Fact label={copy.nutrients}>
                {m.nutrientRich ? library.values.yes : library.values.no}
              </Fact>
              <Fact label={copy.bottom}>{copy.bottomValues[m.safeForBottomDwellers]}</Fact>
              <Fact label={copy.density}>{densityOf(m.densityKgPerL, prefs)}</Fact>
              <Fact label={copy.price} note={library.animal.priceNote}>
                {priceOf(m.priceUsdPerKg, prefs)}
              </Fact>
            </Facts>
          </Chapter>
          <SoldAs of={{ materialId: m.id }} />
        </DetailFoot>
      }
    >
      {show === null ? (
        <div className="grid gap-x-16 gap-y-8 pt-24 max-md:pt-20 lg:grid-cols-2">
          {effect}
          <div>{uses}</div>
        </div>
      ) : (
        <MaterialStage material={m} show={show} poured={poured}>
          {effect}
          {beside && <div className="mt-6">{uses}</div>}
        </MaterialStage>
      )}
    </DetailFrame>
  );
}

/** A new soil bed starts with a sand cap. Keep any depths the owner has already set on this bed. */
function bedFor(design: TankDesign, material: Material) {
  const { substrate } = design.scene;
  if (material.id !== DIRT_ID || design.substrateId === DIRT_ID) return substrate;
  const { asset, frontCm, backCm } = WALSTAD_BED;
  return { ...substrate, asset, frontCm, backCm };
}

/** How much of a substrate this tank takes and what that costs, or what was checked. */
function MaterialDetail({ material: m, kb }: { material: Material; kb: Kb }) {
  const design = useDesign();
  const prefs = usePrefs();
  if (m.type !== "substrate") return <Checked />;
  const substrate = bedFor(design, m);
  const { frontCm, backCm } = substrate;
  const litres = bedLitres({ ...design, scene: { ...design.scene, substrate } });
  const cap = kb.materialsById.get(CAP_ID);
  const { baseL, capKg, kg, price } = bedEstimate(design.tank, m.id, litres, m, cap, 0, prefs);
  const cost = moneyRange(price ?? [kg, 3 * kg]);
  return (
    <>
      {design.substrateId === m.id && (
        <span className="block font-semibold text-ink">{copy.current}</span>
      )}
      {capKg > 0
        ? copy.cappedAmount(fmtVolume(baseL, prefs), fmtWeight(capKg, prefs), cost)
        : copy.amount(
            library.span(fmtLength(frontCm, prefs), fmtLength(backCm, prefs)),
            fmtVolume(litres, prefs),
            fmtWeight(kg, prefs),
            cost,
          )}
    </>
  );
}

interface MaterialAnswerProps {
  material: Material;
  kb: Kb;
  issues: readonly Issue[];
  /** Called once the tank has it. */
  onUse: () => void;
}

/** Whether the material suits the animals in the tank. */
function MaterialAnswer({ material: m, kb, issues, onUse }: MaterialAnswerProps) {
  const design = useDesign();
  const update = useApp((s) => s.update);
  const pictures = useAssetIndex("materials");
  const level = levelOf(issues);
  const substrate = bedFor(design, m);
  const offers = m.type === "substrate" && design.substrateId !== m.id;

  const use = () => {
    const asset = pictureFor(m, pictures) ?? substrate.asset;
    withUndo(
      () =>
        update({
          substrateId: m.id,
          scene: { ...design.scene, substrate: { ...substrate, asset } },
        }),
      { text: copy.chosen, tone: "fern" },
    );
    onUse();
  };
  const variant = level === "yes" ? "primary" : "secondary";

  return (
    <Answer
      mark={markOf(level)}
      headline={
        level === "no"
          ? copy.unsafe
          : level === "maybe"
            ? copy.thinkTwice
            : issues.length
              ? copy.fitsWithCare
              : copy.fits
      }
      detail={<MaterialDetail material={m} kb={kb} />}
      action={
        offers && (
          <Button size="sm" variant={variant} onClick={use}>
            {copy.use}
          </Button>
        )
      }
    >
      {offers && (
        <Button variant={variant} onClick={use} className="md:ml-0 max-md:ml-9">
          {copy.use}
        </Button>
      )}
    </Answer>
  );
}
