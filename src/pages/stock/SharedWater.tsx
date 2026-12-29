import { useState } from "react";
import { estimatedValues } from "../../copy/chemistry";
import { stockCopy } from "../../copy/stock";
import type { Kb } from "../../data";
import { parameterWindow } from "../../domain/compatibility";
import { listNames } from "../../domain/names";
import { waterAsRead } from "../../domain/readings";
import { stockRows } from "../../domain/stocking";
import type { Preferences, TankDesign } from "../../domain/types";
import { fmt, fmtRange } from "../../domain/units";
import { isMeasured } from "../../domain/water";
import { Button, RangeBar, Segmented, TextLink } from "../../ui";
import type { RangeRow } from "../../ui";
import { temperatureFix } from "./logic/fixes";
import { displayName } from "./logic/text";
import { applyWithUndo } from "./shared/undo";

const copy = stockCopy.water;
const PARAMETERS = ["tempC", "ph", "gh"] as const;
type Parameter = (typeof PARAMETERS)[number];
const QUANTITY = { tempC: "temp", ph: "ph", gh: "gh" } as const;

interface SharedWaterProps {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
}

/** The temperature, pH and hardness that the animals and plants have in common, against the tank's own. */
export function SharedWater({ design, kb, prefs }: SharedWaterProps) {
  const [shown, setShown] = useState<Parameter>("tempC");
  const water = waterAsRead(design);
  const everyone = parameterWindow(design, kb);
  const plants = parameterWindow({ ...design, livestock: [] }, kb);
  const kinds = design.plants.filter((p) => p.count > 0).length;

  const problem = (p: Parameter): "clash" | "off" | null => {
    const range = everyone[p];
    if (!range) return null;
    if (!range.overlaps) return "clash";
    return water[p] < range.low || water[p] > range.high ? "off" : null;
  };
  const animals = stockRows(design, kb);
  const rows: RangeRow[] = [
    ...animals.map(({ species }) => ({
      id: species.id,
      name: displayName(species.name),
      range: species[shown],
    })),
    // Plants are forgiving, so they share one row unless they already disagree among themselves.
    ...(plants[shown]?.overlaps
      ? [
          {
            id: "plants",
            name: copy.plants(kinds),
            range: [plants[shown].low, plants[shown].high] as const,
          },
        ]
      : []),
  ];

  if (!rows.length)
    return (
      <section className="mt-14">
        <h2 className="text-xl">{copy.title}</h2>
        <p className="mt-2 text-silt">{copy.empty}</p>
      </section>
    );

  const wrong = PARAMETERS.flatMap((p) => {
    const kind = problem(p);
    return kind ? [copy[kind](copy.names[p])] : [];
  });
  const fix = temperatureFix({ design, kb, prefs });
  const estimated = estimatedValues(
    (["ph", "gh"] as const).filter((key) => !isMeasured(design, key)),
  );
  return (
    <section className="mt-14">
      <h2 className="text-xl">{animals.length ? copy.title : copy.titlePlants}</h2>
      <p className="mt-1 max-w-[60ch] text-silt">
        {wrong.length
          ? wrong.join(" ")
          : (animals.length ? copy.allFine : copy.plantsFine)(
              listNames(PARAMETERS.map((p) => fmt(QUANTITY[p], water[p], prefs))),
            )}{" "}
        {estimated && (
          <>
            {estimated} <TextLink to="/plan#water">{copy.enter}</TextLink>.
          </>
        )}
      </p>
      <Segmented
        label={copy.pick}
        size="sm"
        className="mt-4"
        options={PARAMETERS.map((value) => ({ value, label: copy.tabs[value] }))}
        value={shown}
        onChange={setShown}
      />
      <RangeBar
        className="isolate mt-4"
        label={copy.tabs[shown]}
        rows={rows}
        value={water[shown]}
        format={(v) => fmt(QUANTITY[shown], v, prefs)}
        formatRange={(range) => fmtRange(QUANTITY[shown], range, prefs)}
      />
      {shown === "tempC" && fix && (
        <Button size="sm" className="mt-3" onClick={() => applyWithUndo(fix.patch, fix.done)}>
          {fix.label}
        </Button>
      )}
    </section>
  );
}
