import { useMemo } from "react";
import { planCopy } from "../../copy/plan";
import { weightCopy } from "../../copy/weight";
import type { Kb } from "../../data";
import { hasBed } from "../../domain/geometry";
import { sentence } from "../../domain/names";
import { useApp } from "../../domain/store";
import { DIRT_ID, WALSTAD_BED } from "../../domain/substrate";
import type { Issue, Preferences, SceneSpec, TankDesign } from "../../domain/types";
import {
  fmtLength,
  fmtMoneyRange,
  fmtVolume,
  fmtWeight,
  fromDisplay,
  toDisplay,
} from "../../domain/units";
import { Button, ButtonLink, ChoicePhrase, IssueList, Rolling, Slider, TextLink } from "../../ui";
import { useAssetIndex } from "../../ui/figures/assetIndex";
import { fixesFor } from "../stock/logic/fixes";
import { applyWithUndo } from "../stock/shared/undo";
import { isPiece } from "./logic/conflicts";
import { assetFor, bagText, bedAmount, bedName, floorLoad, stones } from "./logic/ground";
import type { Stone } from "./logic/ground";
import { linkTo } from "./logic/places";
import { NumberPhrase } from "./shared/NumberPhrase";
import { Section } from "./shared/Section";

const copy = planCopy.ground;

/** The depth of the bed at one glass, to drag or to type. The bank above follows. */
function DepthPhrase({
  label,
  cm,
  deepest,
  prefs,
  onChange,
}: {
  label: string;
  cm: number;
  deepest: number;
  prefs: Preferences;
  onChange: (cm: number) => void;
}) {
  const step = prefs.length === "in" ? 0.25 : 0.5;
  const most = Math.max(cm, Math.min(deepest, 20));
  return (
    <NumberPhrase
      label={label}
      kind="length"
      value={cm}
      min={0}
      max={deepest}
      onChange={onChange}
      above={
        <Slider
          label={label}
          hideLabel
          value={toDisplay("length", cm, prefs)}
          min={0}
          max={Math.floor(toDisplay("length", most, prefs) / step) * step}
          step={step}
          format={(shown) => fmtLength(fromDisplay("length", shown, prefs), prefs)}
          onChange={(shown) => onChange(fromDisplay("length", shown, prefs))}
        />
      }
    >
      {fmtLength(cm, prefs)}
    </NumberPhrase>
  );
}

