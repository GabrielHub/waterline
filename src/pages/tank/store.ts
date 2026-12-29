import { create } from "zustand";
import { persist } from "zustand/middleware";
import { sharedStorage } from "../../domain/storage";
import { useApp } from "../../domain/store";
import type { PlacedItem, SceneSpec, TankDesign, TankSpec } from "../../domain/types";
import type { CameraMode, FishInfo, SimController, SimEvents, Tool } from "../../sim/api";
import type { Section } from "./address";
import type { Placed } from "./decorate/offers";
import type { ScapeId } from "./decorate/scapes";
import { amend, emptyHistory, record, stepBack, stepForward } from "./history";
import type { History, Snapshot } from "./history";
import { loadingStart } from "./progress";
import type { LoadingState } from "./progress";

export type Food = Extract<Tool, { type: "feed" }>["food"];
export type Brush = Extract<Tool, { type: "sculpt" }>["brush"];
export type HandTool = "none" | "feed" | "touch" | "ink";
export type InkColour = "indigo" | "red" | "green" | "gold" | "violet";

export type Phase =
  | "loading"
  | "ready"
  /** The browser asks for little data, so the 3D view waits for a yes. */
  | "data-saver"
  /** This browser has no WebGL 2. */
  | "no-webgl"
  /** The graphics card dropped the picture. It usually comes back. */
  | "lost"
  /** The simulator threw while starting. */
  | "failed";

export interface Placing {
  kind: PlacedItem["kind"];
  asset: string;
  /** The plant it stands for. */
  plantId?: string;
  name: string;
  /** The plan has it already and only the tank does not, so there is nothing to ask. */
  planned?: boolean;
}

interface TankView {
  sim: SimController | null;
  phase: Phase;
  loading: LoadingState;
  /** Files of the scene that could not be loaded. */
  missing: number;

  tool: HandTool;
  camera: CameraMode;
  /** Species being followed. */
  followed: string | null;
  lampOn: boolean;

  /** Animal under the pointer. */
  hovered: FishInfo | null;
  /** Animal whose card is open. */
  picked: FishInfo | null;

  decorating: boolean;
  section: Section;
  placing: Placing | null;
  sculpting: Brush | null;
  brushCm: number;
  selection: SimEvents["select"];
  /** Undo steps belong to one tank. */
  history: History & { tankId: string };
  /** Placed while decorating, and not yet answered for in the plan. Newest last. */
  placed: readonly Placed[];
  /** Ready-made layout whose plants and substrate the plan could take over. */
  scape: ScapeId | null;
  /** Substrate chosen while decorating, and not yet answered for in the plan. */
  ground: string | null;
  /** Id of the tank that `placed`, `scape` and `ground` are about. */
  placedIn: string;
  /** Decorating ended, so a question about the plan that is still open is asked now. */
  asking: boolean;

  panel: "none" | "ask" | "help";
  /** Entry of the Ask history that the ask sheet shows. */
  asked: string | null;
  asleep: boolean;
  /** When the light and the sound go out. It runs on while the controls are shown or another page is open. */
  sleepTimer: { minutes: number; end: number } | null;
  /** A photo is being made, which takes a few seconds. */
  savingPhoto: boolean;
}

/** Everything the tank page needs while it is open. */
const START: TankView = {
  sim: null,
  phase: "loading",
  loading: loadingStart,
  missing: 0,
  tool: "none",
  camera: "orbit",
  followed: null,
  lampOn: true,
  hovered: null,
  picked: null,
  decorating: false,
  section: "scapes",
  placing: null,
  sculpting: null,
  brushCm: 9,
  selection: null,
  history: { ...emptyHistory, tankId: "" },
  placed: [],
  scape: null,
  ground: null,
  placedIn: "",
  asking: false,
  panel: "none",
  asked: null,
  asleep: false,
  sleepTimer: null,
  savingPhoto: false,
};

/** The questions about the plan that are still open. A reload must not lose them, and each tab decorates on its own. */
type Open = Pick<TankView, "placed" | "scape" | "ground" | "placedIn" | "asking">;
const OPEN = "waterline-open";
const openNow = ({ placed, scape, ground, placedIn, asking, decorating }: TankView): Open => ({
  placed,
  scape,
  ground,
  placedIn,
  asking: asking || decorating,
});
const openBefore = (): Partial<Open> => {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(OPEN) ?? "null") as Open | null;
    return Array.isArray(kept?.placed) ? kept : {};
  } catch {
    return {};
  }
};

export const useTank = create<TankView>()(() => ({ ...START, ...openBefore() }));
const set = useTank.setState;
const get = useTank.getState;

