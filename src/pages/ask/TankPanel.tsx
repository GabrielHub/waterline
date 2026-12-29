import type { Answer } from "../../advisor";
import { ask as copy } from "../../copy/ask";
import type { Kb } from "../../data";
import { waterLitres } from "../../domain/geometry";
import { listNames } from "../../domain/names";
import { stocking } from "../../domain/stocking";
import { usePrefs } from "../../domain/store";
import type { TankDesign } from "../../domain/types";
import { fmt, fmtLength, fmtTemp, fmtWater } from "../../domain/units";
import { Cutaway, Disclosure, Segmented, TextLink } from "../../ui";
import { previewOf } from "./changes";
import { clashes } from "./headline";
import { nameAnimals, withLabel } from "./proposals";
import { StockingFigure } from "./StockingLine";
import { testedWater } from "./tested";

interface TankPanelProps {
  design: TankDesign;
  kb: Kb | null;
  /** The tank with the change an answer is about, to be drawn in its place. */
  change: TankDesign | null;
  maxHeight: number;
  /** Its water line is the surface of the page. */
  afloat?: boolean;
  /** The answer beside it. */
  answer?: Answer | null;
  /** Only the drawing. The level is told elsewhere. */
  bare?: boolean;
}

/** The tank to scale, with the change an answer is about swimming in it, and how full it is. */
export function TankPanel({
  design,
  kb,
  change,
  maxHeight,
  afloat,
  answer,
  bare = false,
}: TankPanelProps) {
  const shown = change ? previewOf(design, change) : { design, added: [] };
  const drawing = (
    <Cutaway
      design={shown.design}
      preview={shown.added}
      kb={kb}
      needsNote={false}
      maxHeight={maxHeight}
      afloat={afloat}
    />
  );
  if (bare || !kb) return drawing;
  const now = stocking(design, kb);
  const then = change ? stocking(change, kb) : now;
  return (
    <div>
      {drawing}
      {!(answer && clashes(answer, then.band)) && (
        <StockingFigure
          before={now.percent}
          after={then.percent}
          band={then.band}
          // On phones there are two lines before a change is made and one after. The buttons below must not move.
          className="mt-2 min-h-12 max-sm:min-h-17"
        />
      )}
    </div>
  );
}

interface TankSwitchProps {
  design: TankDesign;
  kb: Kb;
  change: TankDesign;
  /** The drawing shows the change. */
  on: boolean;
  onChange: (on: boolean) => void;
}

/** Shows the tank without the change again. */
export function TankSwitch({ design, kb, change, on, onChange }: TankSwitchProps) {
  return (
    <Segmented
      label={copy.tank.view}
      value={on ? "change" : "now"}
      onChange={(next) => onChange(next === "change")}
      options={[
        { value: "now", label: copy.tank.now },
        { value: "change", label: withLabel(design, change, kb) ?? copy.tank.preview },
      ]}
    />
  );
}

/** How full the tank is, without a drawing. */
export function TankLevel({ design, kb }: { design: TankDesign; kb: Kb }) {
  const { percent, band } = stocking(design, kb);
  return <StockingFigure before={percent} after={percent} band={band} />;
}

interface TankFactsProps {
  design: TankDesign;
  kb: Kb | null;
  className?: string;
}

/** The facts every answer starts from, and where to correct them. */
export function TankFacts({ design, kb, className }: TankFactsProps) {
  const prefs = usePrefs();
  const { tank, water } = design;
  const size = [tank.lengthCm, tank.widthCm, tank.heightCm].map((cm) => fmtLength(cm, prefs));
  const plants = design.plants.reduce((sum, row) => sum + row.count, 0);
  const { state, tested } = testedWater(design);
  const rows = [
    [copy.tank.size, copy.tank.sizeValue(size, fmtWater(waterLitres(design), prefs))],
    [
      copy.tank.values,
      copy.tank.waterValue(
        [
          fmtTemp(water.tempC, prefs),
          fmt("ph", water.ph, prefs),
          fmt("gh", water.gh, prefs),
          fmt("kh", water.kh, prefs),
        ],
        copy.tank.waterNote[state](listNames(tested.map((key) => copy.chemistry[key]))),
      ),
    ],
    [
      copy.tank.animals,
      design.livestock.length ? kb && nameAnimals(design.livestock, kb) : copy.tank.none,
    ],
    [copy.tank.plants, copy.tank.plantsValue(plants)],
  ];
  return (
    <Disclosure summary={copy.tank.used} className={className}>
      <dl className="grid max-w-[60ch] gap-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-4">
            <dt className="w-20 shrink-0 text-silt">{label}</dt>
            <dd className="min-w-0">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
        <TextLink to="/stock">{copy.tank.editStock}</TextLink>
        <TextLink to="/plan">{copy.tank.editPlan}</TextLink>
      </p>
    </Disclosure>
  );
}
