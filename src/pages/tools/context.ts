import { useMemo } from "react";
import { useKb } from "../../data";
import type { Kb } from "../../data";
import type { Species } from "../../data/schema";
import { grossLitres, waterLitres } from "../../domain/geometry";
import { stockRows } from "../../domain/stocking";
import { useApp, useDesign, usePrefs } from "../../domain/store";
import type { Preferences, TankDesign } from "../../domain/types";
import { withKnownBed } from "../stock/logic/bed";

/** What every tool knows about the person's own tank. */
export interface ToolContext {
  design: TankDesign;
  /** Null while the knowledge base loads. */
  kb: Kb | null;
  prefs: Preferences;
  grossL: number;
  waterL: number;
  animals: { species: Species; count: number }[];
  /** False while the sample tank is showing. */
  ownTank: boolean;
}

export function useToolContext(): ToolContext {
  const planned = useDesign();
  const kb = useKb();
  const prefs = usePrefs();
  const ownTank = useApp((s) => s.hasOwnTank);
  return useMemo(() => {
    const design = kb ? withKnownBed(planned, kb) : planned;
    return {
      design,
      kb,
      prefs,
      ownTank,
      grossL: grossLitres(design.tank),
      waterL: waterLitres(design),
      animals: kb ? stockRows(design, kb) : [],
    };
  }, [planned, kb, prefs, ownTank]);
}
