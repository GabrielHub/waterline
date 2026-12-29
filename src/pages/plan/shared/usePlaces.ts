import { useState } from "react";
import type { PlantRow } from "../logic/planting";

export interface Place {
  row: PlantRow;
  /** It was put in while somebody was looking. */
  planted: boolean;
  /** It was taken out, and keeps its place until it has left the picture. */
  gone: boolean;
}

/** The places in the bed: those of the plan, and for a moment those that were in it until now. */
export function usePlaces(rows: readonly PlantRow[]): {
  places: readonly Place[];
  forget: (plantId: string) => void;
} {
  const [seen, setSeen] = useState({
    rows,
    places: rows.map((row): Place => ({ row, planted: false, gone: false })),
  });
  if (seen.rows !== rows) {
    const was = new Map(seen.places.map((place) => [place.row.plant.id, place]));
    const has = new Set(rows.map(({ plant }) => plant.id));
    const places = rows.map((row): Place => {
      const before = was.get(row.plant.id);
      return { row, planted: before?.planted ?? true, gone: false };
    });
    for (const [at, place] of seen.places.entries())
      if (!has.has(place.row.plant.id))
        places.splice(at, 0, { ...place, row: { ...place.row, count: 0 }, gone: true });
    setSeen({ rows, places });
  }
  const forget = (plantId: string) =>
    setSeen((now) => ({
      ...now,
      places: now.places.filter((place) => !place.gone || place.row.plant.id !== plantId),
    }));
  return { places: seen.places, forget };
}
