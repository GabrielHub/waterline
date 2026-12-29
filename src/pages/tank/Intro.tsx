import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { useNavigation } from "react-router";
import { tank as copy } from "../../copy/tank";
import type { Words } from "../../sim/api";
import { Button, ButtonLink, useMedia, useUi, useWidth } from "../../ui";
import { printTitle, setTitle, titleFont, titleSheet } from "../../ui/surface/titleArt";
import { useDraft } from "../setup/draft";
import { SHORT, useTiny } from "./framing";
import { endIntro } from "./store";

const words = copy.intro;
/** Sharp also for an eye that comes nearer. */
const SCALE = 2;

/** The title, printed for the tank to float in it. */
function print(room: number): Omit<Words, "left"> {
  // One line, or two on a phone: more would stand in front of the lamp.
  const face = setTitle(words.line, room, room < 560 ? 26 : 36, 132, "");
  const sheet = titleSheet(face, false, SCALE);
  const white = { dry: "#fff", wet: "#fff", ground: "#fff" };
  const cells = face.cells.map(({ text, x }) => ({ text, x, off: 0, part: 1 }));
  printTitle(sheet, face, [], white, SCALE, cells, { x: 0, level: 0 });
  const { width, height, baseline } = sheet;
  return { picture: sheet.dry, width, height, baseline, capital: face.capPx };
}

/**
 * Whoever turns the tank or goes nearer has begun to look around, and wants nothing in front of it. Where the words do
 * not fit into the window, the wheel moves them.
 */
function useLookAround(text: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    let from: PointerEvent | null = null;
    const stop = new AbortController();
    const on = <K extends keyof DocumentEventMap>(type: K, run: (e: DocumentEventMap[K]) => void) =>
      document.addEventListener(type, (e) => e.target instanceof HTMLCanvasElement && run(e), {
        signal: stop.signal,
        passive: true,
      });
    on("pointerdown", (e) => (from = e));
    on("pointerup", () => (from = null));
    on("pointermove", (e) => {
      if (from && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 6) endIntro();
    });
    on("wheel", ({ deltaY }) => {
      const el = text.current;
      if (el && el.scrollHeight > el.clientHeight + 1) el.scrollBy({ top: deltaY });
      else endIntro();
    });
    on("keydown", (e) => /^(Arrow|[+=-]$)/.test(e.key) && endIntro());
    return () => stop.abort();
  }, [text]);
}

/** On so small a window the header goes away with the picture, as it does with the page elsewhere. */
const underWords = (on: boolean): void =>
  void document.documentElement.toggleAttribute("data-under-words", on);

interface IntroProps {
  /** Where the water line is in the window, px. */
  line: number;
  onWords: (words: Words | null) => void;
}

/**
 * The first visit: the window looks into the sample tank level with its water, and the title floats in that water.
 * What to do next stands at the bottom.
 */
export function Intro({ line, onWords }: IntroProps) {
  const [box, room] = useWidth<HTMLDivElement>();
  const text = useRef<HTMLDivElement>(null);
  const tiny = useTiny();
  /** Another page is on its way, with a title of its own. */
  const leaving = useNavigation().state !== "idle";
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const go = () => setReady(true);
    document.fonts.load(titleFont(40)).then(go, go);
  }, []);
  useLayoutEffect(() => {
    if (!ready || !room || !box.current) return;
    onWords(
      leaving || tiny ? null : { ...print(room), left: box.current.getBoundingClientRect().left },
    );
  }, [ready, room, box, onWords, leaving, tiny]);
  useEffect(() => () => onWords(null), [onWords]);
  useLookAround(text);
  const size = useMedia(`(height < ${SHORT}px)`) ? "md" : "lg";
  useLayoutEffect(() => {
    useUi.setState({ inviting: true });
    return () => {
      useUi.setState({ inviting: false });
      underWords(false);
    };
  }, []);

  const next = (
    <>
      <p className="pointer-events-auto w-fit max-w-[34ch] text-lg text-[#e4f0e2] [text-shadow:0_0_14px_rgb(4_26_29/0.9)] low:max-w-none low:text-base">
        {words.what}
      </p>
      <div className="pointer-events-auto mt-5 flex w-fit flex-wrap gap-2 low:mt-3">
        <ButtonLink to="/setup" variant="primary" size={size} className="shadow-float">
          {words.plan}
        </ButtonLink>
        <ButtonLink
          to="/setup?step=size"
          size={size}
          className="shadow-float"
          onClick={() => useDraft.getState().patch({ start: "existing" })}
        >
          {words.check}
        </ButtonLink>
        <Button
          size={size}
          variant="quiet"
          className="[text-shadow:0_0_12px_rgb(4_26_29/0.9)]"
          onClick={endIntro}
        >
          {words.look}
        </Button>
      </div>
    </>
  );
  // The picture above, and the words under its water as a page that scrolls over it.
  if (tiny)
    return (
      <div
        ref={text}
        onScroll={(e) => underWords(e.currentTarget.scrollTop > 8)}
        className="pointer-events-none absolute inset-x-0 top-0 bottom-(--bar-bottom) z-10 overflow-y-auto overscroll-contain"
        style={{ paddingTop: line + 24 }}
      >
        <div className="deep gutter pointer-events-auto bg-none! pt-4 pb-5">
          <p aria-hidden className="title mb-3 text-2xl">
            {words.line}
          </p>
          {next}
        </div>
      </div>
    );
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-end [--rise:24rem] max-md:[--rise:29rem] low:[--rise:12rem] bg-[radial-gradient(76rem_var(--rise)_at_10%_100%,rgb(4_26_29/0.9),rgb(4_26_29/0.62)_48%,transparent)] scheme-dark">
      <div className="gutter">
        <div ref={box} />
      </div>
      {/* With large text it scrolls under the title instead of covering it. */}
      <div
        ref={text}
        className="gutter overflow-y-auto overscroll-contain mask-t-from-[calc(100%-0.75rem)] pt-3 pb-[calc(var(--bar-bottom)+1.5rem)] md:pb-10 low:pb-4"
        style={{ maxHeight: `calc(100% - ${line}px - 2.25rem)` }}
      >
        {next}
      </div>
    </div>
  );
}
