import { create } from "zustand";
import { persist } from "zustand/middleware";
import { sharedStorage } from "../domain/storage";
import type { Quality } from "../sim/api";
import { atOnce } from "./atOnce";

export type Theme = "system" | "light" | "dark";

interface UiState {
  theme: Theme;
  /** Ambient tank sound. Off until asked for: browsers block sound before a click anyway. */
  sound: boolean;
  /** 0..1 */
  volume: number;
  quality: Quality;
  /** The tank page can hide every control for an undisturbed view. Not remembered between visits. */
  chromeHidden: boolean;
  /** The page itself invites to set up a tank, so the bar need not do it too. */
  inviting: boolean;
  setTheme: (theme: Theme) => void;
  setSound: (sound: boolean) => void;
  setVolume: (volume: number) => void;
  setQuality: (quality: Quality) => void;
  setChromeHidden: (hidden: boolean) => void;
}

/** Settings of the interface itself. Units live with the tanks in src/domain/store.ts. */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: "system",
      sound: false,
      volume: 0.6,
      quality: "auto",
      chromeHidden: false,
      inviting: false,
      setTheme: (theme) => set({ theme }),
      setSound: (sound) => set({ sound }),
      setVolume: (volume) => set({ volume }),
      setQuality: (quality) => set({ quality }),
      setChromeHidden: (chromeHidden) => set({ chromeHidden }),
    }),
    {
      name: "waterline-ui",
      storage: sharedStorage("waterline-ui"),
      version: 1,
      partialize: ({ theme, sound, volume, quality }) => ({ theme, sound, volume, quality }),
    },
  ),
);

/** The room of docs/design.md by day and in the evening, for the bars of the browser. The same as in index.html. */
const ROOM = { light: "#C9D8C5", dark: "#12211E" } as const;

/** Mirrors the theme choice onto <html>, where the colour tokens pick it up, and onto the bars of the browser. */
export function syncTheme(): void {
  const root = document.documentElement;
  const apply = (theme: Theme) => {
    if (theme === "system") delete root.dataset.theme;
    else root.dataset.theme = theme;
    for (const meta of document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]"))
      meta.content =
        ROOM[theme === "system" ? (meta.media.includes("dark") ? "dark" : "light") : theme];
  };
  apply(useUi.getState().theme);
  useUi.subscribe((state, before) => {
    if (state.theme === before.theme) return;
    atOnce("all");
    apply(state.theme);
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => atOnce("all"));
}
