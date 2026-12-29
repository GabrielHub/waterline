import { Copy, Trash2 } from "lucide-react";
import { tank as copy } from "../../../copy/tank";
import { useKb } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import type { PlacedItem } from "../../../domain/types";
import { fmtLength } from "../../../domain/units";
import { Button, Slider } from "../../../ui";
import { useAssetIndex } from "../../../ui/figures/assetIndex";
import { adjust, LIMITS, wrapped } from "../adjust";
import { useTank } from "../store";
import { FOLDER_OF, namedItem } from "./shelves";
import { Thumb } from "./Thumb";

const words = copy.decorate.selected;
const DEGREES = 180 / Math.PI;
const degrees = (v: number) => words.degrees(Math.round(v));

/** The same changes as the handles in the tank, as sliders with numbers. */
function Values({ item }: { item: PlacedItem }) {
  const prefs = usePrefs();
  const fixed = useTank((s) => s.selection?.fixed) ?? [];
  const tilt = LIMITS.tilt[1] * DEGREES;
  return (
    <div className="grid content-start gap-x-10 gap-y-3 @3xl:grid-cols-2 @7xl:grid-cols-3">
      <Slider
        label={words.turn}
        value={Math.round(wrapped(item.rotY) * DEGREES)}
        min={-180}
        max={180}
        format={degrees}
        onChange={(v) => adjust(() => ({ rotY: v / DEGREES }))}
      />
      <Slider
        label={words.size}
        value={Math.round(item.scale * 100)}
        min={LIMITS.scale[0] * 100}
        max={LIMITS.scale[1] * 100}
        format={words.percent}
        onChange={(v) => adjust(() => ({ scale: v / 100 }))}
      />
      {!fixed.includes("y") && (
        <Slider
          label={words.height}
          value={Math.round(item.y * 200) / 2}
          min={LIMITS.y[0] * 100}
          max={LIMITS.y[1] * 100}
          step={0.5}
          format={(v) => fmtLength(v, prefs)}
          onChange={(v) => adjust(() => ({ y: v / 100 }))}
        />
      )}
      {!fixed.includes("tiltX") && (
        <>
          <Slider
            label={words.tiltSide}
            value={Math.round(item.tiltZ * DEGREES)}
            min={-Math.round(tilt)}
            max={Math.round(tilt)}
            format={degrees}
            onChange={(v) => adjust(() => ({ tiltZ: v / DEGREES }))}
          />
          <Slider
            label={words.tiltFront}
            value={Math.round(item.tiltX * DEGREES)}
            min={-Math.round(tilt)}
            max={Math.round(tilt)}
            format={degrees}
            onChange={(v) => adjust(() => ({ tiltX: v / DEGREES }))}
          />
        </>
      )}
    </div>
  );
}

interface InspectorProps {
  item: PlacedItem;
  onBack: () => void;
}

/** The thing in the tank instead of the shelf: its picture, and its measures as sliders. */
export function Inspector({ item, onBack }: InspectorProps) {
  const kb = useKb();
  const sim = useTank((s) => s.sim);
  const folder = FOLDER_OF[item.kind];
  const entry = useAssetIndex(folder).get(item.asset);
  const { name, similar } = namedItem(item, useDesign(), entry, kb);
  return (
    <section
      aria-label={words.title}
      className="flex min-w-0 flex-1 gap-8 overflow-y-auto overscroll-contain px-6 pt-2 pb-5 @max-3xl:flex-col @max-3xl:gap-4 @max-3xl:overflow-visible @max-3xl:px-5"
    >
      <div className="flex shrink-0 gap-6 @3xl:w-96 @7xl:w-120">
        {entry && (
          <Thumb
            folder={folder}
            entry={entry}
            className="h-[calc(var(--shelf)+1rem)] w-36 shrink-0 @max-3xl:h-20 @max-3xl:w-20 @7xl:w-48"
          />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-xl @max-3xl:text-lg">{name}</h2>
          {similar && <p className="mt-1 text-sm text-silt">{words.similar}</p>}
          {entry?.materialNote && (
            <p className="mt-1.5 text-sm text-silt @max-3xl:hidden">{entry.materialNote}</p>
          )}
          <Button size="sm" className="mt-4 @max-3xl:mt-2" onClick={onBack}>
            {words.back}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 @3xl:hidden">
        <Button icon={Copy} onClick={() => sim?.duplicateSelected()}>
          {words.duplicate}
        </Button>
        <Button icon={Trash2} onClick={() => sim?.deleteSelected()}>
          {words.remove}
        </Button>
      </div>
      <div className="min-w-0 flex-1">
        <Values item={item} />
        {entry?.materialNote && (
          <p className="mt-4 text-sm text-silt @3xl:hidden">{entry.materialNote}</p>
        )}
      </div>
    </section>
  );
}
