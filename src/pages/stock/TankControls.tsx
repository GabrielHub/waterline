import { useId, useMemo, useState } from "react";
import { stockCopy } from "../../copy/stock";
import { useApp, useDesign, usePrefs } from "../../domain/store";
import type { FilterStrength, PlantLevel, StockingMethod } from "../../domain/types";
import { tankInSentence } from "../../domain/tankSize";
import { fmtVolume, fromDisplay, toDisplay, unitLabel } from "../../domain/units";
import { Button, ChoicePhrase, Phrase, useIsPhone } from "../../ui";
import { TankShelf } from "../shared/TankShelf";
import { HelpContext } from "../tools/parts/help";
import type { HelpLine } from "../tools/parts/help";
import { NumberPhrase } from "../tools/parts/NumberPhrase";
import { Sentence } from "../tools/parts/Sentence";
import {
  currentQuickSize,
  dimsForVolume,
  litresOf,
  QUICK_SIZES,
  resizeTank,
  TANK_LIMITS,
} from "./logic/tankSize";
import type { TankDims } from "./logic/tankSize";

const copy = stockCopy.tank;

const options = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
const FILTERS = options<FilterStrength>(copy.filters);
const PLANTS = options<PlantLevel>(copy.plantLevels);
const METHODS = options<StockingMethod>(copy.methods);

type Unit = keyof typeof QUICK_SIZES;
/** Px to the cm, so that the six stand in two rows, and on a phone the largest has room beside its name. */
const SHELF_SCALE: Record<Unit, { wide: number; phone: number }> = {
  gal: { wide: 1.2, phone: 0.52 },
  L: { wide: 2.2, phone: 1.05 },
};
const UNITS = options<Unit>(copy.units);

/** The size of the tank as a sentence whose figures can be typed over, and the sizes that shops sell under it. */
function SizePanel() {
  const design = useDesign();
  const prefs = usePrefs();
  const phone = useIsPhone();
  const { update, setPrefs } = useApp.getState();
  const { tank } = design;
  // Every size starts from the tank as the panel found it, so typing "200" leaves nothing of a 2 litre tank behind.
  const [found] = useState(design);
  const [shape, setShape] = useState<TankDims>(tank);
  const line = useId();
  const [error, setError] = useState<{ figure: string; text: string } | null>(null);
  const help = useMemo<HelpLine>(
    () => ({
      id: line,
      say: (figure, said) =>
        setError((now) =>
          said?.error
            ? { figure, text: `${said.label}. ${said.error}` }
            : now?.figure === figure
              ? null
              : now,
        ),
    }),
    [line],
  );
  // One decimal in the unit on screen. Nobody measures a tank more closely.
  const volumeOf = (dims: TankDims): number =>
    fromDisplay("volume", Math.round(toDisplay("volume", litresOf(dims), prefs) * 10) / 10, prefs);

  const resize = ({ lengthCm, widthCm, heightCm }: TankDims) =>
    update((d) => resizeTank(d.id === found.id ? found : d, { lengthCm, widthCm, heightCm }));
  const dim = (key: keyof TankDims, label: string) => (
    <NumberPhrase
      label={label}
      kind="length"
      min={TANK_LIMITS[key][0]}
      max={TANK_LIMITS[key][1]}
      value={tank[key]}
      onChange={(value) => {
        const { lengthCm, widthCm, heightCm } = tank;
        const dims = { lengthCm, widthCm, heightCm, [key]: value };
        setShape(dims);
        resize(dims);
      }}
    />
  );
  const sizes = QUICK_SIZES[prefs.volume];
  const dimText = (dims: TankDims) =>
    `${[dims.lengthCm, dims.widthCm, dims.heightCm]
      .map((cm) => Math.round(toDisplay("length", cm, prefs)))
      .join(" x ")} ${unitLabel("length", prefs)}`;

  return (
    <div className="space-y-6">
      <div>
        <HelpContext value={help}>
          <div role="group" aria-label={copy.size} className="title sentence text-lg">
            <Sentence
              text={copy.sizeSentence}
              parts={{
                length: dim("lengthCm", copy.length),
                width: dim("widthCm", copy.width),
                height: dim("heightCm", copy.height),
                volume: (
                  <NumberPhrase
                    label={copy.volume}
                    kind="volume"
                    min={TANK_LIMITS.litres[0]}
                    max={TANK_LIMITS.litres[1]}
                    value={volumeOf(tank)}
                    onChange={(litres) =>
                      resize(litres === volumeOf(shape) ? shape : dimsForVolume(shape, litres))
                    }
                  />
                ),
                unit: (
                  <ChoicePhrase
                    label={copy.change(copy.unit, copy.unitsNow[prefs.volume])}
                    options={UNITS}
                    value={prefs.volume}
                    onChange={(volume) => setPrefs({ volume })}
                  >
                    {copy.unitsNow[prefs.volume]}
                  </ChoicePhrase>
                ),
              }}
            />
          </div>
        </HelpContext>
        <p id={line} className="mt-1.5 text-sm text-silt">
          {error ? (
            <span role="alert" className="font-medium text-cardinal">
              {error.text}
            </span>
          ) : (
            copy.keepsItems
          )}
        </p>
      </div>
      <TankShelf
        legend={copy.quick}
        tanks={sizes.map((size) => ({
          id: size.id,
          size,
          name: fmtVolume(size.litres, prefs),
          facts: [dimText(size)],
        }))}
        value={currentQuickSize(design, prefs.volume)?.id ?? null}
        onChange={(id) => {
          const size = sizes.find((s) => s.id === id);
          if (!size) return;
          setShape(size);
          resize(size);
        }}
        scale={SHELF_SCALE[prefs.volume][phone ? "phone" : "wide"]}
      />
    </div>
  );
}

