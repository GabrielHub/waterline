import clsx from "clsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Outlet, ScrollRestoration, useLocation, useNavigation } from "react-router";
import { backendUrl } from "../../advisor/backend";
import { common } from "../../copy/common";
import { useUnsaved } from "../../domain/storage";
import { Button, TextLink } from "../Button";
import { focusTitle } from "../focusTitle";
import { useUi } from "../settings";
import { BedGround } from "../Strata";
import { Toaster } from "../Toaster";
import { AskAnywhere } from "./AskAnywhere";
import { BottomBar } from "./BottomBar";
import { PLACES_KEY, placeKey, useSamePlace } from "./scrolling";
import { TopBar } from "./TopBar";

const REVEAL_MS = 2600;

/** While every control is hidden, moving the pointer or pressing a key offers the way back. */
function Reveal() {
  const show = useUi((s) => s.setChromeHidden);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let timer = window.setTimeout(() => setVisible(false), REVEAL_MS);
    const wake = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key === "Escape") {
        show(false);
        return;
      }
      setVisible(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setVisible(false), REVEAL_MS);
    };
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    for (const name of events) window.addEventListener(name, wake);
    return () => {
      window.clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, wake);
    };
  }, [show]);

  return (
    <Button
      onClick={() => show(false)}
      className={clsx(
        "pane fixed top-4 right-4 z-40 scheme-dark shadow-float transition-opacity duration-300 focus-visible:opacity-100",
        !visible && "opacity-0",
      )}
    >
      {common.shell.showControls}
    </Button>
  );
}

/** Every page ends on the bottom of the tank. */
function Foot() {
  const unsaved = useUnsaved((s) => s.names.length > 0);
  return (
    <footer data-band className="bed gutter relative z-[1] pt-24 pb-8">
      <BedGround />
      <div className="relative flex flex-wrap justify-between gap-x-8 gap-y-2 text-sm">
        <TextLink to="/method">{common.shell.footerMethod}</TextLink>
        <span>
          {unsaved ? common.unsaved.text : common.shell.footerStorage}
          {backendUrl() && ` ${common.shell.footerSent}`}
        </span>
      </div>
    </footer>
  );
}

export function Shell() {
  const { pathname } = useLocation();
  const busy = useNavigation().state !== "idle";
  const onTank = pathname === "/";
  const hidden = useUi((s) => s.chromeHidden) && onTank;
  // One question after the other, with its own way back and on. The places would only take room from the answers.
  const asking = pathname.startsWith("/setup");
  const lastPath = useRef(pathname);
  useSamePlace();

  // The height it covers is part of the layout, so it changes with the page.
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-asking", asking);
  }, [asking]);

  // Moves keyboard and screen reader users to the new page. Moves within a place, such as opening a
  // library entry, count as well, but a changed search or hash does not.
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    focusTitle();
  }, [pathname]);

  return (
    <div className={clsx("flex min-h-dvh flex-col", onTank && "h-dvh overflow-clip")}>
      <a
        href="#main"
        className="fixed top-2 left-2 z-50 -translate-y-20 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper focus:translate-y-0"
      >
        {common.skipLink}
      </a>
      <TopBar floating={onTank} hidden={hidden} busy={busy} />
      <main
        id="main"
        tabIndex={-1}
        className={clsx(
          onTank
            ? "fixed inset-0 [--bar-top:var(--bar)]"
            : "air flex grow flex-col overflow-x-clip pt-(--bar)",
        )}
      >
        <Outlet />
      </main>
      {!onTank && (
        <div className="pb-(--bar-bottom)">
          <Foot />
        </div>
      )}
      <BottomBar hidden={hidden || asking} floating={onTank} />
      {hidden && <Reveal />}
      <AskAnywhere />
      <Toaster />
      <ScrollRestoration getKey={placeKey} storageKey={PLACES_KEY} />
    </div>
  );
}
