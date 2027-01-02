import { create } from "zustand";
import { persist } from "zustand/middleware";
import { sharedStorage } from "../../domain/storage";
import { answer, EMPTY_FORM, positionOf } from "./form";
import type { ScreenId, SetupForm } from "./form";

interface Draft {
  form: SetupForm;
  /** Where to carry on after a reload or a visit to another page. */
  screen: ScreenId;
  /** The furthest position seen so far. Questions before it that were left open count as assumed. */
  reached: number;
  patch: (patch: Partial<SetupForm>) => void;
  setScreen: (screen: ScreenId) => void;
  reset: () => void;
}

/** The answers so far. Kept in the browser until the tank is saved, so a reload loses nothing. */
export const useDraft = create<Draft>()(
  persist(
    (set) => ({
      form: EMPTY_FORM,
      screen: "start",
      reached: 0,
      patch: (patch) =>
        set((s) => {
          const form = answer(s.form, patch);
          // The two ways through ask different questions, so the count starts again.
          return { form, reached: form.start === s.form.start ? s.reached : 0 };
        }),
      setScreen: (screen) =>
        set((s) => ({
          screen,
          reached: Math.max(s.reached, positionOf(screen, s.form.start)),
        })),
      reset: () => set({ form: EMPTY_FORM, screen: "start", reached: 0 }),
    }),
    {
      name: "waterline-setup",
      storage: sharedStorage("waterline-setup"),
      version: 1,
      partialize: ({ form, screen, reached }) => ({ form, screen, reached }),
      // Answers saved before a question was added get its empty value.
      merge: (saved, current) => {
        const { form, ...way } = (saved ?? {}) as Partial<
          Pick<Draft, "form" | "screen" | "reached">
        >;
        return { ...current, ...way, form: { ...EMPTY_FORM, ...form } };
      },
    },
  ),
);
