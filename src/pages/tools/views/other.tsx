import { ArrowLeftRight } from "lucide-react";
import { Link } from "react-router";
import { tools as copy } from "../../../copy/tools";
import {
  convert,
  cToF,
  feedGrams,
  fToC,
  LIFE_STAGES,
  PINCH_G,
  startLengthCm,
  UNIT_KINDS,
  unitsOf,
} from "../../../domain/calculators";
import type { AnyUnit, UnitKind } from "../../../domain/calculators";
import { constantsFrom, dailyFood } from "../../../domain/chemistry";
import { countName, sentence as capital } from "../../../domain/names";
import { adultMassG } from "../../../domain/stocking";
import { fmtRange, fmtTempStep } from "../../../domain/units";
import type { Species } from "../../../data/schema";
import { Button, Segmented, SpeciesFigure } from "../../../ui";
import { libraryPath } from "../../library/lib/paths";
import type { ToolContext } from "../context";
import { digits, grams, precise, tenths } from "../format";
import * as model from "../model";
import { Choice } from "../parts/Choice";
import { Comfort } from "../parts/Comfort";
import { NumberPhrase } from "../parts/NumberPhrase";
import { Figures } from "../parts/Rows";
import { Sentence } from "../parts/Sentence";
import { Workbench } from "../parts/Workbench";
import { useToolState } from "../useToolState";
import { isBottomFeeder, namesWhere } from "../work";

