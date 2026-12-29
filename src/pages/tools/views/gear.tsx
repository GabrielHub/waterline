import { calmOutlet } from "../../../copy/flow";
import { tools as copy } from "../../../copy/tools";
import {
  filterFlow,
  FLOW_NEEDS,
  heaterSize,
  powerUse,
  REAL_FLOW,
  TURNOVER,
} from "../../../domain/calculators";
import type { PowerInput, PowerPart } from "../../../domain/calculators";
import { flowFit, needsCalmOutlet } from "../../../domain/flow";
import type { FlowFit } from "../../../domain/flow";
import { fmtMoney, fmtTemp, fmtTempStep, L_PER_US_GAL } from "../../../domain/units";
import type { VerdictKind } from "../../../ui";
import type { ToolContext } from "../context";
import { digits, flow, flowRange, percent, watts } from "../format";
import * as model from "../model";
import { Choice, Either } from "../parts/Choice";
import { NumberPhrase } from "../parts/NumberPhrase";
import { Rows } from "../parts/Rows";
import { Sentence } from "../parts/Sentence";
import { Workbench } from "../parts/Workbench";
import { useToolState } from "../useToolState";
import { lidSaving, namesWhere } from "../work";

const shared = copy.shared;

/** Most tropical fish are in trouble from here, C. */
const TOO_WARM = 31;

