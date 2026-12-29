import { tools as copy } from "../../../copy/tools";
import {
  CYCLE_MAX_PPM,
  cycleDose,
  dose,
  DROPS_PER_ML,
  freeAmmonia,
  NH3_PER_N,
  SALT_USES,
  saltDose,
} from "../../../domain/calculators";
import type { DosePer } from "../../../domain/calculators";
import { sentence as capital } from "../../../domain/names";
import { isHarmedBySalt } from "../../../domain/salt";
import { FREE_AMMONIA_LIMITS, toxinResponse, URGENT_PPM } from "../../../domain/toxins";
import { fmtRange, fmtTemp, fmtWater, L_PER_US_GAL } from "../../../domain/units";
import { isMeasured } from "../../../domain/water";
import { Meter } from "../../../ui";
import type { VerdictKind } from "../../../ui";
import type { ToolContext } from "../context";
import { digits, grams, millilitres, percent, phText, precise } from "../format";
import * as model from "../model";
import type { Product } from "../model";
import { Choice } from "../parts/Choice";
import { NumberPhrase } from "../parts/NumberPhrase";
import { Rows } from "../parts/Rows";
import { Sentence } from "../parts/Sentence";
import { DoseSketch } from "../parts/Sketch";
import { Workbench } from "../parts/Workbench";
import type { Note } from "../parts/Workbench";
import { useToolState } from "../useToolState";
import { isDelicate, isInvertebrate, namesWhere } from "../work";

const shared = copy.shared;
const PH_STEPS = [6.5, 7, 7.5, 8, 8.5] as const;
/** Water temperature for a salt treatment against white spot, C. */
const ICH_WARMTH = [24, 26] as const;

/** The drawing only holds for the water in the person's own tank. */
const isOwn = (ctx: ToolContext, litres: number): boolean => Math.abs(litres - ctx.waterL) < 0.1;

type AmmoniaLevel = keyof typeof copy.items.ammonia.status;
const AMMONIA_VERDICT: Record<AmmoniaLevel, VerdictKind> = {
  zero: "yes",
  low: "maybe",
  trapped: "no",
  watch: "maybe",
  act: "no",
};

/** Trapped comes before everything else: there the usual large change is what would do the harm. */
function ammoniaLevel(total: number, free: number, trapped: boolean): AmmoniaLevel {
  if (total === 0) return "zero";
  if (trapped) return "trapped";
  if (free <= FREE_AMMONIA_LIMITS.watch) return "low";
  return free < FREE_AMMONIA_LIMITS.harm ? "watch" : "act";
}

/** Small numbers near a limit need their decimals: 0.018 ppm, not 0.02. */
const finePpm = (ppm: number): string =>
  `${ppm < 0.1 ? Number(ppm.toFixed(3)) : digits(ppm)} ${shared.ppm}`;

