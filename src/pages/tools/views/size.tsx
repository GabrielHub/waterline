import { tools as copy } from "../../../copy/tools";
import { weightCopy } from "../../../copy/weight";
import {
  FLOOR_DESIGN_KG_PER_M2,
  FLOOR_KINDS,
  GLASS_SAFETY,
  glassPane,
  RIMLESS_MAX_CM,
  tankVolume,
  usualBag,
} from "../../../domain/calculators";
import type { FloorAdvice } from "../../../domain/calculators";
import { soilIssues } from "../../../domain/compatibility";
import { useApp } from "../../../domain/store";
import { DIRT_ID, WALSTAD_BED } from "../../../domain/substrate";
import {
  fmtLength,
  fmtMoney,
  fmtVolume,
  fmtWater,
  fmtWeight,
  L_PER_UK_GAL,
  L_PER_US_GAL,
} from "../../../domain/units";
import type { VerdictKind } from "../../../ui";
import { assetFor } from "../../plan/logic/ground";
import type { ToolContext } from "../context";
import { digits, precise } from "../format";
import * as model from "../model";
import { Choice, Either, MaterialChoice } from "../parts/Choice";
import { NumberPhrase } from "../parts/NumberPhrase";
import { Rows } from "../parts/Rows";
import { Sentence } from "../parts/Sentence";
import { GlassSketch, ShapeSketch, TankSketch } from "../parts/Sketch";
import { Workbench } from "../parts/Workbench";
import { useToolState } from "../useToolState";
import { bagSize, floorFor, isBottomFeeder, namesWhere, substrateFor, weightFor } from "../work";

const shared = copy.shared;

