import { useApp } from "../../../domain/store";
import type { TankDesign } from "../../../domain/types";
import { withUndo } from "../../../ui";

/** Changes the open tank and offers the way back. */
export const applyWithUndo = (patch: Partial<TankDesign>, text: string): void =>
  withUndo(() => useApp.getState().update(patch), { text });
