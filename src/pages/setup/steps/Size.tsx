import { useMemo } from "react";
import { setupCopy } from "../../../copy/setup";
import { tankFit } from "../../../domain/stocking";
import { SHOP_TANKS, shopName } from "../../../domain/tankSize";
import type { TankDesign } from "../../../domain/types";
import { CM_PER_IN, fmtLength, fmtVolume } from "../../../domain/units";
import { Checkbox, NumberField, Segmented, useIsPhone, useMedia } from "../../../ui";
import { TankShelf } from "../../shared/TankShelf";
import { tankSpec } from "../design";
import type { Dims, SetupForm } from "../form";
import type { StepProps } from "../parts/step";
import { fmtDims } from "../summary";

const copy = setupCopy.size;

const dims = (lengthCm: number, widthCm: number, heightCm: number): Dims => ({
  lengthCm,
  widthCm,
  heightCm,
});
const inches = (length: number, width: number, height: number): Dims =>
  dims(length * CM_PER_IN, width * CM_PER_IN, height * CM_PER_IN);

interface Preset {
  size: Dims;
  /** What shops call it, where that differs from the volume. */
  name?: string;
}
/** Sizes that shops sell everywhere, small to large. */
const METRIC_PRESETS: readonly Preset[] = [
  { size: dims(30, 30, 30) },
  { size: dims(45, 27, 30) },
  { size: dims(60, 30, 36) },
  { size: dims(80, 35, 45) },
  { size: dims(90, 45, 45) },
  { size: dims(120, 45, 60) },
  { size: dims(150, 60, 60) },
];
const US_PRESETS: readonly Preset[] = SHOP_TANKS.map((shop) => ({
  size: inches(...shop.inches),
  name: shopName(shop),
}));
/** What the fields start from: round numbers in the units on screen. */
const FIRST = {
  cm: { tank: dims(90, 45, 45), space: dims(90, 45, 50) },
  in: { tank: inches(36, 18, 18), space: inches(36, 18, 20) },
};
const HOSE_GAP_CM = 5;
const keyOf = (d: Dims): string => `${d.lengthCm}x${d.widthCm}x${d.heightCm}`;
const litres = (d: Dims): number => (d.lengthCm * d.widthCm * d.heightCm) / 1000;
/** Px to the cm on a wide screen, where up to a dozen sizes stand in two rows at most. */
const SHELF_SCALE = 1.54;
/** More than these do not stand in one row, and a short last row must not be spread over the whole width. */
const ONE_ROW = 9;
export function Size({ form, patch, design, kb, prefs }: StepProps) {
  const phone = useIsPhone();
  const wide = useMedia("(width >= 88rem)");
  const existing = form.start === "existing";
  const presets = prefs.volume === "gal" && prefs.length === "in" ? US_PRESETS : METRIC_PRESETS;
  const suited = useMemo(() => {
    const count = (size: Dims): number => {
      const probe: TankDesign = { ...design, tank: tankSpec(size, false) };
      return (kb?.species ?? []).filter((s) => tankFit(probe, s).workable).length;
    };
    return new Map(presets.map(({ size }) => [keyOf(size), kb ? count(size) : null]));
    // Only the size of the probe matters, so other changes to the design do not count again.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [kb, presets]);

  const modes: { value: SetupForm["sizeMode"]; label: string }[] = [
    { value: "preset", label: copy.preset },
    { value: "custom", label: copy.custom },
    ...(existing ? [] : [{ value: "space" as const, label: copy.space }]),
  ];
  const setMode = (sizeMode: SetupForm["sizeMode"]) => {
    const { tank, space } = FIRST[prefs.length];
    patch({
      sizeMode,
      // Fields need numbers to start from, and the drawing something to show.
      ...(sizeMode === "custom" && !form.tank ? { tank } : {}),
      ...(sizeMode === "space" && !form.space ? { space } : {}),
    });
  };

  const own = form.sizeMode === "space" ? form.space : form.tank;
  const setOwn = (size: Dims) =>
    patch(form.sizeMode === "space" ? { space: size } : { tank: size });
  const lid = existing && (
    <Checkbox
      label={copy.lid}
      hint={copy.lidHint}
      checked={form.lid}
      onChange={(next) => patch({ lid: next })}
    />
  );
  const shelved = form.sizeMode === "preset";

  return (
    <>
      {/* So close under the surface, small text needs the full ink. */}
      <Segmented
        label={copy.mode}
        options={modes}
        value={form.sizeMode}
        onChange={setMode}
        fill
        bright
        className="w-88"
      />
      {shelved && (
        <>
          <TankShelf
            legend={copy.presets}
            tanks={presets.map(({ size, name }) => {
              const n = suited.get(keyOf(size));
              return {
                id: keyOf(size),
                size,
                name: name ?? fmtVolume(litres(size), prefs),
                facts: [fmtDims(size, prefs), ...(typeof n === "number" ? [copy.kinds(n)] : [])],
              };
            })}
            value={form.tank && keyOf(form.tank)}
            onChange={(id) => patch({ tank: presets.find(({ size }) => keyOf(size) === id)?.size })}
            scale={phone ? 0.74 : wide ? SHELF_SCALE : 1.5}
            className={presets.length > ONE_ROW ? undefined : "min-[88rem]:justify-between"}
          />
          <p className="max-w-[60ch]">{copy.kindsMean}</p>
        </>
      )}
      {!shelved && own && (
        <div>
          <div className="grid max-w-lg grid-cols-[repeat(auto-fit,minmax(min(6rem,100%),1fr))] gap-3">
            <NumberField
              key={`${form.sizeMode}-l`}
              label={copy.length}
              kind="length"
              min={15}
              max={300}
              value={own.lengthCm}
              onChange={(lengthCm) => setOwn({ ...own, lengthCm })}
              className="justify-end"
            />
            <NumberField
              key={`${form.sizeMode}-w`}
              label={copy.width}
              kind="length"
              min={12}
              max={150}
              value={own.widthCm}
              onChange={(widthCm) => setOwn({ ...own, widthCm })}
              className="justify-end"
            />
            <NumberField
              key={`${form.sizeMode}-h`}
              label={copy.height}
              kind="length"
              min={15}
              max={120}
              value={own.heightCm}
              onChange={(heightCm) => setOwn({ ...own, heightCm })}
              className="justify-end"
            />
          </div>
          {form.sizeMode === "space" && (
            <p className="mt-4 max-w-[52ch]">{copy.spaceHint(fmtLength(HOSE_GAP_CM, prefs))}</p>
          )}
        </div>
      )}
      {lid}
    </>
  );
}
