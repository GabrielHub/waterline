import type { DeskRequest } from "../../src/advisor/wire";
import { decodeDesign } from "../../src/domain/share";
import type { Desk } from "./toolkit";

/** Rebuilds the tank a request came with, or returns null when its code is damaged. */
export function deskFrom({ tank, tests, costs, prefs }: DeskRequest): Desk | null {
  const design = decodeDesign(tank);
  return design && { design: { ...design, tests, ...(costs ? { costs } : {}) }, prefs };
}
