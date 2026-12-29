import clsx from "clsx";
import { useEffect, useMemo, useState } from "react";
import { tank as copy } from "../../../copy/tank";
import { useKb } from "../../../data";
import { defaultDesign } from "../../../domain/defaults";
import { useApp, useDesign } from "../../../domain/store";
import type { SceneSpec, TankDesign } from "../../../domain/types";
import { Button, TankSketch, toast } from "../../../ui";
import { useAssetIndex } from "../../../ui/figures/assetIndex";
import { askAboutPlan, decorate, undo, useTank } from "../store";
import { ListNote } from "./ListNote";
import { Bench, Shelf, ShelfGroup, Thing } from "./Shelf";
import { applyScape, emptyScene, scapePlants, SCAPES } from "./scapes";
import type { Scape } from "./scapes";

const words = copy.decorate.scapes;

/** The layouts differ in what grows and lies in them. The filter is the same in all. */
const withoutEquipment = (scene: SceneSpec): SceneSpec => ({
  ...scene,
  items: scene.items.filter(({ kind }) => kind !== "equipment"),
});

/** The drawings hold many pictures. All of them in one frame would stop the tank while the shelf comes up. */
const FIRST_MS = 260;
const NEXT_MS = 110;
function useOneByOne(count: number): number {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown >= count) return;
    const timer = window.setTimeout(() => setShown(shown + 1), shown ? NEXT_MS : FIRST_MS);
    return () => window.clearTimeout(timer);
  }, [shown, count]);
  return shown;
}

export function ScapeList() {
  const { tank, equipment } = useDesign();
  const kb = useKb();
  const decor = useAssetIndex("decor");
  // Drawn into an otherwise empty tank of the same size: what is in the real one makes no difference.
  const ready = useMemo(() => {
    if (!kb) return null;
    const blank: TankDesign = { ...defaultDesign(), livestock: [], tank, equipment };
    return SCAPES.map((scape) => ({
      scape,
      drawing: {
        ...blank,
        plants: scapePlants(scape, blank, kb).map(({ plant, count }) => ({
          plantId: plant.id,
          count,
        })),
        scene: withoutEquipment(applyScape(scape, blank, kb, (asset) => decor.has(asset))),
      },
    }));
  }, [kb, decor, tank, equipment]);

  const shown = useOneByOne(ready?.length ?? 0);
  if (!ready) return <ListNote>{words.loading}</ListNote>;

  const use = (scape: Scape) => {
    if (!kb) return;
    const design = useApp.getState().active();
    const scene = applyScape(scape, design, kb, (asset) => decor.has(asset));
    decorate(() => ({ scene }));
    askAboutPlan(design.id, () => ({
      placed: scene.items.filter(({ kind }) => kind === "hardscape" || kind === "decor"),
      scape: scape.id,
      ground: scene.substrate.asset,
    }));
    toast({ text: words.placed(words.list[scape.id].name), undo });
  };
  const clear = () => {
    decorate(({ scene }) => ({ scene: emptyScene(scene) }));
    useTank.setState({ placed: [], scape: null });
    toast({ text: words.cleared, undo });
  };

  return (
    <>
      <Shelf className="flex-1">
        <ShelfGroup label={copy.decorate.section.scapes} hideLabel>
          {ready.map(({ scape, drawing }, i) => {
            const { name, line } = words.list[scape.id];
            return (
              <Thing
                key={scape.id}
                aria-label={words.use(name)}
                name={name}
                detail={line}
                onClick={() => use(scape)}
                picture={
                  <TankSketch
                    design={drawing}
                    className={clsx(
                      "block h-[calc(var(--shelf)*0.96)] w-auto max-w-[calc(var(--shelf)*2.4)] transition-opacity duration-300",
                      i >= shown && "invisible opacity-0",
                    )}
                  />
                }
              />
            );
          })}
        </ShelfGroup>
      </Shelf>
      <Bench>
        <p>{words.intro}</p>
        <Button onClick={clear}>{words.clear}</Button>
      </Bench>
    </>
  );
}