export function Feeding({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.feeding;
  const { design, kb, animals } = ctx;
  const defaults = model.feeding.defaults(ctx);
  const state = useToolState(model.feeding.spec, defaults);
  const { values: v, set } = state;
  const wholeTank = v.who === "tank";
  const stage = wholeTank ? "adult" : v.stage;
  const rate = kb ? constantsFrom(kb).foodPerMass : 0;
  const massG = adultMassG({ kind: "fish", bodyShape: v.build, sizeCm: v.lengthCm });
  const day =
    kb && wholeTank
      ? dailyFood(design, kb).foodGPerDay
      : feedGrams({ count: v.count, massG, stage: v.stage, foodPerMass: rate });
  const empty = wholeTank && kb !== null && animals.length === 0;
  const bottom = wholeTank ? namesWhere(ctx, isBottomFeeder) : null;
  const heads = animals.reduce((sum, { count }) => sum + count, 0);

  const answer = () => {
    if (!kb) return { value: text.missing, rest: text.missingFigure };
    if (empty) return { value: text.emptyValue, rest: text.emptyFigure };
    return { value: grams(day), rest: text.rest };
  };
  const sentence = () => {
    if (!kb) return text.missingSentence;
    if (empty) return text.empty;
    const pinches = Math.round(day / PINCH_G);
    return [
      text.pinches(pinches),
      ...(pinches > 1 || stage !== "adult" ? [text.meals[stage]] : []),
      text.sentence,
    ].join(" ");
  };

  return (
    <Workbench
      id="feeding"
      ctx={ctx}
      state={state}
      hint={!wholeTank && stage !== "adult" ? text.lengthNowHint : undefined}
      answer={answer()}
      sentence={sentence()}
      notes={[
        bottom !== null && { severity: "note", text: text.bottom(bottom) },
        stage === "fry" && { severity: "note", text: text.fry },
      ]}
      modes={
        <Segmented
          label={text.who}
          value={v.who}
          onChange={(who) => set({ who })}
          options={[
            { value: "tank", label: text.tank },
            { value: "one", label: text.one },
          ]}
        />
      }
      ask={
        wholeTank ? (
          heads > 0 ? (
            text.ask.tank(text.animals(heads))
          ) : (
            text.nobody
          )
        ) : (
          <Sentence
            text={text.ask.one}
            parts={{
              count: (
                <NumberPhrase
                  label={text.count}
                  min={1}
                  max={10_000}
                  value={v.count}
                  onChange={(count) => set({ count: Math.max(1, Math.round(count)) })}
                />
              ),
              lengthCm: (
                <NumberPhrase
                  label={stage === "adult" ? text.length : text.lengthNow}
                  hint={stage === "adult" ? undefined : text.lengthNowHint}
                  kind="length"
                  min={0.5}
                  max={200}
                  value={v.lengthCm}
                  onChange={(lengthCm) => set({ lengthCm })}
                />
              ),
              build: (
                <Choice
                  name={text.build}
                  now={text.buildsNow}
                  labels={text.builds}
                  options={model.BUILDS}
                  value={v.build}
                  onChange={(build) => set({ build })}
                />
              ),
              stage: (
                <Choice
                  name={text.stage}
                  now={text.stagesNow}
                  labels={text.stages}
                  options={LIFE_STAGES}
                  value={v.stage}
                  onChange={(next) =>
                    set({ stage: next, lengthCm: startLengthCm(defaults.lengthCm, next) })
                  }
                />
              ),
            }}
          />
        )
      }
      readout={
        wholeTank &&
        day > 0 && (
          <section>
            <h2 className="title mb-6 text-xl">{text.rows.title}</h2>
            <ul className="space-y-2">
              {animals.map(({ species, count }) => {
                const food = feedGrams({
                  count,
                  massG: adultMassG(species),
                  stage: "adult",
                  foodPerMass: rate,
                });
                return (
                  <li
                    key={species.id}
                    className="grid grid-cols-[7rem_5.5rem_minmax(0,1fr)] items-center gap-x-4 md:grid-cols-[10rem_7rem_minmax(0,1fr)]"
                  >
                    <span className="flex h-20 items-center justify-center md:h-24">
                      <SpeciesFigure
                        species={species}
                        decorative
                        className="max-h-full w-auto max-w-full object-contain"
                      />
                    </span>
                    <span className="title text-right text-xl whitespace-nowrap md:text-2xl">
                      {grams(food)}
                    </span>
                    <Link
                      to={libraryPath("species", species.id)}
                      className="w-fit underline decoration-rim underline-offset-4 hover:decoration-ink"
                    >
                      {capital(countName(species, count))}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )
      }
    />
  );
}

/** Upper ends of the USGS bands for water hardness, in degrees. */
const HARDNESS_READINGS = [
  ["soft", 3.4],
  ["medium", 6.7],
  ["hard", 10],
  ["veryHard", Infinity],
] as const;

/** The two units people most often move between, for each kind. */
const USUAL_PAIR: Record<UnitKind, readonly [AnyUnit, AnyUnit]> = {
  volume: ["l", "usgal"],
  length: ["cm", "in"],
  weight: ["kg", "lb"],
  hardness: ["ppm", "deg"],
  conductivity: ["us", "tds5"],
};

/** Symbols keep their case at the start of a line: "mS/cm" and "MS/cm" are different units. */
const SYMBOLS: ReadonlySet<AnyUnit> = new Set(["ppm", "meq", "us", "ms", "tds5", "tds7"]);

export function Units({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.units;
  const singular: Partial<Record<AnyUnit, string>> = text.unitsOne;
  /** The value as shown, with its unit in the middle of a sentence. */
  const named = (shown: string, unit: AnyUnit) =>
    (shown === "1" ? singular[unit] : undefined) ?? text.units[unit];
  const label = (unit: AnyUnit) =>
    SYMBOLS.has(unit) ? text.units[unit] : capital(text.units[unit]);
  const state = useToolState(model.units.spec, model.units.defaults(ctx));
  const { values: v, set } = state;
  // A damaged link can pair units of different kinds. The usual pair stands in for them.
  const known = unitsOf(v.kind);
  const from = known.includes(v.from) ? v.from : USUAL_PAIR[v.kind][0];
  const to = known.includes(v.to) ? v.to : USUAL_PAIR[v.kind][1];
  const inUnit = (unit: AnyUnit) => precise(convert(v.kind, v.value, from, unit) ?? 0);
  const result = inUnit(to);
  const degrees = v.kind === "hardness" ? (convert("hardness", v.value, from, "deg") ?? 0) : null;
  const reading =
    degrees === null ? undefined : HARDNESS_READINGS.find(([, limit]) => degrees <= limit)?.[0];
  const labels = Object.fromEntries(known.map((unit) => [unit, label(unit)])) as Record<
    AnyUnit,
    string
  >;
  const amount = precise(v.value);
  return (
    <Workbench
      id="units"
      ctx={ctx}
      state={state}
      answer={{ value: result, rest: named(result, to) }}
      sentence={reading && text.hardness(text.readings[reading])}
      ask={
        <>
          <Sentence
            text={text.ask}
            parts={{
              kind: (
                <Choice
                  name={text.kind}
                  now={text.kindsNow}
                  labels={text.kinds}
                  options={UNIT_KINDS}
                  value={v.kind}
                  onChange={(kind) =>
                    set({ kind, from: USUAL_PAIR[kind][0], to: USUAL_PAIR[kind][1] })
                  }
                />
              ),
              value: (
                <NumberPhrase
                  label={text.value}
                  min={0}
                  max={1e9}
                  value={v.value}
                  onChange={(value) => set({ value })}
                />
              ),
              from: (
                <Choice
                  name={text.from}
                  now={{ ...text.units, [from]: named(amount, from) }}
                  labels={labels}
                  options={known}
                  value={from}
                  onChange={(unit) => set({ from: unit, to })}
                />
              ),
              to: (
                <Choice
                  name={text.to}
                  now={text.units}
                  labels={labels}
                  options={known}
                  value={to}
                  onChange={(unit) => set({ from, to: unit })}
                />
              ),
            }}
          />{" "}
          <Button
            icon={ArrowLeftRight}
            size="sm"
            onClick={() => set({ from: to, to: from })}
            className="align-middle max-md:my-1"
          >
            {text.swap}
          </Button>
        </>
      }
      extra={
        <Figures
          title={text.rows}
          amounts={known
            .filter((unit) => unit !== from && unit !== to)
            .map((unit) => ({ label: label(unit), value: inUnit(unit) }))}
        />
      }
    />
  );
}

/** Animals most people know, from cool water to warm. Those missing from the knowledge base are left out. */
const WELL_KNOWN = [
  "axolotl",
  "common-goldfish",
  "white-cloud-mountain-minnow",
  "zebra-danio",
  "neon-tetra",
  "guppy",
  "betta",
  "angelfish",
  "discus",
] as const;

/** Where most tropical fish overlap, C. */
const TROPICAL = [24, 26] as const;

export function Temperature({ ctx }: { ctx: ToolContext }) {
  const text = copy.items.temperature;
  const { kb, prefs, animals } = ctx;
  const state = useToolState(model.temperature.spec, model.temperature.defaults(ctx));
  const { values: v, set } = state;
  const own = animals.map((a) => a.species);
  const known = WELL_KNOWN.flatMap((id): Species[] => {
    const species = kb?.speciesById.get(id);
    return species && !own.includes(species) ? [species] : [];
  });
  const total = kb?.species.length ?? 0;
  const suited = kb?.species.filter((s) => v.c >= s.tempC[0] && v.c <= s.tempC[1]).length ?? 0;
  const comfort = (title: string, list: readonly Species[]) => (
    <Comfort
      title={title}
      species={list}
      celsius={v.c}
      prefs={prefs}
      range={(range) => fmtRange("temp", range, prefs)}
    />
  );
  return (
    <Workbench
      id="temperature"
      ctx={ctx}
      state={state}
      answer={
        prefs.temp === "F"
          ? { value: `${tenths(cToF(v.c))} °F`, rest: text.rest(`${tenths(v.c)} °C`) }
          : { value: `${tenths(v.c)} °C`, rest: text.rest(`${tenths(cToF(v.c))} °F`) }
      }
      sentence={
        total > 0
          ? text.sentence(digits(suited), digits(total))
          : text.general(fmtRange("temp", TROPICAL, prefs))
      }
      notes={[{ severity: "note", text: text.slowly(fmtTempStep(1, prefs, { atMost: true })) }]}
      ask={
        <Sentence
          text={text.ask}
          parts={{
            c: (
              <NumberPhrase
                label={text.c}
                unit="°C"
                min={-20}
                max={100}
                value={v.c}
                onChange={(c) => set({ c })}
              />
            ),
            f: (
              <NumberPhrase
                label={text.f}
                unit="°F"
                min={-4}
                max={212}
                value={Math.round(cToF(v.c) * 100) / 100}
                onChange={(f) => set({ c: fToC(f) })}
              />
            ),
          }}
        />
      }
    >
      {comfort(text.own, own)}
      {comfort(text.known, known)}
    </Workbench>
  );
}
