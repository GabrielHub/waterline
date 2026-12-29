import clsx from "clsx";
import { useEffectEvent, useLayoutEffect } from "react";
import type { ReactNode, RefObject } from "react";
import { ask as copy } from "../../copy/ask";
import { AskBox, DockingBar, FootGround, useStickyBar } from "../../ui";
import { COLUMNS } from "./columns";
import { comeFrom, shrinkFrom } from "./travel";

interface QuestionBoxProps {
  /** An answer is afloat on the page, so this one is for the next question. */
  asked: boolean;
  /** The page has two columns, and the box goes over the right one. */
  wide: boolean;
  busy: boolean;
  onAsk: (question: string) => void;
  onStop: () => void;
  /** Where the box was when something was asked, so that it can move on from there. */
  from: DOMRect | null;
  box: RefObject<HTMLDivElement | null>;
}

/**
 * The place to write, in the air at the top of the page. Once something was asked it is a smaller pane that stays in
 * reach: beside the question, and then under the top bar, or at the bottom of the window on narrow screens. It is
 * always the same box, so that a half-written question and the keyboard focus survive.
 *
 * It takes up no room itself. `BoxRoom` keeps it free in the air, and at the bottom the page ends a little earlier.
 */
export function QuestionBox({ asked, wide, busy, onAsk, onStop, from, box }: QuestionBoxProps) {
  const low = asked && !wide;
  const moveOn = useEffectEvent(() => {
    if (!box.current || !from) return;
    if (low) comeFrom(box.current, from);
    else shrinkFrom(box.current, from);
  });
  useLayoutEffect(() => {
    if (asked) moveOn();
  }, [asked]);

  const field = (
    <div
      ref={box}
      // The title of the start page is right under it.
      data-lid={asked ? undefined : ""}
      className="pointer-events-auto relative isolate w-full lg:col-start-2"
    >
      <AskBox
        onAsk={onAsk}
        busy={busy}
        onStop={onStop}
        floating={low}
        placeholder={asked ? copy.box.followUp : wide ? copy.box.roomy : copy.box.placeholder}
        // What is written in it stays behind as the question, so it is set in the same face.
        size={asked ? "md" : "lg"}
      />
    </div>
  );
  if (!wide) return <Afloat low={low}>{field}</Afloat>;
  return (
    // As long as the page, so that the box stays in view to its end.
    <div className="wl-arrive gutter pointer-events-none absolute inset-0 z-30 pt-6 print:hidden">
      <DockingBar className={clsx(asked && COLUMNS)}>{field}</DockingBar>
    </div>
  );
}

/** On narrow screens: at the top of the page, or over its foot. */
function Afloat({ low, children }: { low: boolean; children: ReactNode }) {
  const bar = useStickyBar<HTMLDivElement>(low ? "bottom" : "top");
  return (
    <div
      className={clsx(
        "wl-arrive gutter pointer-events-none z-30 h-0 print:hidden",
        low
          ? // Clear of the soft edge of the places.
            "sticky bottom-[calc(var(--bar-bottom)+1.25rem)] order-last low:relative low:bottom-auto"
          : "relative",
      )}
    >
      {low && <FootGround />}
      <div className={low ? "relative" : "pt-3 md:pt-6"}>
        <div ref={bar} className={clsx(low && "absolute inset-x-0 bottom-0 mx-auto max-w-150")}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Keeps the room of the box free where it stands in the air of the start page. */
export function BoxRoom() {
  return <div className="h-(--cover-top) print:hidden" />;
}