useTank.subscribe((now, before) => {
  const [open, was] = [openNow(now), openNow(before)];
  if ((Object.keys(open) as (keyof Open)[]).every((key) => open[key] === was[key])) return;
  try {
    window.sessionStorage.setItem(OPEN, JSON.stringify(open));
  } catch {
    // Without it a reload forgets the questions.
  }
});

/** Nothing outlives the visit but the questions about the plan, which are asked again on the way back, and the timer. */
export const resetTank = (): void =>
  set((s) => ({ ...START, ...openNow(s), sleepTimer: s.sleepTimer }), true);

/** A timer that ran out longer ago, while another page was open, has no effect any more. */
const TOO_LATE_MS = 60_000;

/** What the timer asks for now. Decorating shows that somebody is awake, so it waits for the end of that. */
export const sleepStep = (
  end: number,
  now: number,
  decorating: boolean,
): "wait" | "sleep" | "over" =>
  now < end || decorating ? "wait" : now - end > TOO_LATE_MS ? "over" : "sleep";

export const startSleepTimer = (minutes: number): void =>
  set({ sleepTimer: minutes > 0 ? { minutes, end: Date.now() + minutes * 60_000 } : null });

interface TankPrefs {
  introSeen: boolean;
  /** The 3D view was asked for although the browser saves data. */
  loadAnyway: boolean;
  food: Food;
  ink: InkColour;
  /** Show the water as the plan says it is. */
  realConditions: boolean;
  /** Quiet music while every control is hidden. */
  music: boolean;
}

export const useTankPrefs = create<TankPrefs>()(
  persist(
    (): TankPrefs => ({
      introSeen: false,
      loadAnyway: false,
      food: "flakes",
      ink: "indigo",
      realConditions: false,
      music: false,
    }),
    { name: "waterline-tank", version: 1, storage: sharedStorage("waterline-tank") },
  ),
);

export function endIntro(): void {
  useTankPrefs.setState({ introSeen: true });
}

/** The sample tank introduces itself once. */
export const useIntro = (): boolean => {
  const hasOwnTank = useApp((s) => s.hasOwnTank);
  const seen = useTankPrefs((s) => s.introSeen);
  return !hasOwnTank && !seen;
};

/** Ink is light passing through dye, so these are brighter than the interface palette. */
export const INK: Record<InkColour, string> = {
  indigo: "#2b3fd0",
  red: "#d0202e",
  green: "#1f9a56",
  gold: "#e0a01c",
  violet: "#8a35c4",
};

/** The one tool the simulator should have, given what the interface shows. */
export function toolFor(
  view: Pick<TankView, "decorating" | "placing" | "sculpting" | "brushCm" | "tool">,
  prefs: Pick<TankPrefs, "food" | "ink">,
): Tool {
  if (view.decorating) {
    if (view.sculpting) return { type: "sculpt", brush: view.sculpting, radiusCm: view.brushCm };
    if (view.placing) {
      const { kind, asset, plantId } = view.placing;
      return { type: "place", kind, asset, plantId };
    }
    return { type: "arrange" };
  }
  switch (view.tool) {
    case "feed":
      return { type: "feed", food: prefs.food };
    case "ink":
      return { type: "ink", colour: INK[prefs.ink] };
    case "touch":
      return { type: "touch" };
    case "none":
      return { type: "none" };
  }
}

export function chooseTool(tool: HandTool): void {
  set((s) => ({ tool: s.tool === tool ? "none" : tool, hovered: null, picked: null }));
}

export function setCamera(
  mode: CameraMode,
  target?: { speciesId?: string; instance?: number },
): void {
  const { sim } = get();
  if (!sim) return;
  set({ camera: mode, hovered: null, ...(mode === "follow" ? {} : { followed: null }) });
  sim.setCamera(mode, target);
}

export function follow(target: { speciesId: string; instance?: number }): void {
  set({ picked: null, tool: "none", followed: target.speciesId });
  setCamera("follow", target);
}

export function setLamp(on: boolean): void {
  set({ lampOn: on });
  get().sim?.setLamp(on);
}

// ---------------------------------------------------------------- decorate mode

export function openDecorate(section?: Section): void {
  set({
    decorating: true,
    ...(section ? { section } : {}),
    tool: "none",
    hovered: null,
    picked: null,
    panel: "none",
    asking: false,
  });
  if (get().camera !== "orbit") setCamera("orbit");
}

export function closeDecorate(): void {
  get().sim?.select(null);
  set({ decorating: false, placing: null, sculpting: null, selection: null, asking: true });
}

export function openSection(section: Section): void {
  get().sim?.select(null);
  set({ section, placing: null, sculpting: null });
}

