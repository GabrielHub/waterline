import { useEffect } from "react";
import { tank as copy } from "../../../copy/tank";
import { useApp, usePrefs } from "../../../domain/store";
import { fmtLength } from "../../../domain/units";
import { toast } from "../../../ui";
import { useLatest } from "../../../ui/hooks";
import { useAssetIndex } from "../../../ui/figures/assetIndex";
import { followInPlan, useTank } from "../store";
import { fitted } from "./fit";
import { sizeOf } from "./shelves";

/**
 * A piece that is larger than the tank goes in at the largest size that still fits, and the app says so. It is saved
 * at that size, because costs, weight and the water it displaces follow from it. One undo takes out both.
 */
export function useSizeThatFits(): void {
  const placed = useTank((s) => s.placed.at(-1));
  const hardscape = useAssetIndex("hardscape");
  const decor = useAssetIndex("decor");
  const prefs = useLatest(usePrefs());

  useEffect(() => {
    const design = useApp.getState().active();
    const item = placed && design.scene.items.find(({ id }) => id === placed.id);
    const entry = item && (item.kind === "decor" ? decor : hardscape).get(item.asset);
    const pose = entry && fitted(item, entry, design);
    if (!pose) return;
    followInPlan(({ scene }) => ({
      scene: {
        ...scene,
        items: scene.items.map((other) => (other.id === item.id ? { ...other, ...pose } : other)),
      },
    }));
    const { cm, side } = sizeOf(entry, pose.scale);
    const size = copy.decorate.catalogue[side](fmtLength(cm, prefs.current));
    toast({ text: copy.decorate.selected.placedSmaller(size) });
  }, [placed, hardscape, decor, prefs]);
}
