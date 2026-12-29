import { useCallback, useEffect } from "react";
import { tank as copy } from "../../copy/tank";
import { FACTS, loadKb, useKbState } from "../../data";
import { Button } from "../../ui";
import { Panel } from "./Panel";
import { useTank } from "./store";

/** Says what the picture has to do without, and gets it once the connection is back. */
export function Missing() {
  const library = useKbState().status === "error";
  const files = useTank((s) => s.missing > 0);
  const sim = useTank((s) => s.sim);
  const lacking = library || files;

  const retry = useCallback(() => {
    if (library) loadKb(FACTS).catch(() => undefined);
    if (files) sim?.retry?.();
  }, [library, files, sim]);
  useEffect(() => {
    if (!lacking) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [lacking, retry]);

  if (!lacking) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[calc(var(--bar-top)+0.75rem)] z-10 flex justify-center px-3 md:top-[calc(var(--bar-top)+1.5rem)]">
      <Panel role="alert" className="wl-toast flex items-center gap-4 py-2.5 pr-2.5 pl-6">
        <p>{library ? copy.missing.library : copy.missing.files}</p>
        <Button size="sm" onClick={retry}>
          {copy.missing.retry}
        </Button>
      </Panel>
    </div>
  );
}
