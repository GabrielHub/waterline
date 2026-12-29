import { create } from "zustand";
import { persist } from "zustand/middleware";
import { defaultDesign } from "./defaults";
import { freeTankName } from "./names";
import { joinRecords, sharedStorage } from "./storage";
import { withKnownSubstrate } from "./substrate";
import type { Livestock, PlacedItem, Preferences, SceneSpec, TankDesign } from "./types";

interface AppState {
  designs: Record<string, TankDesign>;
  activeId: string;
  /** False until the user finishes setup or edits the sample tank. */
  hasOwnTank: boolean;
  prefs: Preferences;
  active: () => TankDesign;
  update: (patch: Partial<TankDesign> | ((d: TankDesign) => Partial<TankDesign>)) => void;
  updateScene: (patch: Partial<SceneSpec>) => void;
  setItems: (items: PlacedItem[]) => void;
  setCount: (speciesId: string, count: number, extra?: Partial<Livestock>) => void;
  setPlantCount: (plantId: string, count: number) => void;
  /** Returns the name it is kept under, which has a number behind it when another tank already uses the name. */
  add: (design: TankDesign, makeActive?: boolean) => string;
  remove: (id: string) => void;
  setActive: (id: string) => void;
  setPrefs: (p: Partial<Preferences>) => void;
}

/** An animal that has left is not watched any more, so that adding it again asks again. */
function stillWatched({ watching, livestock }: TankDesign): Pick<TankDesign, "watching"> {
  if (!watching) return {};
  const here = new Set(livestock.map((l) => l.speciesId));
  return {
    watching: watching
      .map(({ id, severity }) => {
        const [rule, ...animals] = id.split(":");
        return { id: [rule, ...animals.filter((a) => here.has(a))].join(":"), severity };
      })
      .filter(({ id }) => id.includes(":")),
  };
}

const stamp = (d: TankDesign): TankDesign =>
  withKnownSubstrate({ ...d, ...stillWatched(d), updatedAt: new Date().toISOString() });
const first = defaultDesign();
const usUnits = typeof navigator !== "undefined" && /-US$|^en$/i.test(navigator.language);

type Saved = Pick<AppState, "designs" | "activeId" | "hasOwnTank" | "prefs">;

/** Every tank keeps its newest version, whichever tab it was changed in. Each tab stays with the tank it shows. */
function join(mine: Saved, theirs: Saved, known: Saved | null): Saved {
  // An untouched sample tank is not worth keeping beside tanks of one's own.
  const own = (s: Saved | null): Saved["designs"] => (s?.hasOwnTank ? (s.designs ?? {}) : {});
  const joined = joinRecords(own(mine), own(theirs), own(known), {
    same: (a, b) => a.updatedAt === b.updatedAt,
    newer: (a, b) => (a.updatedAt > b.updatedAt ? a : b),
  });
  const hasOwnTank = Object.keys(joined).length > 0;
  const sample = Object.keys(theirs.designs ?? {}).length ? theirs.designs : mine.designs;
  const designs = hasOwnTank ? joined : theirs.hasOwnTank ? mine.designs : sample;
  const activeId = [mine.activeId, theirs.activeId, ...Object.keys(designs)].find(
    (id) => id in designs,
  );
  const changed = Object.entries(mine.prefs).filter(
    ([key, value]) => known && value !== known.prefs[key as keyof Preferences],
  );
  return {
    designs,
    activeId: activeId ?? mine.activeId,
    hasOwnTank,
    prefs: { ...mine.prefs, ...theirs.prefs, ...Object.fromEntries(changed) },
  };
}

const storage = sharedStorage<Saved>("waterline", join);

/** Where a tab notes which tank it shows, so a reload opens that one and not the last one chosen in another tab. */
const SHOWN = "waterline-shown";
const shownHere = (): string | null => {
  try {
    return window.sessionStorage.getItem(SHOWN);
  } catch {
    return null;
  }
};
const noteShown = ({ activeId }: Pick<Saved, "activeId">): void => {
  try {
    window.sessionStorage.setItem(SHOWN, activeId);
  } catch {
    // Without it a reload opens the tank that was chosen last.
  }
};

