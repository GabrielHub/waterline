import { useLayoutEffect, useRef } from "react";
import type { ComponentProps } from "react";
import { Cutaway } from "../../../ui";
import { overRimCm } from "../../../ui/cutaway/things";
import { isCalm } from "../../../ui/motion";

/** After the surface of the page has passed, one tank after the other. */
const FIRST_MS = 420;
const NEXT_MS = 260;
const FILL_MS = 1100;

interface FillingProps extends Pick<ComponentProps<typeof Cutaway>, "design" | "kb" | "maxHeight"> {
  /** Its place in the row, from 0. */
  order: number;
}

/** A tank that stands there empty and fills up, with all that lives in it, as soon as it can be seen. */
export function Filling({ order, design, ...rest }: FillingProps) {
  const glass = useRef<HTMLSpanElement>(null);
  const level = useRef<HTMLSpanElement>(null);
  const water = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [empty, line, full] = [glass.current, level.current, water.current];
    if (!empty || !line || !full || isCalm()) return;
    const timing: KeyframeAnimationOptions = {
      duration: FILL_MS,
      delay: FIRST_MS + order * NEXT_MS,
      easing: getComputedStyle(full).getPropertyValue("--spring-settle") || "ease-out",
      fill: "backwards",
    };
    const runs = [
      full.animate(
        // Animals and plants may reach out of the tank on three sides.
        [{ clipPath: "inset(100% -4rem 0 -4rem)" }, { clipPath: "inset(-4rem -4rem 0 -4rem)" }],
        timing,
      ),
      line.animate(
        [
          { transform: "translateY(100%)", opacity: 0.9 },
          { opacity: 0.9, offset: 0.7 },
          { transform: "none", opacity: 0 },
        ],
        timing,
      ),
      empty.animate([{ opacity: 0.45 }, { opacity: 0.45, offset: 0.6 }, { opacity: 0 }], timing),
    ];
    for (const run of runs) run.pause();
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      for (const run of runs) run.play();
      seen.disconnect();
    });
    seen.observe(full);
    return () => {
      seen.disconnect();
      for (const run of runs) run.cancel();
    };
  }, [order]);
  const { lengthCm, heightCm } = design.tank;
  const topCm = heightCm + overRimCm(design.scene.items);
  const inside = { top: `${(1 - heightCm / topCm) * 100}%` };
  return (
    <div className="relative">
      {/* The inside of the tank, which leaves room for its rim and for the ruler under it: see Cutaway. */}
      <span
        className="pointer-events-none absolute top-3.5 bottom-8.5 left-px max-w-full print:hidden"
        style={{ aspectRatio: lengthCm / topCm }}
        aria-hidden
      >
        <span
          ref={glass}
          style={inside}
          className="absolute inset-0 border-2 border-t-0 border-ink opacity-0"
        />
        <span
          ref={level}
          style={inside}
          className="absolute inset-0 border-t-2 border-ink opacity-0"
        />
      </span>
      <div ref={water}>
        <Cutaway design={design} {...rest} />
      </div>
    </div>
  );
}
