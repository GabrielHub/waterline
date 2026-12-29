import { TriangleAlert } from "lucide-react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { setupCopy } from "../../../copy/setup";
import type { Kb } from "../../../data";
import { tankSizeName } from "../../../domain/tankSize";
import { countName, listNames } from "../../../domain/names";
import { stocking } from "../../../domain/stocking";
import type { Preferences, TankDesign } from "../../../domain/types";
import { fmtWeight } from "../../../domain/units";
import { Cutaway, LevelMark, Rolling, useIsPhone, useMedia } from "../../../ui";
import { isCalm } from "../../../ui/motion";
import { countSuitable, designFrom, examplesIn } from "../design";
import { weightOf } from "../finish";
import { assume, isAnswered, sizeOf, stepsFor } from "../form";
import type { SetupForm, StepId } from "../form";
import { fmtDims } from "../summary";

const copy = setupCopy.aside;

/** The questions that can put animals into the tank. */
const STOCKED: readonly StepId[] = ["animals", "stock"];

interface AsideProps {
  form: SetupForm;
  design: TankDesign;
  kb: Kb | null;
  prefs: Preferences;
}

/** What nobody has been asked yet counts as the check-up will assume it, so the level only moves with an answer. */
const levelOf = (form: SetupForm, kb: Kb | null, prefs: Preferences) =>
  kb && form.start === "existing" && form.stock.length
    ? stocking(designFrom(assume(form, stepsFor(form.start)), kb, true), kb, prefs)
    : null;

/** What the drawing shows, in one or two sentences. */
function captionOf({ form, design, kb, prefs }: AsideProps): string[] {
  const size = fmtDims(design.tank, prefs);
  const volume = tankSizeName(design.tank, prefs);
  const lines =
    sizeOf(form).kind === "tank"
      ? [copy.tank(size, volume, fmtWeight(weightOf(design, kb), prefs))]
      : isAnswered("size", form)
        ? [copy.space(size, volume)]
        : [];
  const examples = kb ? examplesIn(form, design, kb) : [];
  if (examples.length)
    lines.push(
      copy.examples(listNames(examples.map(({ species, count }) => countName(species, count)))),
    );
  return lines;
}

/** Room that the drawing keeps for the height of the tank and for the ruler under it, in px. See Cutaway. */
const BESIDE_PX = 54;
const RULER_PX = 34;
const GROW_MS = 900;

/** The tank that was picked from the shelf grows into the one that stands beside the questions from now on. */
function useGrowth(from: DOMRect | null) {
  const box = useRef<HTMLDivElement>(null);
  const start = useRef(from);
  useLayoutEffect(() => {
    const shelf = start.current;
    start.current = null;
    const el = box.current;
    if (!shelf || !el || isCalm()) return;
    // The drawing measures its width in an effect before this one, and is there a moment later.
    queueMicrotask(() => {
      const to = el.getBoundingClientRect();
      const scale = shelf.width / Math.max(1, to.width - BESIDE_PX);
      const x = shelf.left - to.left;
      const y = shelf.bottom - (to.top + (to.height - RULER_PX) * scale);
      el.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(${scale})`, transformOrigin: "0 0" },
          { transform: "none", transformOrigin: "0 0" },
        ],
        {
          duration: GROW_MS,
          easing: getComputedStyle(el).getPropertyValue("--spring-settle") || "ease-out",
        },
      );
    });
  }, []);
  return box;
}

interface TankProps extends AsideProps {
  step: StepId;
  /** Where the tank that was picked stood on the shelf, right after picking it. */
  from: DOMRect | null;
}

/** The tank as described so far, afloat beside the question, with how many animals the answers leave to choose from. */
export function Aside({ step, from, form, design, kb, prefs }: TankProps) {
  const phone = useIsPhone();
  const stacked = useMedia("(width < 64rem)");
  const short = useMedia("(height < 850px)");
  const box = useGrowth(from);
  const left = kb && form.start === "new" ? countSuitable(form, design, kb) : null;
  const level = useMemo(() => levelOf(form, kb, prefs), [form, kb, prefs]);
  return (
    <>
      <div ref={box}>
        <Cutaway
          design={design}
          kb={kb}
          afloat={!stacked}
          emptyNote={STOCKED.includes(step)}
          // Said where the animals are chosen, not again beside every later question.
          needsNote={STOCKED.includes(step)}
          maxHeight={phone ? 220 : stacked ? 300 : short ? 260 : 420}
        />
      </div>
      {level && (
        <LevelMark percent={level.percent} band={level.band} className="mt-4 flex-wrap">
          {copy.level}
        </LevelMark>
      )}
      {kb && left !== null && isAnswered("size", form) && (
        <p className="mt-4 flex max-w-[34ch] gap-2.5" role="status">
          {left === 0 ? (
            <>
              <TriangleAlert className="mt-1 size-5 shrink-0 text-amber" aria-hidden />
              {copy.none}
            </>
          ) : (
            <span>
              <Rolling className="title text-xl">{left.toLocaleString("en-US")}</Rolling>{" "}
              {copy.suitsRest(left, kb.species.length)}
            </span>
          )}
        </p>
      )}
      {/* Beside the buttons in the corner of the window, not under them. */}
      <div className="mt-2 max-w-[56ch] space-y-1 text-sm xl:max-w-[calc(100%-19.5rem)]">
        {captionOf({ form, design, kb, prefs }).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </>
  );
}