export function Volume({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.volume;
  const { prefs } = ctx;
  const setPrefs = useApp((s) => s.setPrefs);
  const state = useToolState(model.volume.spec, model.volume.defaults(ctx));
  const { values: v, set } = state;
  const result = tankVolume({
    shape: v.shape,
    dims: v,
    gapCm: v.gap,
    bedCm: v.bed,
    decorL: v.decor,
  });
  const gross = fmtWater(result.grossL, prefs);
  const water = fmtWater(result.waterL, prefs);
  const less = (litres: number) => (litres > 0.05 ? `\u2212${fmtWater(litres, prefs)}` : null);
  const taken = [
    { label: text.rows.gap, value: less(result.gapL) },
    { label: text.rows.bed, value: less(result.bedL) },
    { label: text.rows.decor, value: less(result.decorL) },
  ].flatMap(({ label, value }) => (value ? [{ label, value }] : []));
  const dim = (key: keyof typeof text.dims) => (
    <NumberPhrase
      key={key}
      label={text.dims[key]}
      kind="length"
      min={1}
      max={1000}
      value={v[key]}
      onChange={(cm) => set({ [key]: cm })}
    />
  );
  return (
    <Workbench
      id="volume"
      ctx={ctx}
      state={state}
      ask={
        <>
          <Sentence
            key={v.shape}
            text={text.ask[v.shape]}
            parts={{
              shape: (
                <Choice
                  name={text.shape}
                  now={text.shapesNow}
                  labels={text.shapes}
                  options={model.SHAPES}
                  value={v.shape}
                  onChange={(shape) => set({ shape })}
                />
              ),
              lengthCm: dim("lengthCm"),
              widthCm: dim("widthCm"),
              heightCm: dim("heightCm"),
              diameterCm: dim("diameterCm"),
              sideCm: dim("sideCm"),
              radiusCm: dim("radiusCm"),
              bowCm: dim("bowCm"),
              cutLengthCm: dim("cutLengthCm"),
              cutWidthCm: dim("cutWidthCm"),
            }}
          />{" "}
          <Sentence
            text={text.askFill}
            parts={{
              gap: (
                <NumberPhrase
                  label={text.gap}
                  kind="length"
                  min={0}
                  max={100}
                  value={v.gap}
                  onChange={(gap) => set({ gap })}
                />
              ),
              bed: (
                <NumberPhrase
                  label={text.bed}
                  hint={text.bedHint}
                  kind="length"
                  min={0}
                  max={100}
                  value={v.bed}
                  onChange={(bed) => set({ bed })}
                />
              ),
              decor: (
                <NumberPhrase
                  label={text.decor}
                  hint={text.decorHint}
                  kind="volume"
                  min={0}
                  max={10_000}
                  value={v.decor}
                  onChange={(decor) => set({ decor })}
                />
              ),
            }}
          />{" "}
          <Sentence
            text={text.askUnits}
            parts={{
              units: (
                <Choice
                  name={text.units}
                  now={text.unitsNow}
                  options={["cm", "in"]}
                  value={prefs.length}
                  onChange={(length) => setPrefs({ length })}
                />
              ),
            }}
          />
        </>
      }
      answer={{ value: water, rest: text.rest }}
      sentence={taken.length ? text.sentence(gross, water) : text.full(gross)}
      picture={
        <ShapeSketch
          label={text.sketch(text.shapes[v.shape])}
          shape={v.shape}
          dims={v}
          gapCm={v.gap}
          bedCm={v.bed}
          asset={ctx.design.scene.substrate.asset}
          captions={{ above: text.above, front: text.front }}
          length={(cm) => fmtLength(cm, prefs)}
        />
      }
      extra={
        <div className="space-y-12">
          {taken.length > 0 && (
            <Rows
              title={text.rows.title}
              rows={[
                { label: text.rows.gross, value: gross },
                ...taken,
                { label: text.rows.water, value: water, strong: true },
              ]}
            />
          )}
          <Rows
            title={text.other}
            rows={[
              { label: text.litres, value: precise(result.waterL) },
              { label: text.usGallons, value: precise(result.waterL / L_PER_US_GAL) },
              { label: text.ukGallons, value: precise(result.waterL / L_PER_UK_GAL) },
            ]}
          />
        </div>
      }
    />
  );
}

/** Rooted plants need about this much at the front, cm. */
const PLANTED_DEPTH = 5;

export function Substrate({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.substrate;
  const { prefs, design } = ctx;
  const state = useToolState(model.substrate.spec, model.substrate.defaults(ctx));
  const { values: v, set } = state;
  const { need, material, layers } = substrateFor(ctx, v);
  const soilCm = layers && need.litres > 0 ? (layers.baseL * need.averageCm) / need.litres : 0;
  const cautions = layers
    ? soilIssues(
        design,
        ctx.animals.map((a) => a.species),
      )
    : [];
  const weight = fmtWeight(need.kg, prefs);
  const planted = design.plants.length > 0;
  const barbels = namesWhere(ctx, isBottomFeeder);
  const price = layers ? layers.price : material?.priceUsdPerKg.map((usd) => usd * need.kg);
  const cost = price?.map((usd) => fmtMoney(Math.round(usd)));
  return (
    <Workbench
      id="substrate"
      ctx={ctx}
      state={state}
      ask={
        <>
          <Sentence
            text={text.ask}
            parts={{
              lengthCm: (
                <NumberPhrase
                  label={shared.length}
                  kind="length"
                  min={1}
                  max={1000}
                  value={v.lengthCm}
                  onChange={(lengthCm) => set({ lengthCm })}
                />
              ),
              widthCm: (
                <NumberPhrase
                  label={shared.width}
                  kind="length"
                  min={1}
                  max={1000}
                  value={v.widthCm}
                  onChange={(widthCm) => set({ widthCm })}
                />
              ),
              material: (
                <MaterialChoice
                  ctx={ctx}
                  value={v.material}
                  onChange={(id) => {
                    if (id !== DIRT_ID) return set({ material: id });
                    const { bagSize, bagUnit } = usualBag(ctx.kb?.materialsById.get(id), prefs);
                    set({
                      material: id,
                      front: WALSTAD_BED.frontCm,
                      back: WALSTAD_BED.backCm,
                      bag: bagSize,
                      bagUnit,
                    });
                  }}
                />
              ),
              front: (
                <NumberPhrase
                  label={text.front}
                  kind="length"
                  min={0}
                  max={100}
                  value={v.front}
                  onChange={(front) => set({ front })}
                />
              ),
              back: (
                <NumberPhrase
                  label={text.back}
                  kind="length"
                  min={0}
                  max={100}
                  value={v.back}
                  onChange={(back) => set({ back })}
                />
              ),
            }}
          />{" "}
          <Sentence
            text={layers ? text.askSoilBags : text.askBags}
            parts={{
              unit: (
                <Choice
                  name={text.bagUnit}
                  now={text.bagUnits}
                  options={["l", "kg"]}
                  value={v.bagUnit}
                  onChange={(bagUnit) => set({ bagUnit })}
                />
              ),
              bag: (
                <NumberPhrase
                  key={v.bagUnit}
                  label={text.bag}
                  kind={v.bagUnit === "l" ? "volume" : "weight"}
                  min={0.1}
                  max={1000}
                  value={v.bag}
                  onChange={(bag) => set({ bag })}
                />
              ),
              spare: (
                <Either
                  name={text.spare}
                  now={text.spares}
                  hint={text.spareHint}
                  value={v.spare}
                  onChange={(spare) => set({ spare })}
                />
              ),
            }}
          />
        </>
      }
      answer={{
        value: text.answer(need.bags),
        rest: layers ? text.layered : text.rest(bagSize(v, prefs)),
      }}
      sentence={
        layers
          ? text.buyLayers(
              layers.soilBags,
              bagSize(v, prefs),
              layers.sandBags,
              fmtWeight(layers.sandBagKg, prefs),
            )
          : need.litres > 0
            ? text.sentence(fmtLength(need.averageCm, prefs), weight)
            : text.empty
      }
      notes={[
        need.slides && { severity: "warn", text: text.slides },
        ...cautions.map(({ severity, title, detail, fix }) => ({
          severity,
          text: `${title}. ${fix ?? detail}`,
        })),
        planted &&
          v.material !== DIRT_ID &&
          v.front < PLANTED_DEPTH && {
            severity: "note",
            text: text.shallow(fmtLength(PLANTED_DEPTH, prefs)),
          },
        material &&
          v.material !== DIRT_ID &&
          barbels !== null &&
          material.safeForBottomDwellers !== "yes" && {
            severity: material.safeForBottomDwellers === "no" ? "warn" : "note",
            text: text.sharp(material.name, barbels),
          },
      ]}
      picture={
        <TankSketch
          label={text.sketch}
          acrossCm={v.widthCm}
          heightCm={design.tank.heightCm}
          levelCm={design.tank.heightCm - design.tank.waterGapCm}
          bedCm={[v.front, v.back]}
          soilCm={soilCm}
          asset={material ? assetFor(material) : design.scene.substrate.asset}
          bedLabels={[
            text.frontLabel(fmtLength(v.front, prefs)),
            text.backLabel(fmtLength(v.back, prefs)),
          ]}
          caption={
            layers
              ? text.layers(fmtLength(soilCm, prefs), fmtLength(need.averageCm - soilCm, prefs))
              : text.caption
          }
        />
      }
      extra={
        <Rows
          rows={[
            { label: text.figure, value: fmtVolume(need.litres, prefs), strong: true },
            layers && {
              label: text.rows.soil,
              value: fmtVolume(layers.baseL, prefs),
              hint: fmtWeight(layers.baseKg, prefs),
            },
            layers && {
              label: text.rows.sand,
              value: fmtWeight(layers.capKg, prefs),
              hint: fmtVolume(layers.capL, prefs),
            },
            { label: text.rows.weight, value: weight },
            cost && { label: text.rows.cost, value: text.rows.costRange(cost[0], cost[1]) },
            {
              label: text.rows.slope,
              value: text.rows.degrees(digits(Math.round(need.slopeDeg))),
            },
          ]}
        />
      }
    />
  );
}

export function Glass({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.glass;
  const { prefs } = ctx;
  const state = useToolState(model.glass.spec, model.glass.defaults(ctx));
  const { values: v, set } = state;
  const pane = glassPane(v.lengthCm, v.heightCm, v.safety);
  const mm = `${pane.sheetMm} mm`;
  const factor = pane.actualSafety.toFixed(1);
  return (
    <Workbench
      id="glass"
      ctx={ctx}
      state={state}
      hint={text.heightHint}
      ask={
        <Sentence
          text={text.ask}
          parts={{
            lengthCm: (
              <NumberPhrase
                label={text.length}
                kind="length"
                min={1}
                max={1000}
                value={v.lengthCm}
                onChange={(lengthCm) => set({ lengthCm })}
              />
            ),
            heightCm: (
              <NumberPhrase
                label={text.height}
                hint={text.heightHint}
                kind="length"
                min={1}
                max={1000}
                value={v.heightCm}
                onChange={(heightCm) => set({ heightCm })}
              />
            ),
            edge: (
              <Choice
                name={text.edge}
                now={text.edges}
                options={["braced", "rimless"]}
                value={v.edge}
                onChange={(edge) => set({ edge, safety: GLASS_SAFETY[edge] })}
              />
            ),
            safety: (
              <NumberPhrase
                label={text.safety}
                hint={text.safetyHint[v.edge]}
                min={model.SAFETY_RANGE[0]}
                max={model.SAFETY_RANGE[1]}
                step={0.1}
                value={v.safety}
                onChange={(safety) => set({ safety })}
              />
            ),
          }}
        />
      }
      answer={
        pane.sheetMm ? { value: mm, rest: text.rest } : { value: text.none, rest: text.noneFigure }
      }
      sentence={
        pane.sheetMm ? text.sentence(fmtWeight(pane.pushKg, prefs), factor) : text.noneSentence
      }
      notes={[
        v.edge === "rimless" &&
          v.heightCm > RIMLESS_MAX_CM && {
            severity: "warn",
            text: text.tall(fmtLength(RIMLESS_MAX_CM, prefs)),
          },
        { severity: "note", text: text.base },
        { severity: "note", text: text.safetyHint[v.edge] },
      ]}
      picture={pane.sheetMm && <GlassSketch mm={pane.sheetMm} label={text.actual(mm)} />}
      extra={
        <Rows
          rows={[
            { label: text.rows.exact, value: `${pane.neededMm.toFixed(1)} mm` },
            pane.sheetMm !== null && { label: text.rows.sheet, value: mm, strong: true },
            pane.sheetMm !== null && { label: text.rows.factor, value: factor },
          ]}
        />
      }
    />
  );
}

const FLOOR_VERDICT: Record<FloorAdvice, VerdictKind> = {
  fine: "yes",
  "place-well": "maybe",
  "get-advice": "no",
};
const ADULT_KG = 75;
const SQ_FT_PER_M2 = 10.764;

export function Weight({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.weight;
  const { prefs } = ctx;
  const state = useToolState(model.weight.spec, model.weight.defaults(ctx));
  const { values: v, set } = state;
  const w = weightFor(ctx, v);
  const guessed = v.stand === model.weight.defaults(ctx).stand;
  const filled = { label: weightCopy.filled, value: fmtWeight(w.filledKg, prefs) };
  const total = {
    label: guessed ? weightCopy.total : weightCopy.totalKnown,
    value: fmtWeight(w.totalKg, prefs),
  };
  const advice = floorFor(v, w);
  const perArea = (kgPerM2: number) =>
    text.perArea(
      fmtWeight(kgPerM2, { ...prefs, length: "cm" }),
      fmtWeight(kgPerM2 / SQ_FT_PER_M2, { ...prefs, length: "in" }),
      prefs.length === "in",
    );
  const part = (label: string, kg: number) =>
    kg > 0 && { label, value: fmtWeight(kg, prefs), share: kg / w.totalKg };
  return (
    <Workbench
      id="weight"
      ctx={ctx}
      state={state}
      ask={
        <>
          <Sentence
            text={text.ask}
            parts={{
              lengthCm: (
                <NumberPhrase
                  label={shared.length}
                  kind="length"
                  min={1}
                  max={1000}
                  value={v.lengthCm}
                  onChange={(lengthCm) => set({ lengthCm })}
                />
              ),
              widthCm: (
                <NumberPhrase
                  label={shared.width}
                  kind="length"
                  min={1}
                  max={1000}
                  value={v.widthCm}
                  onChange={(widthCm) => set({ widthCm })}
                />
              ),
              heightCm: (
                <NumberPhrase
                  label={shared.height}
                  kind="length"
                  min={1}
                  max={1000}
                  value={v.heightCm}
                  onChange={(heightCm) => set({ heightCm })}
                />
              ),
              floor: (
                <Choice
                  name={text.floor}
                  now={text.floorsNow}
                  labels={text.floors}
                  options={FLOOR_KINDS}
                  value={v.floor}
                  onChange={(floor) => set({ floor })}
                />
              ),
            }}
          />{" "}
          <Sentence
            text={text.askInside}
            parts={{
              bed: (
                <NumberPhrase
                  label={text.bed}
                  kind="length"
                  min={0}
                  max={100}
                  value={v.bed}
                  onChange={(bed) => set({ bed })}
                />
              ),
              material: (
                <MaterialChoice
                  ctx={ctx}
                  value={v.material}
                  onChange={(id) => set({ material: id })}
                />
              ),
              rock: (
                <NumberPhrase
                  label={text.rock}
                  kind="weight"
                  min={0}
                  max={5000}
                  value={v.rock}
                  onChange={(rock) => set({ rock })}
                />
              ),
              stand: (
                <NumberPhrase
                  label={text.stand}
                  kind="weight"
                  min={0}
                  max={2000}
                  value={v.stand}
                  onChange={(stand) => set({ stand })}
                />
              ),
            }}
          />
        </>
      }
      answer={{ value: total.value, rest: text.rest }}
      status={{ verdict: FLOOR_VERDICT[advice], text: text.status[advice] }}
      sentence={text.advice[advice]}
      notes={[
        {
          severity: "note",
          text: text.sentence(
            digits(Math.max(1, Math.round(w.totalKg / ADULT_KG))),
            perArea(w.kgPerM2),
          ),
        },
        v.floor !== "slab" &&
          w.kgPerM2 > FLOOR_DESIGN_KG_PER_M2 && {
            severity: "note",
            text: text.design(perArea(FLOOR_DESIGN_KG_PER_M2)),
          },
      ]}
      readout={
        <Rows
          title={text.rows.title}
          rows={[
            part(text.rows.water, w.waterKg),
            part(text.rows.glass, w.tankKg),
            part(text.rows.bed, w.bedKg),
            part(text.rows.rock, w.rockKg),
            { ...filled, strong: true },
            part(text.rows.stand, w.standKg),
            { ...total, strong: true },
          ]}
        />
      }
    />
  );
}