export function Ammonia({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.ammonia;
  const { prefs, design } = ctx;
  const state = useToolState(model.ammonia.spec, model.ammonia.defaults(ctx), [
    ...model.untested(ctx, { total: "ammonia" }),
    ...(isMeasured(design, "ph") ? [] : model.untested(ctx, { ph: "ph" })),
  ]);
  const { values: v, set } = state;
  const { free, share, safeTotal } = freeAmmonia(v.total, v.ph, v.temp);
  const { watch, harm } = FREE_AMMONIA_LIMITS;
  const response = toxinResponse({ ammonia: v.total, ph: v.ph, tempC: v.temp });
  const level = ammoniaLevel(v.total, free, response?.trapped ?? false);
  const example = state.assumed("total");
  /** Until the filter is ready, ammonia is normal and only animals in the tank make it urgent. */
  const cycling = design.status !== "running";

  /** What to do, when the reading asks for something. It goes before the explanation. */
  const action = (): string | null => {
    if (level === "trapped") return text.trapped(cycling);
    if (level === "act") return text.act(cycling);
    return response && text.change(percent(response.percent / 100), response.percent >= 50);
  };
  const advice = action();
  const first = example
    ? shared.example(`${precise(v.total)} ${shared.ppm}`, shared.tests.ammonia)
    : advice;
  const reason =
    level === "zero"
      ? text.zeroSentence
      : text.sentence(percent(share), precise(v.total), phText(v.ph), fmtTemp(v.temp, prefs));
  return (
    <Workbench
      id="ammonia"
      ctx={ctx}
      state={state}
      hint={text.totalHint}
      answer={{ value: finePpm(free), rest: text.figure }}
      status={
        example
          ? undefined
          : {
              verdict: AMMONIA_VERDICT[level],
              text: level === "act" && cycling ? text.notReady : text.status[level],
            }
      }
      sentence={first ?? reason}
      notes={[
        example && advice !== null && { severity: level === "act" ? "stop" : "warn", text: advice },
        level === "trapped" && { severity: "stop", text: text.trappedWhy },
        !example && level !== "zero" && cycling && { severity: "note", text: shared.noAnimals },
        !example &&
          level !== "zero" &&
          state.assumed("ph") && { severity: "warn", text: text.phAssumed },
        !example &&
          (level === "low" || level === "watch") && { severity: "warn", text: text.rising },
        first !== null && { severity: "note", text: reason },
        level !== "zero" &&
          level !== "trapped" && { severity: "note", text: text.limit(digits(safeTotal)) },
      ]}
      ask={
        <Sentence
          text={text.ask}
          parts={{
            total: (
              <NumberPhrase
                label={text.total}
                hint={text.totalHint}
                unit={shared.ppm}
                min={0}
                max={20}
                step={0.25}
                value={v.total}
                onChange={(total) => set({ total })}
              />
            ),
            ph: (
              <NumberPhrase
                label={text.ph}
                min={4}
                max={10}
                step={0.1}
                value={v.ph}
                onChange={(ph) => set({ ph })}
              />
            ),
            temp: (
              <NumberPhrase
                label={shared.waterTemp}
                kind="temp"
                min={0}
                max={40}
                value={v.temp}
                onChange={(temp) => set({ temp })}
              />
            ),
          }}
        />
      }
      readout={
        <div className="space-y-14">
          <Meter
            label={text.meter}
            value={free}
            max={0.1}
            bands={[
              { to: watch, tone: "fern", label: text.bands.low },
              { to: harm, tone: "amber", label: text.bands.watch },
              { to: 0.1, tone: "cardinal", label: text.bands.act },
            ]}
            format={finePpm}
            scale
          />
          {v.total > 0 && (
            <Rows
              title={text.rows.title}
              rows={PH_STEPS.map((ph) => ({
                label: text.atPh(ph.toFixed(1)),
                value: finePpm(freeAmmonia(v.total, ph, v.temp).free),
              }))}
            />
          )}
        </div>
      }
    />
  );
}

export function Salt({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.salt;
  const { design, prefs } = ctx;
  const state = useToolState(
    model.salt.spec,
    model.salt.defaults(ctx),
    model.untested(ctx, { nitrite: "nitrite" }),
  );
  const { values: v, set } = state;
  const result = saltDose(v.litres, v.use, v.nitrite);
  const strong = v.use !== "nitrite";
  /** Chloride protects against nitrite, so without nitrite there is nothing to dose. */
  const needed = result.grams > 0;
  const example = !strong && state.assumed("nitrite");
  /** Until the filter is ready, nitrite is normal and salt only helps when animals are already in the tank. */
  const cycling = design.status !== "running";
  const gallons = prefs.volume === "gal";
  const rate = text.rate(digits(result.gPerL * (gallons ? L_PER_US_GAL : 1)), gallons);
  const advice = !needed
    ? text.noneSentence
    : text.sentence[!strong && v.nitrite < URGENT_PPM ? "nitriteLow" : v.use]({
        rate,
        warmth: fmtRange("temp", ICH_WARMTH, prefs),
        cycling,
      });
  const sensitive = namesWhere(ctx, isHarmedBySalt);

  const use = (
    <Choice
      name={text.use}
      now={text.uses}
      options={SALT_USES}
      value={v.use}
      onChange={(next) => set({ use: next })}
    />
  );
  const litres = (
    <NumberPhrase
      label={shared.waterVolume}
      hint={shared.waterVolumeHint}
      kind="volume"
      min={0.1}
      max={100_000}
      value={v.litres}
      onChange={(next) => set({ litres: next })}
    />
  );
  return (
    <Workbench
      id="salt"
      ctx={ctx}
      state={state}
      hint={shared.waterVolumeHint}
      answer={
        needed
          ? { value: grams(result.grams), rest: text.rest }
          : { value: text.none, rest: text.noneFigure }
      }
      sentence={
        example
          ? shared.example(`${precise(v.nitrite)} ${shared.ppm}`, shared.tests.nitrite)
          : advice
      }
      notes={[
        example && { severity: "note", text: advice },
        !strong && needed && cycling && { severity: "note", text: shared.noAnimals },
        !strong &&
          needed &&
          sensitive !== null && {
            severity: "warn",
            text: text.harms(sensitive),
          },
        strong && sensitive !== null && { severity: "warn", text: text.sensitive(sensitive) },
        strong && design.plants.length > 0 && { severity: "warn", text: text.plants },
        result.parts > 1 && {
          severity: "note",
          text: text.parts(result.parts, grams(result.eachG)),
        },
        needed && { severity: "note", text: text.plain },
      ]}
      ask={
        strong ? (
          <Sentence text={text.ask.other} parts={{ use, litres }} />
        ) : (
          <Sentence
            text={text.ask.nitrite}
            parts={{
              use,
              litres,
              nitrite: (
                <NumberPhrase
                  label={text.nitrite}
                  unit={shared.ppm}
                  min={0}
                  max={50}
                  step={0.25}
                  value={v.nitrite}
                  onChange={(nitrite) => set({ nitrite })}
                />
              ),
            }}
          />
        )
      }
      picture={
        needed && isOwn(ctx, v.litres) && <DoseSketch ctx={ctx} dose={grams(result.grams)} />
      }
      extra={
        <Rows
          rows={[
            needed && {
              label: text.rows.after,
              hint: text.rows.afterHint,
              value: grams(result.grams / 4),
            },
          ]}
        />
      }
    />
  );
}

export function Cycling({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.cycling;
  const { prefs, design } = ctx;
  const state = useToolState(model.cycling.spec, model.cycling.defaults(ctx));
  const { values: v, set } = state;
  const result = cycleDose({
    waterL: v.litres,
    targetPpm: v.target,
    nowPpm: v.now,
    source: v.source,
    percent: v.percent,
  });
  const solid = v.source === "chloride";
  const amount = solid ? grams : millilitres;

  const parts = {
    litres: (
      <NumberPhrase
        label={shared.waterVolume}
        hint={shared.waterVolumeHint}
        kind="volume"
        min={0.1}
        max={100_000}
        value={v.litres}
        onChange={(litres) => set({ litres })}
      />
    ),
    now: (
      <NumberPhrase
        label={text.now}
        unit={shared.ppm}
        min={0}
        max={20}
        step={0.25}
        value={v.now}
        onChange={(now) => set({ now })}
      />
    ),
    target: (
      <NumberPhrase
        label={text.target}
        unit={shared.ppm}
        min={0.1}
        max={8}
        step={0.5}
        value={v.target}
        onChange={(target) => set({ target })}
      />
    ),
    source: (
      <Choice
        name={text.source}
        now={text.sourcesNow}
        options={["chloride", "solution"]}
        value={v.source}
        onChange={(source) => set({ source })}
      />
    ),
  };
  return (
    <Workbench
      id="cycling"
      ctx={ctx}
      state={state}
      hint={solid ? shared.waterVolumeHint : text.strengthHint}
      answer={{
        value: amount(result.amount),
        rest: solid ? text.figure.chloride : text.figure.solution(percent(v.percent / 100)),
      }}
      sentence={
        result.addPpm > 0
          ? text.sentence(fmtWater(v.litres, prefs), precise(v.now), precise(v.target))
          : text.none
      }
      notes={[
        design.status === "running" &&
          ctx.animals.length > 0 && { severity: "stop", text: text.animals, first: true },
        v.target > CYCLE_MAX_PPM && { severity: "warn", text: text.tooMuch },
        { severity: "note", text: text.ready },
      ]}
      ask={
        solid ? (
          <Sentence text={text.ask.chloride} parts={parts} />
        ) : (
          <Sentence
            text={text.ask.solution}
            parts={{
              ...parts,
              percent: (
                <NumberPhrase
                  label={text.strength}
                  hint={text.strengthHint}
                  unit="%"
                  min={1}
                  max={35}
                  value={v.percent}
                  onChange={(value) => set({ percent: value })}
                />
              ),
            }}
          />
        )
      }
      picture={
        result.addPpm > 0 &&
        isOwn(ctx, v.litres) && <DoseSketch ctx={ctx} dose={amount(result.amount)} />
      }
      extra={
        <Rows
          rows={[
            {
              label: text.rows.nitrogen,
              hint: text.rows.nitrogenHint,
              value: amount(result.amount * NH3_PER_N),
            },
            { label: text.rows.kh, value: text.rows.degrees(digits(result.khUsed)) },
            { label: text.rows.soda, value: grams(result.sodaG) },
          ]}
        />
      }
    />
  );
}

const PER_UNITS: readonly DosePer[] = ["l", "usgal", "ukgal"];
const DOSE_UNITS = ["ml", "drops", "g"] as const;
type DoseUnit = (typeof DOSE_UNITS)[number];

function doseText(value: number, unit: DoseUnit): string {
  if (unit === "ml") return millilitres(value);
  if (unit === "g") return grams(value);
  return copy.items.dosing.drops(digits(Math.max(value > 0 ? 1 : 0, Math.round(value))));
}

function productNotes(product: Product, ctx: ToolContext): Note[] {
  const { notes } = copy.items.dosing;
  if (product === "conditioner") return [{ severity: "note", text: notes.conditioner }];
  if (product === "plant-food") return [{ severity: "note", text: notes.plantFood }];
  if (product === "other") return [];
  const found: Note[] = [{ severity: "note", text: notes.medicine }];
  const delicate = namesWhere(ctx, isDelicate);
  if (delicate) found.unshift({ severity: "warn", text: notes.delicate(capital(delicate)) });
  const inverts = namesWhere(ctx, isInvertebrate);
  if (inverts) found.unshift({ severity: "stop", text: notes.copper(inverts), first: true });
  return found;
}

export function Dosing({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.dosing;
  const { prefs, grossL } = ctx;
  const defaults = model.dosing.defaults(ctx);
  const state = useToolState(model.dosing.spec, defaults);
  const { values: v, set } = state;
  const treated = v.scope === "new" ? (v.litres * v.percent) / 100 : v.litres;
  const rate = { amount: v.amount, per: v.per, perUnit: v.perUnit };
  const amount = dose({ ...rate, waterL: treated });

  const ownTank = v.scope === "all" && Math.abs(v.litres - defaults.litres) < 0.1;
  const byLabel = dose({ ...rate, waterL: grossL });
  const excess = amount > 0 ? byLabel / amount - 1 : 0;

  const scope = (
    <Choice
      name={text.scope}
      now={text.scopesNow}
      options={["all", "new"]}
      value={v.scope}
      onChange={(next) => set({ scope: next })}
    />
  );
  const litres = (
    <NumberPhrase
      label={shared.waterVolume}
      hint={shared.waterVolumeHint}
      kind="volume"
      min={0.1}
      max={100_000}
      value={v.litres}
      onChange={(next) => set({ litres: next })}
    />
  );

  return (
    <Workbench
      id="dosing"
      ctx={ctx}
      state={state}
      hint={shared.waterVolumeHint}
      answer={{ value: doseText(amount, v.unit), rest: text.rests[v.product] }}
      sentence={text.sentence(
        v.unit === "drops" ? text.drops(precise(v.amount)) : `${precise(v.amount)} ${v.unit}`,
        v.per === 1 ? text.perUnitsOne[v.perUnit] : `${precise(v.per)} ${text.perUnits[v.perUnit]}`,
        fmtWater(treated, prefs),
      )}
      notes={[
        ownTank &&
          excess > 0.05 && {
            severity: "note",
            text: text.overLabel(doseText(byLabel, v.unit), percent(excess)),
          },
        ...productNotes(v.product, ctx),
        { severity: "note", text: text.notes.general },
      ]}
      ask={
        <>
          <Sentence
            text={text.ask}
            parts={{
              product: (
                <Choice
                  name={text.product}
                  now={text.productsNow}
                  labels={text.products}
                  options={model.PRODUCTS}
                  value={v.product}
                  onChange={(product) => set({ product })}
                />
              ),
              amount: (
                <NumberPhrase
                  label={text.amount}
                  min={0}
                  max={10_000}
                  value={v.amount}
                  onChange={(value) => set({ amount: value })}
                />
              ),
              unit: (
                <Choice
                  name={text.unit}
                  now={text.units}
                  labels={text.units}
                  options={DOSE_UNITS}
                  value={v.unit}
                  onChange={(unit) => set({ unit })}
                />
              ),
              per: (
                <NumberPhrase
                  label={text.per}
                  min={0.01}
                  max={100_000}
                  value={v.per}
                  onChange={(per) => set({ per })}
                />
              ),
              perUnit: (
                <Choice
                  name={text.perUnit}
                  now={v.per === 1 ? text.perUnitsOne : text.perUnits}
                  labels={text.perUnits}
                  options={PER_UNITS}
                  value={v.perUnit}
                  onChange={(perUnit) => set({ perUnit })}
                />
              ),
            }}
          />{" "}
          {v.scope === "all" ? (
            <Sentence text={text.askWater.all} parts={{ scope, litres }} />
          ) : (
            <Sentence
              text={text.askWater.new}
              parts={{
                scope,
                litres,
                percent: (
                  <NumberPhrase
                    label={text.percent}
                    unit="%"
                    min={5}
                    max={100}
                    step={5}
                    value={v.percent}
                    onChange={(value) => set({ percent: value })}
                  />
                ),
              }}
            />
          )}
        </>
      }
      picture={
        amount > 0 &&
        isOwn(ctx, v.litres) && (
          <DoseSketch ctx={ctx} dose={doseText(amount, v.unit)} litres={treated} />
        )
      }
      extra={
        amount > 0 && (
          <Rows
            rows={[
              v.unit === "ml" &&
                amount < 5 && {
                  label: text.rows.inDrops,
                  value: doseText(amount * DROPS_PER_ML, "drops"),
                },
              v.unit === "drops" && {
                label: text.rows.inMl,
                value: doseText(amount / DROPS_PER_ML, "ml"),
              },
            ]}
          />
        )
      }
    />
  );
}
