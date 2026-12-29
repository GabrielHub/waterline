import { tools as copy } from "../../../copy/tools";
import {
  CO2_BANDS,
  co2Band,
  co2From,
  EI_DOSES,
  EI_SHARE,
  fertiliserWeek,
  LIGHT_NEEDS,
  lightPlan,
} from "../../../domain/calculators";
import type { Co2Band, FertiliserPlan, FertiliserResult } from "../../../domain/calculators";
import { nitrateRise, phFrom } from "../../../domain/chemistry";
import { sentence as capital } from "../../../domain/names";
import { Meter, RangeBar } from "../../../ui";
import type { Tone, VerdictKind } from "../../../ui";
import type { ToolContext } from "../context";
import { digits, grams } from "../format";
import * as model from "../model";
import { Choice, Either } from "../parts/Choice";
import { NumberPhrase } from "../parts/NumberPhrase";
import { Rows } from "../parts/Rows";
import { Sentence } from "../parts/Sentence";
import { Workbench } from "../parts/Workbench";
import { useToolState } from "../useToolState";
import { isInvertebrate, namesWhere } from "../work";

const shared = copy.shared;

const CO2_LOOK: Record<Co2Band, { verdict: VerdictKind; tone: Tone }> = {
  natural: { verdict: "info", tone: "silt" },
  low: { verdict: "yes", tone: "fern" },
  target: { verdict: "yes", tone: "fern" },
  high: { verdict: "maybe", tone: "amber" },
  danger: { verdict: "no", tone: "cardinal" },
};
const CO2_SCALE = 60;
/** ppm: comfortable for fish, and the most worth aiming for. */
const CO2_AIM = 20;
const CO2_MOST = 30;
const TANNINS_SHOW = 0.05;