export const useApp = create<AppState>()(
  persist(
    (set, get) => {
      const patchActive = (fn: (d: TankDesign) => Partial<TankDesign>) =>
        set((s) => {
          const d = s.designs[s.activeId];
          return { hasOwnTank: true, designs: { ...s.designs, [d.id]: stamp({ ...d, ...fn(d) }) } };
        });
      return {
        designs: { [first.id]: first },
        activeId: first.id,
        hasOwnTank: false,
        prefs: {
          volume: usUnits ? "gal" : "L",
          length: usUnits ? "in" : "cm",
          temp: usUnits ? "F" : "C",
          currency: "USD",
        },
        active: () => get().designs[get().activeId],
        update: (p) => patchActive((d) => (typeof p === "function" ? p(d) : p)),
        updateScene: (p) => patchActive((d) => ({ scene: { ...d.scene, ...p } })),
        setItems: (items) => patchActive((d) => ({ scene: { ...d.scene, items } })),
        setCount: (speciesId, count, extra) =>
          patchActive((d) => {
            const rest = d.livestock.filter((l) => l.speciesId !== speciesId);
            const old = d.livestock.find((l) => l.speciesId === speciesId);
            if (count <= 0) return { livestock: rest };
            const next = { ...old, ...extra, speciesId, count };
            return {
              livestock: old
                ? d.livestock.map((l) => (l.speciesId === speciesId ? next : l))
                : [...rest, next],
            };
          }),
        setPlantCount: (plantId, count) =>
          patchActive((d) => {
            const has = d.plants.some((p) => p.plantId === plantId);
            if (count <= 0) return { plants: d.plants.filter((p) => p.plantId !== plantId) };
            return {
              plants: has
                ? d.plants.map((p) => (p.plantId === plantId ? { plantId, count } : p))
                : [...d.plants, { plantId, count }],
            };
          }),
        add: (design, makeActive = true) => {
          const { designs, hasOwnTank } = get();
          // The sample tank gives way, so its name is free.
          const others = Object.values(hasOwnTank ? designs : {}).filter((d) => d.id !== design.id);
          const name = freeTankName(
            design.name,
            others.map((other) => other.name),
          );
          set((s) => ({
            hasOwnTank: true,
            designs: { ...s.designs, [design.id]: withKnownSubstrate({ ...design, name }) },
            activeId: makeActive ? design.id : s.activeId,
          }));
          return name;
        },
        remove: (id) =>
          set((s) => {
            const { [id]: _gone, ...rest } = s.designs;
            if (!Object.keys(rest).length) {
              const d = defaultDesign();
              return { designs: { [d.id]: d }, activeId: d.id, hasOwnTank: false };
            }
            return {
              designs: rest,
              activeId: s.activeId === id ? Object.keys(rest)[0] : s.activeId,
            };
          }),
        setActive: (id) => set((s) => (s.designs[id] ? { activeId: id } : {})),
        setPrefs: (p) => set((s) => ({ prefs: { ...s.prefs, ...p } })),
      };
    },
    {
      name: "waterline",
      version: 1,
      storage,
      partialize: ({ designs, activeId, hasOwnTank, prefs }) => ({
        designs,
        activeId,
        hasOwnTank,
        prefs,
      }),
      // On every load rather than once per version, so a tank finished before the library had loaded is put right too.
      merge: (saved, current) => {
        const state = { ...current, ...storage.take(saved as Saved | undefined, current) };
        const tanks = Object.values(state.designs).map(withKnownSubstrate);
        // The same object when no tank changed, so that nothing is drawn again because another tab was used.
        const same =
          tanks.length === Object.keys(current.designs).length &&
          tanks.every((d) => d === current.designs[d.id]);
        const designs = same ? current.designs : Object.fromEntries(tanks.map((d) => [d.id, d]));
        const shown = shownHere();
        return { ...state, designs, activeId: shown && designs[shown] ? shown : state.activeId };
      },
    },
  ),
);

storage.follow(() => useApp.persist.rehydrate());
noteShown(useApp.getState());
useApp.subscribe((now, before) => {
  if (now.activeId !== before.activeId) noteShown(now);
});

export const useDesign = () => useApp((s) => s.designs[s.activeId]);
export const usePrefs = () => useApp((s) => s.prefs);