/** Rock and wood as they stand in the tank, with how many there are. */
function Pieces({ pieces, items }: { pieces: readonly Stone[]; items: SceneSpec["items"] }) {
  const pictures = useAssetIndex("hardscape");
  return (
    <ul className="mt-4 flex flex-wrap gap-x-10 gap-y-5">
      {pieces.map(({ key, material, count }) => {
        const asset = items.find((i) => i.kind === "hardscape" && i.asset.startsWith(key))?.asset;
        const file = asset && pictures.get(asset)?.thumb;
        return (
          <li key={key} className="flex items-center gap-4">
            {file && (
              <img
                src={`${import.meta.env.BASE_URL}assets/hardscape/${file}`}
                alt=""
                width={256}
                height={256}
                loading="lazy"
                decoding="async"
                className="h-24 w-[min(7rem,29vw)] object-contain"
              />
            )}
            <span className="title max-w-[12em] text-lg">
              {copy.piece(material?.name ?? sentence(key.replaceAll("-", " ")), count)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** What lies on the bottom of the tank, how much of it to buy, and what the whole thing weighs. */
export function GroundSection({
  design,
  kb,
  prefs,
  issues,
}: {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  /** Only those about the bottom of the tank. */
  issues: readonly Issue[];
}) {
  const update = useApp((s) => s.update);
  const bed = useMemo(() => bedAmount(design, kb, prefs), [design, kb, prefs]);
  const pieces = useMemo(() => stones(design, kb), [design, kb]);
  const { weight, floor } = useMemo(() => floorLoad(design, kb), [design, kb]);
  const { material } = bed;
  const { substrate, items } = design.scene;
  const choices = useMemo(
    () =>
      kb.materials
        .filter((m) => m.type === "substrate")
        .map((m) => ({ value: m.id, label: m.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [kb],
  );
  const setBed = (patch: Partial<SceneSpec["substrate"]>) =>
    update((d) => ({
      scene: { ...d.scene, substrate: { ...d.scene.substrate, ...patch } },
    }));
  const [base, cap] = bed.layers;
  const byVolume = base.bags.bagUnit === "l";
  const amount = byVolume ? fmtVolume(bed.litres, prefs) : fmtWeight(bed.kg, prefs);
  const deepest = design.tank.heightCm / 2;
  const front = fmtLength(substrate.frontCm, prefs);
  const back = fmtLength(substrate.backCm, prefs);
  const bare = !hasBed(design);
  const layBed = (id: string) => {
    const chosen = kb.materialsById.get(id);
    if (!chosen) return;
    update((d) => ({
      substrateId: chosen.id,
      scene: {
        ...d.scene,
        substrate: {
          ...d.scene.substrate,
          asset: assetFor(chosen),
          // The depths that Set up starts with.
          ...(bare && { frontCm: 3, backCm: chosen.nutrientRich ? 7 : 5 }),
          ...(id === DIRT_ID &&
            (bare || d.substrateId !== DIRT_ID) && {
              frontCm: WALSTAD_BED.frontCm,
              backCm: WALSTAD_BED.backCm,
            }),
        },
      },
    }));
  };
  const facts: [string, string][] = cap
    ? bed.layers.map((layer) => [
        `${layer.name}, ${fmtVolume(layer.litres, prefs)}`,
        bagText(layer, prefs),
      ])
    : [
        [copy.amount, bagText(base, prefs)],
        [copy.volume, fmtVolume(bed.litres, prefs)],
      ];
  facts.push([copy.weight, fmtWeight(bed.kg, prefs)]);
  if (bed.price) facts.push([copy.price, fmtMoneyRange(...bed.price)]);

  return (
    <>
      {/* Under the two ends of the bank, which are the two panes of glass. */}
      {!bare && (
        <p className="title flex justify-between gap-4 pb-10 text-xl" aria-hidden>
          <span>{copy.frontGlass(front)}</span>
          <span>{copy.backGlass(back)}</span>
        </p>
      )}
      <Section
        id="ground"
        // The bank stays in view, because it follows the depths that are set here.
        className="scroll-mt-72! max-md:scroll-mt-60!"
        headline={
          bare
            ? copy.headlineBare
            : cap
              ? copy.walstad
              : copy.headline(amount, material ? bedName(material) : copy.substrate.toLowerCase())
        }
      >
        <div
          role="group"
          aria-label={copy.substrate}
          className="title mt-4 max-w-[34em] sentence text-xl max-md:text-lg"
        >
          {bare ? (
            <>
              {copy.bare.is}{" "}
              <ChoicePhrase label={copy.addBed} options={choices} value="" onChange={layBed}>
                {copy.bare.add}
              </ChoicePhrase>
              .
            </>
          ) : (
            <>
              {copy.sentence.is}{" "}
              <ChoicePhrase
                label={copy.changeBed(material?.name ?? design.substrateId)}
                options={
                  material ? choices : [{ value: "", label: design.substrateId }, ...choices]
                }
                value={material?.id ?? ""}
                onChange={layBed}
              >
                {material?.name ?? design.substrateId}
              </ChoicePhrase>
              ,{" "}
              <DepthPhrase
                label={copy.front}
                cm={substrate.frontCm}
                deepest={deepest}
                prefs={prefs}
                onChange={(frontCm) => setBed({ frontCm })}
              />{" "}
              {copy.sentence.front}{" "}
              <DepthPhrase
                label={copy.back}
                cm={substrate.backCm}
                deepest={deepest}
                prefs={prefs}
                onChange={(backCm) => setBed({ backCm })}
              />{" "}
              {copy.sentence.back}.
            </>
          )}
        </div>
        {!material && !bare && <p className="mt-2 text-cardinal">{copy.unknown}</p>}
        {!bare && cap && (
          <p className="mt-3 max-w-[62ch]">
            {copy.layers(fmtLength(base.depth, prefs), fmtLength(cap.depth, prefs))}{" "}
            <TextLink to="/library/articles/dirted-tank">{copy.guide}</TextLink>
          </p>
        )}

        {!bare && (
          <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-6 md:grid-cols-4">
            {facts.map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse justify-end">
                <dt className="mt-1 text-silt">{label}</dt>
                <dd className="title text-xl">
                  <Rolling prose>{value}</Rolling>
                </dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-14 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="space-y-12">
            <IssueList
              issues={issues}
              empty={material && !bare ? copy.ok : undefined}
              actions={(issue) =>
                isPiece(issue) ? (
                  <ButtonLink size="sm" to={linkTo("pieces")}>
                    {planCopy.overview.links.pieces}
                  </ButtonLink>
                ) : (
                  fixesFor(issue, design, kb, prefs).map((fix) => (
                    <Button
                      key={fix.id}
                      size="sm"
                      onClick={() => applyWithUndo(fix.patch, fix.done)}
                    >
                      {fix.label}
                    </Button>
                  ))
                )
              }
            />
            <section>
              <h3 className="text-xl">{copy.stones}</h3>
              {pieces.length ? (
                <Pieces pieces={pieces} items={items} />
              ) : (
                <p className="mt-2 text-silt">{copy.noStones}</p>
              )}
              <TextLink to={linkTo("pieces")} className="mt-4 inline-block max-md:py-2">
                {planCopy.overview.links.pieces}
              </TextLink>
            </section>
          </div>
          <div className="space-y-12">
            {material && !bare && (
              <section>
                <h3 className="text-xl">{copy.prep}</h3>
                <p className="mt-2 max-w-[62ch]">
                  {material.prep}{" "}
                  {!cap &&
                    material.activeMonths !== null &&
                    copy.lasts[material.hardness](copy.months(material.activeMonths))}
                </p>
              </section>
            )}
            <section>
              <h3 className="text-xl">{copy.load}</h3>
              <dl className="mt-3 flex flex-wrap gap-x-12 gap-y-4">
                {[
                  [weightCopy.filled, weight.filledKg] as const,
                  [weightCopy.total, weight.totalKg] as const,
                ].map(([label, kg]) => (
                  <div key={label} className="flex flex-col-reverse justify-end">
                    <dt className="mt-1 text-silt">{label}</dt>
                    <dd className="title text-xl">
                      <Rolling>{fmtWeight(kg, prefs)}</Rolling>
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 max-w-[62ch]">
                {copy.floor[floor]} <TextLink to="/tools/weight">{copy.floorTool}</TextLink>
              </p>
            </section>
          </div>
        </div>
      </Section>
    </>
  );
}
