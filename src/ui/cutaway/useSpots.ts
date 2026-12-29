import { useState } from "react";
import { arrange, placesKept } from "./layout";
import type { Shoal, Spot, TankBox } from "./layout";

interface Arranged {
  key: string;
  /** What the places stand in. Another tank, or the same one at another size, starts anew. */
  water: string;
  shoals: readonly Shoal[];
  spots: Spot[];
}

/** Settling the animals is the one costly step of the drawing, so it reruns only when its input has changed. */
export function useSpots(shoals: readonly Shoal[], box: TankBox, tank = ""): Spot[] {
  const [held, setHeld] = useState<Arranged | null>(null);
  const water = JSON.stringify([box, tank]);
  const key = JSON.stringify([shoals, water]);
  if (held?.key === key) return held.spots;
  const kept = held?.water === water ? placesKept(held.spots, held.shoals, shoals) : [];
  const spots = arrange(shoals, box, kept);
  setHeld({ key, water, shoals, spots });
  return spots;
}