export function startPlacing(placing: Placing | null): void {
  get().sim?.select(null);
  set({ placing, sculpting: null });
}

export const startSculpting = (brush: Brush | null): void => {
  get().sim?.select(null);
  set({ sculpting: brush, placing: null });
};

/** The part of a design that decorate mode changes and can undo. */
export type Decoration = Partial<Snapshot>;

const snapshot = ({ scene, tank }: TankDesign): Snapshot => ({ scene, tank });
const historyFor = (tankId: string): History =>
  get().history.tankId === tankId ? get().history : emptyHistory;

/** Changes the look of the active tank and remembers how it was. Give slider drags a `key` so each undoes as one step. */
export function decorate(
  change: (design: TankDesign) => Decoration,
  key: string | null = null,
): void {
  const { active, update } = useApp.getState();
  const before = active();
  update(change(before));
  const step = { before: snapshot(before), after: snapshot(active()) };
  const history = record(historyFor(before.id), step, key, Date.now());
  set({ history: { ...history, tankId: before.id } });
}

/** Brings the plan in line with a piece. What that changes in the tank goes back together with the piece. */
export function followInPlan(change: (design: TankDesign) => Partial<TankDesign>): void {
  const { active, update } = useApp.getState();
  const before = active();
  update(change);
  const step = { before: snapshot(before), after: snapshot(active()) };
  set({ history: { ...amend(historyFor(before.id), step), tankId: before.id } });
}

export const changeScene = (
  patch: Partial<SceneSpec> | ((scene: SceneSpec) => Partial<SceneSpec>),
  key?: string,
): void =>
  decorate(
    ({ scene }) => ({
      scene: { ...scene, ...(typeof patch === "function" ? patch(scene) : patch) },
    }),
    key,
  );

export const changeTank = (patch: Partial<TankSpec>): void =>
  decorate(({ tank }) => ({ tank: { ...tank, ...patch } }));

function travel(step: typeof stepBack): boolean {
  const { active, update } = useApp.getState();
  const now = active();
  const result = step(historyFor(now.id), snapshot(now));
  if (!result) return false;
  const [target, history] = result;
  update(target);
  set({ history: { ...history, tankId: now.id } });
  return true;
}

export const undo = (): boolean => travel(stepBack);
export const redo = (): boolean => travel(stepForward);

export const useCanUndo = (): boolean => {
  const tankId = useApp((s) => s.activeId);
  return useTank((s) => s.history.tankId === tankId && s.history.past.length > 0);
};
export const useCanRedo = (): boolean => {
  const tankId = useApp((s) => s.activeId);
  return useTank((s) => s.history.tankId === tankId && s.history.future.length > 0);
};

/** Names one kind of change to one item, so that turning it and then moving it are two steps to undo. */
function changeKey(
  before: readonly PlacedItem[],
  after: readonly PlacedItem[],
): string | undefined {
  if (before.length !== after.length) return undefined;
  const old = new Map(before.map((item) => [item.id, item]));
  for (const item of after) {
    const was = old.get(item.id);
    if (!was) return undefined;
    const changed = (Object.keys(item) as (keyof PlacedItem)[]).filter((k) => item[k] !== was[k]);
    if (changed.length) return `${item.id}:${changed.join()}`;
  }
  return undefined;
}

type OpenToPlan = Pick<TankView, "placed" | "scape" | "ground">;

/** Notes what the plan may have to follow. Whatever was open about another tank is forgotten. */
export function askAboutPlan(tankId: string, add: (now: OpenToPlan) => Partial<OpenToPlan>): void {
  set((s) => {
    const { placed, scape, ground } = s.placedIn === tankId ? s : START;
    const now = { placed, scape, ground };
    return { ...now, ...add(now), placedIn: tankId };
  });
}

/** The user added, moved or removed something in the 3D view. */
export function takeItems(items: PlacedItem[]): void {
  const { id, scene } = useApp.getState().active();
  const before = scene.items;
  const known = new Set(before.map((item) => item.id));
  const { placing, sim } = get();
  const added = items.find((item) => !known.has(item.id));
  // Turning or raising with the handles sends a stream of small changes to one item.
  changeScene({ items }, changeKey(before, items));
  if (!added) return;
  if (!placing?.planned) askAboutPlan(id, (s) => ({ placed: [...s.placed, added] }));
  // Plants go in by the group. Everything else is placed once and then adjusted.
  if (placing && placing.kind !== "plant") {
    set({ placing: null });
    // The simulator drops its selection when the tool changes, which happens after this event.
    queueMicrotask(() => sim?.select(added.id));
  }
}
