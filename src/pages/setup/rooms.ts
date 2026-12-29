import { useEffect, useState } from "react";

export interface RoomChoice {
  id: string;
  name: string;
}

const isRoom = (row: unknown): row is RoomChoice =>
  typeof row === "object" &&
  row !== null &&
  "id" in row &&
  typeof row.id === "string" &&
  "name" in row &&
  typeof row.name === "string";

/** Rooms that exist for the 3D view, from public/assets/rooms/index.json. Empty until known, or without the file. */
export function useRooms(): readonly RoomChoice[] {
  const [rooms, setRooms] = useState<readonly RoomChoice[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}assets/rooms/index.json`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : []))
      .then((rows: unknown) => {
        if (Array.isArray(rows)) setRooms(rows.filter(isRoom));
      })
      // Without the list the plan keeps its own room, which is not worth an error message.
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return rooms;
}
