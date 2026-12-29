import clsx from "clsx";
import { useLayoutEffect, useRef } from "react";
import { springEasing } from "./ease";
import { amountIn, figureCells } from "./figure";
import { isCalm } from "./motion";

interface RollingProps {
  /** The figure with its sign or unit: `65%`, `$1,468`, `45`. Only the figure, not the sentence around it. */
  children: string | number;
  /** Tells more from less when the text does not, for example "2 days" after "36 hours". */
  amount?: number;
  /** In a running sentence: digits as wide as they are. Otherwise all are as wide as a 0, so that nothing shakes. */
  prose?: boolean;
  className?: string;
}

interface Place {
  text: string;
  /** Px from the left of the element around the figure, which stays when the figure gets longer. */
  left: number;
  rolls: boolean;
}

interface Shot {
  text: string;
  amount: number;
  time: number;
  places: Map<string, Place>;
}

const ROLL_MS = 460;
/** Two changes closer than this belong to one long press. There is no time to roll all the way. */
const HURRY_MS = 220;
const WINDOW = "inset(0 -0.3em)";

/** The figure's own element grows with it, so places are told from the one around that. */
const frameOf = (row: HTMLElement): number =>
  (row.parentElement?.parentElement ?? row).getBoundingClientRect().left;

function shoot(row: HTMLElement, text: string, amount: number): Shot {
  const around = frameOf(row);
  const places = new Map<string, Place>();
  for (const cell of row.querySelectorAll<HTMLElement>("[data-place]"))
    places.set(cell.dataset.place ?? "", {
      text: cell.textContent,
      left: cell.getBoundingClientRect().left - around,
      rolls: cell.dataset.rolls !== undefined,
    });
  return { text, amount, time: performance.now(), places };
}

/** A figure that rolls to its new value, up for more and down for less. Give it any text style. */
export function Rolling({ children, amount, prose = false, className }: RollingProps) {
  const text = String(children);
  const size = amount ?? amountIn(text);
  const row = useRef<HTMLSpanElement>(null);
  const ghosts = useRef<HTMLSpanElement>(null);
  const last = useRef<Shot>(null);

  useLayoutEffect(() => {
    const el = row.current;
    const layer = ghosts.current;
    if (!el || !layer) return;
    for (const running of el.getAnimations({ subtree: true })) running.cancel();
    layer.replaceChildren();
    const now = shoot(el, text, size);
    const was = last.current;
    last.current = now;
    if (!was || was.text === text || isCalm()) return;

    const way = now.amount < was.amount ? -1 : 1;
    const hurry = now.time - was.time < HURRY_MS;
    const timing = { duration: hurry ? 180 : ROLL_MS, easing: springEasing("settle") };
    const first = el.querySelector<HTMLElement>("[data-rolls]")?.getBoundingClientRect();
    const reach = (first?.height ?? 0) * 2;
    const origin = layer.getBoundingClientRect();
    const around = frameOf(el);

    const leave = (place: Place) => {
      if (hurry || !place.rolls || !first) return;
      const hole = document.createElement("span");
      const face = document.createElement("span");
      hole.className = "absolute whitespace-pre";
      hole.style.cssText = `left:${around + place.left - origin.left}px;top:${first.top - origin.top}px;clip-path:${WINDOW}`;
      face.className = "inline-block";
      face.textContent = place.text;
      hole.append(face);
      layer.append(hole);
      const going = face.animate(
        { transform: ["none", `translateY(${way * -100}%)`], opacity: [1, 0] },
        { ...timing, fill: "forwards" },
      );
      going.onfinish = () => hole.remove();
    };

    for (const cell of el.querySelectorAll<HTMLElement>("[data-place]")) {
      const place = now.places.get(cell.dataset.place ?? "");
      const old = was.places.get(cell.dataset.place ?? "");
      if (!place?.rolls) continue;
      // In a sentence there is no room to slide: the next word is already there.
      const from = old && !prose ? old.left - place.left : 0;
      if (Math.abs(from) > 0.5 && Math.abs(from) < reach)
        cell.animate({ translate: [`${from}px 0`, "0 0"] }, timing);
      if (old?.text === place.text) continue;
      cell.animate({ clipPath: [WINDOW, WINDOW] }, timing);
      cell.firstElementChild?.animate(
        {
          transform: [`translateY(${way * (hurry ? 40 : 100)}%)`, "none"],
          opacity: [hurry ? 0.6 : 0, 1],
        },
        timing,
      );
      if (old) leave(prose ? { ...old, left: place.left } : old);
    }
    if (!prose) for (const [key, old] of was.places) if (!now.places.has(key)) leave(old);
  }, [text, size, prose]);

  return (
    <span className={clsx("relative", className)}>
      <span className="sr-only select-none">{text}</span>
      <span ref={row} aria-hidden>
        <span ref={ghosts} className="absolute top-0 left-0" />
        {figureCells(text).map(({ key, text: part, rolls }) => (
          <span
            key={key}
            data-place={key}
            data-rolls={rolls ? "" : undefined}
            className={clsx(
              rolls ? "inline-block whitespace-pre" : "whitespace-pre-wrap",
              // Not `tabular-nums`: Besley has a zero of the wrong weight there, and Mona Sans one of a typewriter.
              !prose && /\d/.test(part) && "min-w-[1ch] text-center",
            )}
          >
            <span className={rolls ? "inline-block" : undefined}>{part}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
