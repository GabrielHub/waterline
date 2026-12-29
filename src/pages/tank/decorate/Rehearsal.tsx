import type { PlacedItem } from "../../../domain/types";
import { useTank } from "../store";
import { Decorate } from "./Decorate";
import { Ring } from "./Handles";

/** Any piece: only how its handles look counts here. */
const PIECE: PlacedItem = {
  id: "rehearsal",
  kind: "hardscape",
  asset: "",
  x: 0,
  y: 0,
  z: 0,
  rotY: 0,
  tiltX: 0,
  tiltZ: 0,
  scale: 1,
  seed: 0,
};

/**
 * The first time a browser paints a drawing or a soft shadow it has to write a program for it, and the whole window
 * stands still meanwhile: 0.8 s for the shelves, 0.2 s for the handles just as a first stone lands. So they are painted
 * once behind the water of the loading screen, where nobody can see or reach them: first on the move and then at rest,
 * because letters that move are painted by a program of their own.
 */
export function Rehearsal() {
  const now = useTank((s) => s.phase === "loading" && s.loading.loaded > 0);
  return now ? (
    <div
      inert
      aria-hidden
      className="absolute inset-0 transition-transform duration-1800 starting:translate-x-2"
    >
      <Decorate />
      <Ring selection={{ item: PIECE, screen: [200, 300] }} tuned={false} onTune={() => {}} />
    </div>
  ) : null;
}
