import { useTank } from "./store";

/**
 * Lifts messages above what covers the lower edge of the tank page, as long as it is there. Bars that are only tried
 * out while the tank is on its way cover nothing.
 */
export function RaiseMessages({ by }: { by: string }) {
  const loading = useTank((s) => s.phase === "loading");
  return loading ? null : <style>{`:root { --cover-bottom: ${by}; }`}</style>;
}
