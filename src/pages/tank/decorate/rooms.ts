import { useCallback, useEffect, useState } from "react";

export interface Room {
  id: string;
  name: string;
  description?: string;
  /** Material of the stand the room was designed around. */
  standSuggestion?: string;
}

const BASE = `${import.meta.env.BASE_URL}assets/rooms/`;
/** Rooms to look for while there is no index of them. */
const KNOWN = ["study"];

const isRoom = (row: unknown): row is Room =>
  typeof row === "object" &&
  row !== null &&
  "id" in row &&
  typeof row.id === "string" &&
  "name" in row &&
  typeof row.name === "string";

/** Null for a missing file, which development servers answer with a page instead of an error. Throws when offline. */
async function read(path: string): Promise<unknown> {
  const response = await fetch(BASE + path);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${path} answered with ${response.status}.`);
  return response.json().catch(() => null);
}

export interface RoomList {
  status: "loading" | "ready" | "failed";
  rooms: readonly Room[];
}
const LOADING: RoomList = { status: "loading", rooms: [] };

let pending: Promise<RoomList> | null = null;

async function loadRooms(): Promise<readonly Room[]> {
  const index = await read("index.json");
  if (Array.isArray(index)) return index.filter(isRoom);
  return (await Promise.all(KNOWN.map((id) => read(`${id}/room.json`)))).filter(isRoom);
}

/** Loads the rooms once. After a failure the next call tries again. */
export function roomList(): Promise<RoomList> {
  pending ??= loadRooms().then(
    (rooms): RoomList => ({ status: "ready", rooms }),
    (cause: unknown): RoomList => {
      console.error("The rooms did not load.", cause);
      pending = null;
      return { status: "failed", rooms: [] };
    },
  );
  return pending;
}

/** The rooms the tank can stand in, and another try when they did not load. */
export function useRooms(): RoomList & { retry: () => void } {
  const [list, setList] = useState(LOADING);
  const [tries, setTries] = useState(0);
  const retry = useCallback(() => {
    setList(LOADING);
    setTries((n) => n + 1);
  }, []);
  useEffect(() => {
    let live = true;
    void roomList().then((found) => {
      if (live) setList(found);
    });
    return () => {
      live = false;
    };
  }, [tries]);
  return { ...list, retry };
}

export const roomPicture = (id: string): string => `${BASE}${id}/thumb.webp`;