export function Co2({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.co2;
  const { design, kb } = ctx;
  const state = useToolState(model.co2.spec, model.co2.defaults(ctx));
  const { values: v, set } = state;
  const ppm = co2From(v.ph, v.kh, v.temp);
  const band = co2Band(ppm);
  const noKh = v.kh === 0;
  // Water without injection cannot hold this much, so the reading comes from another acid.
  const doubtful = !noKh && !v.injected && band !== "natural";
  const say = (value: number) => `${digits(value)} ${shared.ppm}`;
  const bed = kb?.materialsById.get(design.substrateId);
  const words = doubtful ? text.doubt : text;
  const result = () => {
    if (noKh)
      return {
        answer: { value: text.noKh.value, rest: text.noKh.figure },
        status: { verdict: "maybe", text: text.noKh.status } as const,
        sentence: text.noKh.sentence,
      };
    if (doubtful)
      return {
        answer: { value: text.doubt.value, rest: text.doubt.figure },
        status: { verdict: "maybe", text: text.doubt.status } as const,
        sentence: text.doubt.sentence(say(ppm)),
      };
    return {
      answer: { value: say(ppm), rest: text.figure },
      status: { verdict: CO2_LOOK[band].verdict, text: text.status[band] },
      sentence: text.sentence[band],
    };
  };
  const { answer, status, sentence } = result();
  const acid =
    bed?.ph === "lowers"
      ? words.soil(bed.name)
      : design.scene.tannins > TANNINS_SHOW
        ? words.tannins
        : null;
  return (
    <Workbench
      id="co2"
      ctx={ctx}
      state={state}
      answer={answer}
      status={status}
      sentence={sentence}
      notes={[
        noKh && { severity: "warn", text: copy.items.hardness.noBuffer },
        !noKh && acid !== null && { severity: doubtful ? "note" : "warn", text: acid },
      ]}
      ask={
        <Sentence
          text={text.ask}
          parts={{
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
            kh: (
              <NumberPhrase
                label={text.kh}
                kind="kh"
                min={0}
                max={40}
                value={v.kh}
                onChange={(kh) => set({ kh })}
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
            injected: (
              <Either
                name={text.injected}
                now={text.injections}
                value={v.injected}
                onChange={(injected) => set({ injected })}
              />
            ),
          }}
        />
      }
      readout={
        !doubtful &&
        !noKh && (
          <div className="space-y-14">
            <Meter
              label={text.meter}
              value={ppm}
              max={CO2_SCALE}
              bands={CO2_BANDS.map(([name, to]) => ({
                to: Math.min(to, CO2_SCALE),
                tone: CO2_LOOK[name].tone,
                label: text.bands[name],
              }))}
              format={say}
              scale
            />
            <Rows
              title={text.rows.title}
              rows={[
                { label: text.rows.aim, value: phFrom(v.kh, CO2_AIM, v.temp).toFixed(1) },
                { label: text.rows.limit, value: phFrom(v.kh, CO2_MOST, v.temp).toFixed(1) },
                { label: text.rows.checker, value: text.checker[band] },
              ]}
            />
          </div>
        )
      }
    />
  );
}

const PLANS = Object.keys(EI_SHARE) as FertiliserPlan[];
/** Above this the animals make a real difference to a plant food plan, ppm of nitrate a week. */
const WASTE_COUNTS_FROM = 3;

export function Fertiliser({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.fertiliser;
  const { design, kb } = ctx;
  const state = useToolState(model.fertiliser.spec, model.fertiliser.defaults(ctx));
  const { values: v, set } = state;
  const week = fertiliserWeek({
    waterL: v.litres,
    plan: v.plan,
    hardWater: v.hard,
    ironPercent: v.iron,
  });
  const salts = (Object.keys(week) as (keyof FertiliserResult)[]).filter((salt) => week[salt] > 0);
  const rise = kb ? nitrateRise(design, kb) * 7 : 0;
  const inverts = namesWhere(ctx, isInvertebrate);
  return (
    <Workbench
      id="fertiliser"
      ctx={ctx}
      state={state}
      hint={shared.waterVolumeHint}
      answer={{ value: text.answer(EI_DOSES), rest: text.rest }}
      sentence={text.sentence[v.plan]}
      notes={[
        rise >= WASTE_COUNTS_FROM && {
          severity: "note",
          text: text.waste(digits(Math.round(rise))),
        },
        inverts !== null && { severity: "warn", text: text.shrimp(inverts) },
        { severity: "note", text: text.separate },
        { severity: "note", text: text.scale },
      ]}
      ask={
        <Sentence
          text={text.ask}
          parts={{
            plan: (
              <Choice
                name={text.plan}
                now={text.plansNow}
                labels={text.plans}
                options={PLANS}
                value={v.plan}
                onChange={(plan) => set({ plan })}
              />
            ),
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
            hard: (
              <Either
                name={text.hard}
                now={text.waters}
                hint={text.hardHint}
                value={v.hard}
                onChange={(hard) => set({ hard })}
              />
            ),
            iron: (
              <NumberPhrase
                label={text.iron}
                hint={text.ironHint}
                unit="%"
                min={0}
                max={20}
                value={v.iron}
                onChange={(iron) => set({ iron })}
              />
            ),
          }}
        />
      }
      readout={
        <Rows
          title={text.each}
          rows={salts.map((salt) => ({
            value: grams(week[salt] / EI_DOSES),
            label: capital(text.salts[salt]),
            hint: text.weekly(grams(week[salt])),
          }))}
        />
      }
    />
  );
}

type LampFit = keyof typeof copy.items.light.lamp;

function lampFit(lumens: number, [low, high]: readonly [number, number]): LampFit {
  if (lumens < low) return "weak";
  return lumens > high ? "strong" : "good";
}

export function Light({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.light;
  const { design, kb } = ctx;
  const state = useToolState(model.light.spec, model.light.defaults(ctx));
  const { values: v, set } = state;
  const plan = lightPlan({ need: v.need, co2: v.co2, isNew: v.fresh, tankL: v.litres });
  const planted = plan.par !== null;
  const rows = design.plants.flatMap(({ plantId }) => {
    const plant = kb?.plantsById.get(plantId);
    return plant ? [{ id: plant.id, name: plant.name, range: plant.par }] : [];
  });
  const parTop = Math.ceil(Math.max(...rows.map((row) => row.range[1]), 1) / 50) * 50;
  const round = (lumens: number) => digits(Math.round(lumens / 50) * 50);
  const need = (
    <Choice
      name={text.need}
      now={text.needsNow}
      labels={text.needs}
      options={LIGHT_NEEDS}
      value={v.need}
      onChange={(next) => set({ need: next })}
    />
  );
  return (
    <Workbench
      id="light"
      ctx={ctx}
      state={state}
      answer={{ value: text.hours(plan.hours[0], plan.hours[1]), rest: text.hoursLabel }}
      sentence={text.sentence[planted ? (v.fresh ? "fresh" : "settled") : "none"]}
      notes={[plan.capped && { severity: "warn", text: text.capped }]}
      ask={
        planted ? (
          <>
            <Sentence
              text={text.ask.planted}
              parts={{
                need,
                co2: (
                  <Either
                    name={text.co2}
                    now={copy.items.co2.injections}
                    value={v.co2}
                    onChange={(on) => set({ co2: on })}
                  />
                ),
                fresh: (
                  <Either
                    name={text.fresh}
                    now={text.ages}
                    value={v.fresh}
                    onChange={(fresh) => set({ fresh })}
                  />
                ),
                litres: (
                  <NumberPhrase
                    label={text.tank}
                    kind="volume"
                    min={0.1}
                    max={100_000}
                    value={v.litres}
                    onChange={(litres) => set({ litres })}
                  />
                ),
              }}
            />{" "}
            <Sentence
              text={text.askLamp}
              parts={{
                lumens: (
                  <NumberPhrase
                    label={text.lumens}
                    unit={text.lumensUnit}
                    min={0}
                    max={100_000}
                    step={100}
                    value={v.lumens || null}
                    onChange={(lumens) => set({ lumens })}
                    onClear={() => set({ lumens: 0 })}
                  />
                ),
              }}
            />
          </>
        ) : (
          <Sentence text={text.ask.none} parts={{ need }} />
        )
      }
      readout={
        planted &&
        rows.length > 0 && (
          <RangeBar
            label={text.plants}
            rows={rows}
            min={0}
            max={parTop}
            format={(value) => digits(Math.round(value))}
            formatRange={([low, high]) => text.par(digits(low), digits(high))}
          />
        )
      }
      extra={
        plan.par && (
          <Rows
            rows={[
              {
                label: capital(text.parLabel),
                value: text.par(digits(plan.par[0]), digits(plan.par[1])),
                strong: true,
              },
              plan.lumens && {
                label: text.rows.lumens,
                value: text.rows.lumensRange(round(plan.lumens[0]), round(plan.lumens[1])),
              },
              plan.lumens !== null &&
                v.lumens > 0 && {
                  label: text.rows.yours,
                  value: capital(text.lamp[lampFit(v.lumens, plan.lumens)]),
                },
            ]}
          />
        )
      }
    />
  );
}
