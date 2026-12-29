import { tools as copy } from "../../../copy/tools";
import {
  levelDropCm,
  mixWater,
  settledHardness,
  settledNitrate,
  waterChange,
} from "../../../domain/calculators";
import {
  evaporationLitres,
  nitrateRise,
  OLD_WATER_PPM,
  waterChangeFor,
} from "../../../domain/chemistry";
import { surfaceAreaCm2 } from "../../../domain/geometry";
import { fmt, fmtLength, fmtVolume, fmtWater, L_PER_US_GAL } from "../../../domain/units";
import type { Preferences } from "../../../domain/types";
import { Segmented } from "../../../ui";
import type { ToolContext } from "../context";
import { digits, grams, percent, precise } from "../format";
import * as model from "../model";
import type { Routine } from "../model";
import { Choice, Either } from "../parts/Choice";
import { NumberPhrase } from "../parts/NumberPhrase";
import { Figures, Rows } from "../parts/Rows";
import type { Row } from "../parts/Rows";
import { Sentence } from "../parts/Sentence";
import { TankSketch } from "../parts/Sketch";
import { Workbench } from "../parts/Workbench";
import type { Answer } from "../parts/Workbench";
import { useToolState } from "../useToolState";
import { changeToday } from "../work";

const shared = copy.shared;

/** The bucket most people own: 10 L, or 5 US gallons. */
const bucketLitres = (prefs: Preferences) => (prefs.volume === "gal" ? 5 * L_PER_US_GAL : 10);

/** "about a third of a 5 gal bucket". Null for less than anybody would measure that way. */
function buckets(litres: number, prefs: Preferences): string | null {
  const { bucketParts, bucketPart, buckets: several } = copy.items["water-change"];
  const count = litres / bucketLitres(prefs);
  const size = fmtVolume(bucketLitres(prefs), prefs);
  if (count < 0.2) return null;
  if (count >= 0.88) {
    const parts = count < 3 ? 4 : count < 10 ? 2 : 1;
    return several(String(Math.round(count * parts) / parts), size);
  }
  const [, part] = bucketParts.reduce((a, b) =>
    Math.abs(b[0] - count) < Math.abs(a[0] - count) ? b : a,
  );
  return bucketPart(part, size);
}

const ROUTINES = Object.keys(model.ROUTINES) as Routine[];
/** Percent of the water that one change may take. */
const LEAST = 5;
const MOST = 100;

