import { Fragment } from "react";
import type { Answer } from "../../advisor";
import { ask as copy } from "../../copy/ask";
import { waterLitres } from "../../domain/geometry";
import { listNames } from "../../domain/names";
import { usePrefs } from "../../domain/store";
import type { Preferences, TankDesign } from "../../domain/types";
import { fmt, fmtTemp, fmtWater } from "../../domain/units";
import { Button, Disclosure, SourceList, TextLink } from "../../ui";
import type { Entry } from "./history";
import { PRINTED } from "./Numbers";
import { libraryPath } from "./proposals";
import { testedWater } from "./tested";

const total = (rows: readonly { count: number }[]): number =>
  rows.reduce((sum, row) => sum + row.count, 0);

function when(iso: string): string {
  const date = new Date(iso);
  return date.toDateString() === new Date().toDateString()
    ? copy.basis.today(date.toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" }))
    : copy.basis.on(date.toLocaleDateString("en", { day: "numeric", month: "long" }));
}

/** Keeps a number on the same line as its unit. */
const unbroken = (amount: string): string => amount.replaceAll(" ", "\u00a0");

function tankLine(tank: TankDesign, time: string, prefs: Preferences): string {
  const { water } = tank;
  return copy.basis.tank({
    name: tank.name,
    time,
    size: unbroken(fmtWater(waterLitres(tank), prefs)),
    water: [
      fmtTemp(water.tempC, prefs),
      fmt("ph", water.ph, prefs),
      fmt("gh", water.gh, prefs),
    ].map(unbroken),
    animals: total(tank.livestock),
    plants: total(tank.plants),
  });
}

/** Where the pH and general hardness in that sentence come from. */
function waterLine(tank: TankDesign): string {
  const { state, tested, rest } = testedWater(tank, ["ph", "gh"]);
  const names = (keys: typeof tested) => listNames(keys.map((key) => copy.chemistry[key]));
  return copy.basis.water[state](names(tested), names(rest));
}

/** An answer about a tank that has changed since then may no longer hold. Asking again comes before all it offers. */
export function MovedOn({ onAsk }: { onAsk: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <p className="text-lg">{copy.basis.changed}</p>
      <Button variant="primary" onClick={onAsk}>
        {copy.thread.askAgain}
      </Button>
    </div>
  );
}

/** What the answer rests on: the tank at that moment, who worked it out, and the records and references used. */
export function Basis({ entry, answer }: { entry: Entry; answer: Answer }) {
  const prefs = usePrefs();
  const { tank } = entry;
  return (
    <Disclosure look="heading" summary={copy.basis.title} className={PRINTED}>
      <div className="max-w-[68ch] space-y-3">
        <p>
          {tankLine(tank, when(entry.askedAt), prefs)} {waterLine(tank)} {copy.basis[answer.by]}
        </p>
        {answer.sources.length > 0 && (
          <p>
            {copy.basis.library}{" "}
            {answer.sources.map((source, index) => (
              <Fragment key={`${source.kind}/${source.id}`}>
                {index > 0 && ", "}
                <TextLink
                  to={libraryPath(source.kind, source.id)}
                  className="max-md:inline-block max-md:py-1.5"
                >
                  {source.title}
                </TextLink>
                {source.confidence === "low" && ` ${copy.basis.thin}`}
              </Fragment>
            ))}
            .
          </p>
        )}
        <SourceList sources={answer.sources.flatMap((source) => source.links)} />
      </div>
    </Disclosure>
  );
}
