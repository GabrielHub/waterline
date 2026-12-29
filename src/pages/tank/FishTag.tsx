import { tank as copy } from "../../copy/tank";
import { useKb } from "../../data";
import { sentence } from "../../domain/names";
import { hungerWord } from "./animals";
import { useTank } from "./store";

/** Name of the animal under the pointer. A tap opens its card, so this never has to be reached. */
export function FishTag() {
  const kb = useKb();
  const info = useTank((s) => s.hovered);
  const quiet = useTank((s) => s.camera === "follow" || s.tool !== "none" || s.decorating);
  const species = info && kb?.speciesById.get(info.speciesId);
  if (!species || quiet) return null;
  const [x, y] = info.screen;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-10 transition-transform duration-100 ease-linear pointer-coarse:hidden"
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      <div className="pane absolute bottom-6 w-max -translate-x-1/2 rounded-md px-4 py-2 leading-tight shadow-float">
        <span className="font-semibold">{species.name}</span>
        <span className="block text-sm text-silt">
          {copy.animal.state(sentence(info.mood), hungerWord(info.hunger))}
        </span>
      </div>
    </div>
  );
}