export function WaterChange({ ctx }: { ctx: ToolContext }) {
  const text = copy.items["water-change"];
  const { prefs, design, kb } = ctx;
  const { tank } = design;
  const defaults = model.waterChange.defaults(ctx);
  const state = useToolState(
    model.waterChange.spec,
    defaults,
    model.untested(ctx, { from: "nitrate" }),
  );
  const { values: v, set } = state;
  // The drawing and the forecast only hold for the person's own tank.
  const ownWater = Math.abs(v.litres - defaults.litres) < 0.1;
  const urgent = ownWater ? changeToday(ctx) : null;
  const usual = model.usualChange(ctx);

  const advice = waterChangeFor(v.to, { nitrate: v.from, tapNitrate: v.tap });
  const lowering = v.goal === "nitrate";
  const share = lowering ? advice.percent : v.percent;
  /** Null for a change that is made once. */
  const everyDays = lowering || v.every === "today" ? null : model.ROUTINES[v.every];
  const change = waterChange(v.litres, share ?? 0, everyDays ?? 0);

  const settled =
    kb && ownWater && everyDays && ctx.animals.length
      ? settledNitrate({
          tapNitrate: design.water.tapNitrate,
          risePerDay: nitrateRise(design, kb),
          percent: v.percent,
          everyDays,
        })
      : null;

  const steps = lowering ? advice.steps : [];
  /** Water that leaves in one go: a large nitrate drop is split over several days. */
  const once = steps.length > 1 ? (v.litres * steps[0]) / 100 : change.litres;

  const refill = text.sentence(
    percent(v.percent / 100),
    fmtWater(v.litres, prefs),
    buckets(change.litres, prefs),
  );
  const after = text.after(
    fmtWater((v.litres * usual.percent) / 100, prefs),
    text.routinesNow[usual.every],
  );

  const result = (): { answer: Answer; second?: Row; sentence: string } => {
    if (share === null)
      return {
        answer: { value: text.cannot, rest: text.cannotFigure },
        sentence: text.cannotSentence(precise(v.tap), precise(v.to)),
      };
    if (share === 0)
      return {
        answer: { value: text.noNeed, rest: text.noNeedFigure },
        sentence: text.noNeedSentence,
      };
    if (steps.length > 1)
      return {
        answer: { value: percent(steps[0] / 100), rest: text.figureEach },
        second: { value: fmtWater(once, prefs), label: text.figureTimes(steps.length) },
        sentence: text.steps(steps.length, advice.everyDays, precise(v.from), precise(v.to)),
      };
    const out = fmtWater(change.litres, prefs);
    if (!lowering)
      return {
        answer: { value: out, rest: text.routinesNow[v.every] },
        sentence: urgent && v.every === "today" ? `${urgent.why} ${after}` : refill,
      };
    return {
      answer: { value: percent(share / 100), rest: text.figureShare },
      second: { value: out, label: text.figure },
      sentence: text.nitrateSentence(precise(v.from), precise(v.to)),
    };
  };
  const { answer, second, sentence } = result();

  const full = tank.heightCm - tank.waterGapCm;
  const surface = surfaceAreaCm2(tank);
  const drop = levelDropCm(once, surface);
  const example = lowering && state.assumed("from");

  const litres = (
    <NumberPhrase
      label={shared.waterVolume}
      hint={shared.waterVolumeHint}
      kind="volume"
      min={0.1}
      max={100_000}
      value={v.litres}
      onChange={(value) => set({ litres: value })}
    />
  );
  const ppm = (key: "from" | "to" | "tap", label: string, hint?: string) => (
    <NumberPhrase
      label={label}
      hint={hint}
      unit={shared.ppm}
      min={0}
      max={500}
      value={v[key]}
      onChange={(value) => set({ [key]: value })}
    />
  );

  return (
    <Workbench
      id="water-change"
      ctx={ctx}
      state={state}
      answer={answer}
      sentence={sentence}
      notes={[
        urgent !== null &&
          urgent.trapped !== null && {
            severity: "stop",
            text: `${urgent.trapped}. ${urgent.why}`,
            first: true,
          },
        urgent &&
          !urgent.trapped &&
          (v.every !== "today" || v.percent < urgent.percent) && {
            severity: "warn",
            text: text.todayFirst(fmtWater((v.litres * urgent.percent) / 100, prefs)),
            first: true,
          },
        example && {
          severity: "note",
          text: shared.example(`${precise(v.from)} ${shared.ppm}`, shared.tests.nitrate),
        },
        steps.length > 0 &&
          v.from > OLD_WATER_PPM && {
            severity: "warn",
            text: text.drifted(precise(OLD_WATER_PPM)),
          },
        urgent && v.every === "today" && !lowering && { severity: "note", text: refill },
        ownWater && drop > 0 && { severity: "note", text: text.drop(fmtLength(drop, prefs)) },
        settled !== null &&
          settled > defaults.to && { severity: "warn", text: text.high(precise(defaults.to)) },
      ]}
      modes={
        <Segmented
          label={text.goal}
          value={v.goal}
          onChange={(goal) => set({ goal })}
          options={[
            { value: "share", label: text.share },
            { value: "nitrate", label: text.nitrate },
          ]}
        />
      }
      hint={lowering ? text.tapHint : shared.waterVolumeHint}
      ask={
        lowering ? (
          <Sentence
            text={text.ask.nitrate}
            parts={{
              litres,
              from: ppm("from", text.from),
              to: ppm("to", text.to),
              tap: ppm("tap", text.tap, text.tapHint),
            }}
          />
        ) : (
          <Sentence
            text={text.ask.share}
            parts={{
              litres,
              percent: (
                <NumberPhrase
                  label={text.percent}
                  unit="%"
                  min={LEAST}
                  max={MOST}
                  step={5}
                  value={v.percent}
                  onChange={(value) => set({ percent: value })}
                />
              ),
              every: (
                <Choice
                  name={text.every}
                  now={text.routinesNow}
                  labels={text.routines}
                  options={urgent || v.every === "today" ? ["today", ...ROUTINES] : ROUTINES}
                  value={v.every}
                  onChange={(every) => set({ every })}
                />
              ),
            }}
          />
        )
      }
      picture={
        ownWater &&
        drop > 0 && (
          <TankSketch
            label={text.sketch}
            acrossCm={tank.lengthCm}
            heightCm={tank.heightCm}
            wasCm={full}
            levelCm={full - drop}
            bedCm={[design.scene.substrate.frontCm, design.scene.substrate.frontCm]}
            asset={design.scene.substrate.asset}
            gone={fmtLength(drop, prefs)}
            onLevel={
              lowering
                ? undefined
                : (cm) => {
                    const gone = (((full - cm) * surface) / 1000 / v.litres) * 100;
                    set({ percent: Math.round(Math.min(MOST, Math.max(LEAST, gone))) });
                  }
            }
          />
        )
      }
      extra={
        second ? (
          <Rows rows={[{ ...second, strong: true }]} />
        ) : (
          everyDays && (
            <Rows
              title={text.rows.title}
              rows={[
                { label: text.rows.month, value: fmtWater(change.litresPerMonth, prefs) },
                { label: text.rows.replaced, value: percent(change.replacedInFourWeeks) },
                settled !== null && {
                  label: text.rows.settled,
                  hint: text.rows.settledHint,
                  value: `${digits(Math.round(settled))} ${shared.ppm}`,
                },
              ]}
            />
          )
        )
      }
    />
  );
}