/** "Counted by waste load", in the sentence about the tank and where the levels are explained. */
export function MethodPhrase() {
  const { stockingMethod } = useDesign();
  const update = useApp((s) => s.update);
  const method = copy.methodsNow[stockingMethod];
  return (
    <>
      {copy.sentence.method}{" "}
      <ChoicePhrase
        label={copy.change(copy.methodName, method)}
        options={METHODS}
        value={stockingMethod}
        onChange={(next) => update({ stockingMethod: next })}
      >
        {method}
      </ChoicePhrase>
    </>
  );
}

/**
 * Everything that decides how much the tank can hold, as a sentence with parts that can be changed. `short` leaves out
 * how it is counted, which is a detail of the level.
 */
export function TankSentence({ short }: { short: boolean }) {
  const design = useDesign();
  const prefs = usePrefs();
  const update = useApp((s) => s.update);
  const { sentence } = copy;
  const volume = tankInSentence(design.tank, prefs);
  const animals = design.livestock.reduce((sum, l) => sum + l.count, 0);
  const filter = copy.filtersNow[design.equipment.filterStrength];
  const plants = copy.plantsNow[design.plantLevel];
  return (
    <div
      role="group"
      aria-label={copy.controls}
      className="title max-w-[26em] sentence text-xl max-md:text-lg"
    >
      {sentence.animals(animals)}{" "}
      <Phrase
        label={copy.sizeButton(volume)}
        className="w-[40rem] p-6"
        sheet={copy.size}
        footer={(close) => (
          <Button variant="primary" onClick={close}>
            {copy.done}
          </Button>
        )}
        panel={() => <SizePanel />}
      >
        {volume}
      </Phrase>
      {sentence.filter}{" "}
      <ChoicePhrase
        label={copy.change(copy.filterName, filter)}
        options={FILTERS}
        value={design.equipment.filterStrength}
        onChange={(filterStrength) =>
          update((d) => ({ equipment: { ...d.equipment, filterStrength } }))
        }
      >
        {filter}
      </ChoicePhrase>{" "}
      {sentence.plants}{" "}
      <ChoicePhrase
        label={copy.change(copy.plantsName, plants)}
        options={PLANTS}
        value={design.plantLevel}
        onChange={(plantLevel) => update({ plantLevel })}
      >
        {plants}
      </ChoicePhrase>
      .
      {!short && (
        <span className="text-silt">
          {" "}
          <MethodPhrase />.
        </span>
      )}
    </div>
  );
}