export function Heater({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.heater;
  const { prefs } = ctx;
  const state = useToolState(model.heater.spec, model.heater.defaults(ctx));
  const { values: v, set } = state;
  const need = heaterSize({ ...v, targetC: v.water, roomC: v.room });
  const side = (key: "lengthCm" | "widthCm" | "heightCm", label: string) => (
    <NumberPhrase
      label={label}
      kind="length"
      min={1}
      max={1000}
      value={v[key]}
      onChange={(cm) => set({ [key]: cm })}
    />
  );
  return (
    <Workbench
      id="heater"
      ctx={ctx}
      state={state}
      hint={text.roomHint}
      answer={
        need
          ? { value: text.size(need.count, watts(need.eachW)), rest: text.figure(need.count) }
          : { value: text.none, rest: text.noneFigure }
      }
      sentence={
        need ? text.sentence(watts(need.holdW), fmtTempStep(need.liftC, prefs)) : text.noneSentence
      }
      notes={[
        need !== null && need.stuckC > TOO_WARM && { severity: "warn", text: text.controller },
        need !== null && need.count > 1 && { severity: "note", text: text.two },
      ]}
      ask={
        <>
          <Sentence
            text={text.ask}
            parts={{
              water: (
                <NumberPhrase
                  label={text.target}
                  kind="temp"
                  min={0}
                  max={40}
                  value={v.water}
                  onChange={(water) => set({ water })}
                />
              ),
              room: (
                <NumberPhrase
                  label={text.room}
                  hint={text.roomHint}
                  kind="temp"
                  min={0}
                  max={40}
                  value={v.room}
                  onChange={(room) => set({ room })}
                />
              ),
            }}
          />{" "}
          <Sentence
            text={text.askTank}
            parts={{
              lengthCm: side("lengthCm", shared.length),
              widthCm: side("widthCm", shared.width),
              heightCm: side("heightCm", shared.height),
              lid: (
                <Either
                  name={shared.lid}
                  now={shared.lids}
                  value={v.lid}
                  onChange={(lid) => set({ lid })}
                />
              ),
            }}
          />
        </>
      }
      readout={
        need && (
          <Rows
            rows={[
              { label: text.rows.hold, value: watts(need.holdW) },
              { label: text.rows.needed, value: watts(need.neededW) },
              { label: text.rows.stuck, value: fmtTemp(Math.round(need.stuckC), prefs) },
            ]}
          />
        )
      }
    />
  );
}

const FILTER_VERDICT: Record<FlowFit, VerdictKind> = {
  weak: "maybe",
  good: "yes",
  strong: "info",
};

/** Volume from which the filter article recommends two filters, litres. */
const TWO_FILTERS_FROM = 250;

export function Filter({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.filter;
  const { prefs } = ctx;
  const state = useToolState(model.filter.spec, model.filter.defaults(ctx));
  const { values: v, set } = state;
  const range = filterFlow(v.litres, v.need);
  const [low, high] = TURNOVER[v.need];
  const fit = v.rated > 0 ? flowFit(v.rated / v.litres, v.need) : null;
  const calm = namesWhere(ctx, (s) => needsCalmOutlet(s, v.need));
  const usGal = prefs.volume === "gal";
  const perUnit = usGal ? L_PER_US_GAL : 1;
  return (
    <Workbench
      id="filter"
      ctx={ctx}
      state={state}
      hint={text.tankHint}
      answer={{ value: flowRange(range, prefs), rest: text.rest }}
      status={fit ? { verdict: FILTER_VERDICT[fit], text: text.status[fit] } : undefined}
      sentence={text.sentence(digits(low), digits(high), percent(REAL_FLOW))}
      notes={[
        calm !== null && { severity: "note", text: calmOutlet(calm) },
        v.litres >= TWO_FILTERS_FROM && { severity: "note", text: text.two },
      ]}
      ask={
        <>
          <Sentence
            text={text.ask}
            parts={{
              need: (
                <Choice
                  name={text.need}
                  now={text.needsNow}
                  labels={text.needs}
                  options={FLOW_NEEDS}
                  value={v.need}
                  onChange={(need) => set({ need })}
                />
              ),
              litres: (
                <NumberPhrase
                  label={text.tank}
                  hint={text.tankHint}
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
            text={text.askRated}
            parts={{
              rated: (
                <NumberPhrase
                  key={prefs.volume}
                  label={text.rated}
                  unit={usGal ? "gph" : "L/h"}
                  min={0}
                  max={Math.round(100_000 / perUnit)}
                  step={10}
                  value={v.rated ? v.rated / perUnit : null}
                  onChange={(rated) => set({ rated: rated * perUnit })}
                  onClear={() => set({ rated: 0 })}
                />
              ),
            }}
          />
        </>
      }
      readout={
        <Rows
          rows={[
            v.rated > 0 && {
              label: text.rows.yours,
              value: text.rows.times(digits(v.rated / v.litres)),
            },
            {
              label: text.rows.real,
              value:
                v.rated > 0
                  ? flow(v.rated * REAL_FLOW, prefs)
                  : flowRange([range[0] * REAL_FLOW, range[1] * REAL_FLOW], prefs),
              strong: true,
            },
          ]}
        />
      }
    />
  );
}

const POWER_PARTS: readonly PowerPart[] = ["heater", "filter", "light", "other"];

export function Electricity({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.electricity;
  const { design } = ctx;
  const state = useToolState(model.electricity.spec, model.electricity.defaults(ctx));
  const { values: v, set } = state;
  const input: PowerInput = {
    lossWPerC: v.loss,
    waterC: v.water,
    roomC: v.room,
    filterW: v.filterW,
    lightW: v.lightW,
    lightHours: v.hours,
    otherW: v.otherW,
    usdPerKwh: v.price,
  };
  const power = powerUse(input);
  const whole = power.kwhPerMonth || 1;
  const temp = (key: "water" | "room", label: string) => (
    <NumberPhrase
      label={label}
      kind="temp"
      min={0}
      max={40}
      value={v[key]}
      onChange={(value) => set({ [key]: value })}
    />
  );
  const wattage = (key: "lightW" | "filterW" | "otherW", label: string) => (
    <NumberPhrase
      label={label}
      unit="W"
      min={0}
      max={5000}
      value={v[key]}
      onChange={(value) => set({ [key]: value })}
    />
  );
  return (
    <Workbench
      id="electricity"
      ctx={ctx}
      state={state}
      hint={text.priceHint}
      answer={{ value: fmtMoney(power.usdPerMonth), rest: text.figure }}
      sentence={text.sentence(digits(Math.round(power.kwhPerMonth)), fmtMoney(power.usdPerYear))}
      notes={[
        !design.tank.lid &&
          power.parts.heater > whole / 3 && {
            severity: "note",
            text: text.lid(percent(lidSaving(design.tank, input))),
          },
      ]}
      ask={
        <>
          <Sentence
            text={text.ask}
            parts={{
              water: temp("water", shared.waterTemp),
              room: temp("room", text.room),
              lightW: wattage("lightW", text.light),
              hours: (
                <NumberPhrase
                  label={text.hours}
                  unit={text.hoursUnit}
                  min={0}
                  max={24}
                  step={0.5}
                  value={v.hours}
                  onChange={(hours) => set({ hours })}
                />
              ),
            }}
          />{" "}
          <Sentence
            text={text.askGear}
            parts={{
              filterW: wattage("filterW", text.filter),
              otherW: wattage("otherW", text.other),
              price: (
                <NumberPhrase
                  label={text.price}
                  hint={text.priceHint}
                  kind="money"
                  min={0}
                  max={5}
                  step={0.01}
                  value={v.price}
                  onChange={(price) => set({ price })}
                />
              ),
            }}
          />
        </>
      }
      readout={
        <Rows
          title={text.rows.title}
          rows={POWER_PARTS.map(
            (part) =>
              power.parts[part] > 0 && {
                label: text.rows[part],
                hint:
                  part === "heater" ? text.rows.average(watts(power.heaterAverageW)) : undefined,
                value: fmtMoney(power.parts[part] * v.price),
                share: power.parts[part] / whole,
              },
          )}
        />
      }
    />
  );
}
