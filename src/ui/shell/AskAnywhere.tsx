import { lazy, Suspense, useEffect, useState } from "react";
import { focusAskBox, shortcutBlocked } from "../asking";

const QuickAsk = lazy(() => import("./QuickAsk"));

/** Mounted once by the shell. "/" goes to the ask box on the page, or opens one when the page has none. */
export function AskAnywhere() {
  const [open, setOpen] = useState(false);
  const [needed, setNeeded] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || shortcutBlocked(event)) return;
      event.preventDefault();
      if (focusAskBox()) return;
      setNeeded(true);
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!needed) return null;
  return (
    <Suspense>
      <QuickAsk open={open} onClose={() => setOpen(false)} />
    </Suspense>
  );
}
