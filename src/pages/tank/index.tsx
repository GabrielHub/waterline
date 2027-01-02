import clsx from "clsx";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { useSearchParams } from "react-router";
import { common } from "../../copy/common";
import { tank as copy } from "../../copy/tank";
import { useKbState } from "../../data";
import { hold } from "../../data/settled";
import { useDesign } from "../../domain/store";
import type { Words } from "../../sim/api";
import { usePageTitle, useUi } from "../../ui";
import { leaveUnderWater } from "../../ui/surface/level";
import { takeSection } from "./address";
import { Decorate } from "./decorate/Decorate";
import { Described } from "./Described";
import { OpenQuestion } from "./decorate/PlanQuestions";
import { Rehearsal } from "./decorate/Rehearsal";
import { Dock } from "./Dock";
import { FishCard } from "./FishCard";
import { useFraming, useLine, useTiny } from "./framing";
import { FishTag } from "./FishTag";
import { HelpSheet } from "./HelpSheet";
import { Intro } from "./Intro";
import { Loading } from "./Loading";
import { Missing } from "./Missing";
import { Notice } from "./Notice";
import { Asleep, Relax } from "./Relax";
import { Stage } from "./Stage";
import { Still } from "./Still";
import { openDecorate, useIntro, useTank } from "./store";
import { useAmbience } from "./useAmbience";
import { useShortcuts } from "./useShortcuts";
import { useSim } from "./useSim";
import { useSleepTimer } from "./useSleepTimer";

const AskSheet = lazy(() => import("./AskSheet"));

function Controls({
  line,
  onWords,
}: {
  line: number | null;
  onWords: (words: Words | null) => void;
}) {
  const decorating = useTank((s) => s.decorating);
  const relaxing = useUi((s) => s.chromeHidden);
  if (decorating) return <Decorate />;
  if (line !== null) return <Intro line={line} onWords={onWords} />;
  return (
    <>
      <Dock />
      {relaxing ? (
        <Relax />
      ) : (
        <>
          <FishTag />
          <FishCard />
        </>
      )}
    </>
  );
}

/**
 * Opens Decorate for addresses such as /?decorate=rocks once the tank is ready. The address loses that part at the
 * same moment, so reloading shows the tank and going back leads to the page with the link.
 */
function useDecorateAddress(): void {
  const [params, setParams] = useSearchParams();
  const ready = useTank((s) => s.phase === "ready");
  useEffect(() => {
    const { section, rest } = takeSection(params);
    if (!ready || rest.size === params.size) return;
    if (section) openDecorate(section);
    setParams(rest, { replace: true });
  }, [ready, params, setParams]);
}

/** When the control that has the focus disappears with its bar or message, the keyboard goes on from the picture. */
function useFocusOnPicture(stage: RefObject<HTMLDivElement | null>): void {
  const intro = useIntro();
  const decorating = useTank((s) => s.decorating);
  const asking = useTank((s) => s.asking);
  const relaxing = useUi((s) => s.chromeHidden);
  const phase = useTank((s) => s.phase);
  const files = useTank((s) => s.missing > 0);
  const library = useKbState().status;
  const last = useRef<EventTarget | null>(null);
  useEffect(() => {
    const note = ({ target }: FocusEvent) => {
      last.current = target;
    };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);
  useEffect(() => {
    const had = last.current;
    if (had instanceof Element && (!had.isConnected || had.closest("[inert]")))
      stage.current?.querySelector("canvas")?.focus({ preventScroll: true });
  }, [stage, intro, decorating, asking, relaxing, phase, files, library]);
}

/** The tank itself, filling the window, with as little as possible in front of it. */
export default function TankPage() {
  const { name } = useDesign();
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const phase = useTank((s) => s.phase);
  const hasAsked = useTank((s) => s.asked !== null);
  const answers = useTank((s) => s.panel === "ask");
  const decorating = useTank((s) => s.decorating);
  const relaxing = useUi((s) => s.chromeHidden);
  const asleep = useTank((s) => s.asleep);
  const setHidden = useUi((s) => s.setChromeHidden);

  usePageTitle(common.nav.tank);
  useSim(stage, copy.canvas(name));
  const line = useLine();
  const tiny = useTiny();
  const [words, setWords] = useState<Words | null>(null);
  useFraming(root, line, words);
  // Nothing is fetched for other pages while the 3D view is on its way.
  useEffect(() => (phase === "loading" ? hold() : undefined), [phase]);
  useAmbience();
  useSleepTimer();
  useShortcuts();
  useDecorateAddress();
  useFocusOnPicture(stage);
  // The next page starts where this one ends: under water to the top. Not when the tank was never to be seen.
  useLayoutEffect(() => (phase === "ready" ? leaveUnderWater : undefined), [phase]);
  // Other places have no way to bring the controls back.
  useEffect(() => () => setHidden(false), [setHidden]);

  return (
    // Clipped rather than hidden: a hidden overflow can still be scrolled, and the focus on a bar at the edge does that.
    <div
      ref={root}
      className="relative size-full overflow-clip bg-[#0a1214] select-none [--tray:clamp(17rem,36dvh,23rem)] max-md:[--tray:44dvh]"
    >
      {/* There from the first moment: this is where the keyboard and screen readers arrive. */}
      {(phase === "loading" || phase === "ready") && !decorating && (
        <h1 className="sr-only">{line === null ? name : copy.intro.line}</h1>
      )}
      <Stage stage={stage} relaxing={relaxing} />
      <Described />
      {/* What always lies over the picture: the bar of the page, and the controls at its foot. */}
      {!relaxing && (
        <>
          {/* The smallest window is all bars. There the tank goes on behind them, or it would be a stamp. */}
          {!tiny && <span data-covers="top" className="absolute top-0 h-16 low:h-13" />}
          <span
            data-covers="bottom"
            className={clsx(
              "absolute bottom-0",
              line === null && !tiny
                ? "h-[calc(var(--bar-bottom)+4.5rem)] max-md:h-[calc(var(--bar-bottom)+8rem)] low:h-[calc(var(--bar-bottom)+4.5rem)]"
                : "h-(--bar-bottom)",
            )}
          />
          {/* The ground of the places ends softly over the water, but under every pane. */}
          <div
            aria-hidden
            className="deep pointer-events-none absolute inset-x-0 bottom-(--bar-bottom) h-6 bg-none mask-[linear-gradient(transparent,#000)] md:hidden"
          />
          {/* The sheet with an answer. On a phone it leaves too little to stand beside. */}
          {answers && <span data-covers="right" className="absolute right-0 w-103 max-md:hidden" />}
        </>
      )}
      {phase !== "loading" && phase !== "ready" ? (
        <Still reason={phase} />
      ) : (
        <>
          <Rehearsal />
          <Loading />
          {/* Also while the tank is on its way: whoever has just saved a plan goes on from here. */}
          {line === null && !decorating && !relaxing && !tiny && <Notice />}
          {phase === "ready" && (
            <>
              <Controls line={line} onWords={setWords} />
              <OpenQuestion />
              {!relaxing && <Missing />}
            </>
          )}
          {hasAsked && (
            <Suspense>
              <AskSheet />
            </Suspense>
          )}
          <HelpSheet />
          {asleep && <Asleep />}
        </>
      )}
    </div>
  );
}