export function TopUp({ ctx }: { ctx: ToolContext }) {
  const text = copy.items["top-up"];
  const { prefs, design, kb } = ctx;
  const state = useToolState(model.topUp.spec, model.topUp.defaults(ctx));
  const { values: v, set } = state;
  const tank = { ...design.tank, lengthCm: v.lengthCm, widthCm: v.widthCm, lid: v.lid };
  const surface = surfaceAreaCm2(tank);
  const day =
    v.how === "estimate"
      ? evaporationLitres({ tank, water: { tempC: v.temp } }, kb ?? undefined)
      : (surface * v.drop) / 1000 / v.days;
  const week = day * 7;
  const drop = levelDropCm(week, surface);
  const full = tank.heightCm - tank.waterGapCm;
  const gh = settledHardness(v.gh, week, v.change);

  const side = (key: "lengthCm" | "widthCm", label: string) => (
    <NumberPhrase
      label={label}
      kind="length"
      min={1}
      max={1000}
      value={v[key]}
      onChange={(cm) => set({ [key]: cm })}
    />
  );
  const sides = {
    lengthCm: side("lengthCm", shared.length),
    widthCm: side("widthCm", shared.width),
  };
  const water = (
    <Choice
      name={text.water}
      now={text.watersNow}
      options={["tap", "pure"]}
      value={v.water}
      onChange={(next) => set({ water: next })}
    />
  );
  return (
    <Workbench
      id="top-up"
      ctx={ctx}
      state={state}
      answer={{ value: fmtWater(week, prefs), rest: text.rest }}
      sentence={text.sentence(fmtWater(day, prefs), fmtLength(drop, prefs))}
      notes={[
        v.water === "pure" && { severity: "note", text: text.pureNote },
        v.water === "tap" &&
          (Number.isFinite(gh)
            ? {
                severity: gh > v.gh * 1.5 ? "warn" : "note",
                text: text.tapNote(fmt("gh", v.gh, prefs), fmt("gh", gh, prefs)),
              }
            : { severity: "warn", text: text.tapEndless }),
      ]}
      modes={
        <Segmented
          label={text.how}
          value={v.how}
          onChange={(how) => set({ how })}
          options={[
            { value: "estimate", label: text.estimate },
            { value: "measured", label: text.measured },
          ]}
        />
      }
      ask={
        <>
          {v.how === "estimate" ? (
            <Sentence
              text={text.ask.estimate}
              parts={{
                ...sides,
                lid: (
                  <Either
                    name={shared.lid}
                    now={shared.lids}
                    value={v.lid}
                    onChange={(lid) => set({ lid })}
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
          ) : (
            <Sentence
              text={text.ask.measured}
              parts={{
                ...sides,
                drop: (
                  <NumberPhrase
                    label={text.drop}
                    kind="length"
                    min={0}
                    max={100}
                    step={0.1}
                    value={v.drop}
                    onChange={(value) => set({ drop: value })}
                  />
                ),
                days: (
                  <NumberPhrase
                    label={text.days}
                    unit={text.daysUnit}
                    min={1}
                    max={60}
                    value={v.days}
                    onChange={(days) => set({ days })}
                  />
                ),
              }}
            />
          )}{" "}
          {v.water === "tap" ? (
            <Sentence
              text={text.askWater.tap}
              parts={{
                water,
                gh: (
                  <NumberPhrase
                    label={text.gh}
                    kind="gh"
                    min={0}
                    max={40}
                    value={v.gh}
                    onChange={(value) => set({ gh: value })}
                  />
                ),
                change: (
                  <NumberPhrase
                    label={text.change}
                    kind="volume"
                    min={0}
                    max={100_000}
                    value={v.change}
                    onChange={(change) => set({ change })}
                  />
                ),
              }}
            />
          ) : (
            <Sentence text={text.askWater.pure} parts={{ water }} />
          )}
        </>
      }
      picture={
        <TankSketch
          label={text.sketch}
          acrossCm={v.lengthCm}
          heightCm={tank.heightCm}
          wasCm={full}
          levelCm={full - drop}
          bedCm={[design.scene.substrate.frontCm, design.scene.substrate.frontCm]}
          asset={design.scene.substrate.asset}
          gone={fmtLength(drop, prefs)}
          caption={text.caption}
        />
      }
    />
  );
}

/** Starting point when someone switches from pure water to their tap, in degrees. */
const TYPICAL_TAP = { tapGh: 12, tapKh: 8 };
const PURE = { tapGh: 0, tapKh: 0 };

export function Hardness({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.hardness;
  const { prefs } = ctx;
  const state = useToolState(model.hardness.spec, model.hardness.defaults(ctx));
  const { values: v, set } = state;
  const pure = v.tapGh === 0 && v.tapKh === 0;
  const mix = mixWater({
    litres: v.litres,
    tap: { gh: v.tapGh, kh: v.tapKh },
    target: { gh: v.gh, kh: v.kh },
    source: v.source,
  });
  const water = [
    { litres: mix.tapL, label: text.figures.tap },
    { litres: mix.roL, label: text.figures.ro },
  ].flatMap(({ litres, label }) =>
    litres > 0.05 ? [{ value: fmtWater(litres, prefs), label }] : [],
  );
  const salts = [
    { amount: mix.mixG, label: text.figures.mix },
    { amount: mix.gypsumG, label: text.figures.gypsum },
    { amount: mix.epsomG, label: text.figures.epsom },
    { amount: mix.sodaG, label: text.figures.soda },
  ].flatMap(({ amount, label }) => (amount > 0.005 ? [{ value: grams(amount), label }] : []));
  const untouched = water.length === 1 && !pure && salts.length === 0;
  /** What to measure out. The first that has to be mixed in is the answer. */
  const recipe = [...water, ...salts];
  const [main] = pure ? [...salts, ...water] : [...water.slice(1), ...salts, ...water];

  const degrees = (key: "gh" | "kh" | "tapGh" | "tapKh", label: string) => (
    <NumberPhrase
      label={label}
      kind={key === "gh" || key === "tapGh" ? "gh" : "kh"}
      min={0}
      max={40}
      value={v[key]}
      onChange={(value) => set({ [key]: value })}
    />
  );
  const start = (
    <Choice
      name={text.start}
      now={text.startsNow}
      options={["ro", "tap"]}
      value={pure ? "ro" : "tap"}
      onChange={(from) => set(from === "ro" ? PURE : TYPICAL_TAP)}
    />
  );
  const source = (
    <Choice
      name={text.source}
      now={text.sourcesNow}
      options={["mix", "gypsum"]}
      value={v.source}
      onChange={(next) => set({ source: next })}
    />
  );
  return (
    <Workbench
      id="hardness"
      ctx={ctx}
      state={state}
      hint={text.litresHint}
      answer={
        untouched || !main
          ? { value: text.answer.nothing, rest: text.answer.nothingRest }
          : { value: main.value, rest: text.answer.of(main.label) }
      }
      sentence={
        untouched
          ? text.nothing
          : text.sentence(fmtWater(v.litres, prefs), fmt("gh", v.gh, prefs), fmt("kh", v.kh, prefs))
      }
      notes={[
        v.gh < 1 && { severity: "warn", text: text.tooSoft },
        v.kh < 1 && { severity: "warn", text: text.noBuffer },
        mix.gypsumG > 0 && { severity: "note", text: text.gypsumNote },
        { severity: "note", text: text.slowly },
      ]}
      ask={
        <>
          <Sentence
            text={text.ask}
            parts={{
              litres: (
                <NumberPhrase
                  label={text.litres}
                  hint={text.litresHint}
                  kind="volume"
                  min={0.1}
                  max={100_000}
                  value={v.litres}
                  onChange={(litres) => set({ litres })}
                />
              ),
              gh: degrees("gh", text.gh),
              kh: degrees("kh", text.kh),
            }}
          />{" "}
          {pure ? (
            <Sentence text={text.askFrom.ro} parts={{ start, source }} />
          ) : (
            <Sentence
              text={text.askFrom.tap}
              parts={{
                start,
                source,
                tapGh: degrees("tapGh", text.tapGh),
                tapKh: degrees("tapKh", text.tapKh),
              }}
            />
          )}
        </>
      }
      readout={<Figures title={text.recipe} amounts={recipe} />}
    />
  );
}
