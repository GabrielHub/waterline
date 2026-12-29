import type { PlacedItem, SceneSpec, TankSpec } from "../../domain/types";

/** What decorate mode can change. Animals, water and equipment have their own undo where they are edited. */
export interface Snapshot {
  scene: SceneSpec;
  tank: TankSpec;
}

/** One change. Going back or forward repeats only this in the tank as it is by then. */
export interface Step {
  before: Snapshot;
  after: Snapshot;
}

export interface History {
  past: readonly Step[];
  future: readonly Step[];
  /** Changes with the same key in quick succession, such as one drag of a slider, undo as one. */
  key: string | null;
  at: number;
}

const KEEP = 80;
const MERGE_MS = 900;

export const emptyHistory: History = { past: [], future: [], key: null, at: 0 };

export function record(history: History, step: Step, key: string | null, now: number): History {
  const last = history.past.at(-1);
  const merges = last && key !== null && key === history.key && now - history.at < MERGE_MS;
  return {
    past: merges
      ? [...history.past.slice(0, -1), { before: last.before, after: step.after }]
      : [...history.past, step].slice(-KEEP),
    future: [],
    key,
    at: now,
  };
}

/** Another tank size moves the pieces a hair more or less than exactly. */
const rounded = (_: string, value: unknown): unknown =>
  typeof value === "number" ? Number(value.toFixed(6)) : value;
const same = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a, rounded) === JSON.stringify(b, rounded);

/** The change from `from` to `to`, field by field. A field that was changed since then stays as it is now. */
function fields<T extends object>(now: T, from: T, to: T): T {
  const next = { ...now };
  for (const key of Object.keys({ ...from, ...to }) as (keyof T)[])
    if (!same(from[key], to[key]) && same(now[key], from[key])) next[key] = to[key];
  return next;
}

/** The same for the pieces in the tank. Pieces that were added or removed since then stay so. */
function pieces(
  now: readonly PlacedItem[],
  from: readonly PlacedItem[],
  to: readonly PlacedItem[],
): PlacedItem[] {
  const old = new Map(from.map((item) => [item.id, item]));
  const goal = new Map(to.map((item) => [item.id, item]));
  const here = new Set(now.map(({ id }) => id));
  const kept = now.flatMap((item) => {
    const was = old.get(item.id);
    const next = goal.get(item.id);
    if (!was) return [item];
    return next ? [fields(item, was, next)] : [];
  });
  return [...kept, ...to.filter(({ id }) => !old.has(id) && !here.has(id))];
}

/** Pieces stand where they would if the tank had always had this size, as when the size is changed in Stock. */
function sized({ scene, tank }: Snapshot, { lengthCm, widthCm }: TankSpec): Snapshot {
  const kx = lengthCm / tank.lengthCm;
  const kz = widthCm / tank.widthCm;
  if (kx === 1 && kz === 1) return { scene, tank };
  const items = scene.items.map((item) => ({ ...item, x: item.x * kx, z: item.z * kz }));
  return { scene: { ...scene, items }, tank };
}

/** Makes one change in a tank that may have been changed elsewhere: in Stock, in Ask or in another tab. */
export function replay(now: Snapshot, before: Snapshot, after: Snapshot): Snapshot {
  const from = sized(before, now.tank);
  const to = sized(after, now.tank);
  if (same(now, from)) return to;
  const { substrate, stand, lamp, items } = now.scene;
  return {
    tank: fields(now.tank, from.tank, to.tank),
    scene: {
      ...fields(now.scene, from.scene, to.scene),
      substrate: fields(substrate, from.scene.substrate, to.scene.substrate),
      stand: fields(stand, from.scene.stand, to.scene.stand),
      lamp: fields(lamp, from.scene.lamp, to.scene.lamp),
      items: pieces(items, from.scene.items, to.scene.items),
    },
  };
}

/** Counts a further change as part of the newest step. */
export function amend(history: History, { before, after }: Step): History {
  const last = history.past.at(-1);
  if (!last) return history;
  const step = { before: last.before, after: replay(last.after, before, after) };
  return { ...history, past: [...history.past.slice(0, -1), step] };
}

/** The state to go back to and the history after doing so, or null when there is nothing to undo. */
export function stepBack(history: History, now: Snapshot): [Snapshot, History] | null {
  const step = history.past.at(-1);
  if (!step) return null;
  return [
    replay(now, step.after, step.before),
    { past: history.past.slice(0, -1), future: [step, ...history.future], key: null, at: 0 },
  ];
}

export function stepForward(history: History, now: Snapshot): [Snapshot, History] | null {
  const [step, ...future] = history.future;
  if (!step) return null;
  return [
    replay(now, step.before, step.after),
    { past: [...history.past, step], future, key: null, at: 0 },
  ];
}
