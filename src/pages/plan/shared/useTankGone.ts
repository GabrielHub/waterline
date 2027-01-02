import { useEffect, useState } from "react";
import { planCopy } from "../../../copy/plan";
import { useApp } from "../../../domain/store";
import { toast } from "../../../ui";

/**
 * True once the tank that a form was opened for is no longer the open one, because another tab deleted it. What was
 * typed belongs to that tank alone, so the form says so and closes.
 */
export function useTankGone(onGone: () => void): boolean {
  const [tank] = useState(() => useApp.getState().activeId);
  const gone = useApp((s) => s.activeId !== tank);
  useEffect(() => {
    if (!gone) return;
    toast({ text: planCopy.water.form.gone });
    onGone();
  }, [gone, onGone]);
  return gone;
}
