import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router";
import type { Species } from "../../../data";
import { wholeLengthCm } from "../../../domain/size";
import { usePrefs } from "../../../domain/store";
import { fmtLength } from "../../../domain/units";
import { SpeciesFigure, useReducedMotion, useWidth } from "../../../ui";
import { everyFrame } from "../../../ui/motion";
import { makePortrait, paintAnimal } from "../../../ui/shoal/paint";
import type { Portrait } from "../../../ui/shoal/paint";
import { libraryPath } from "../lib/paths";
import { displayName } from "../lib/text";
import { usePrinting } from "../parts/usePrinting";
import { useShapes } from "../parts/useShapes";
import type { Shape } from "../parts/useShapes";
import { placeIn, planLanes } from "./lanes";
import type { Lane } from "./lanes";

interface SwimProps {
  label: string;
  animals: readonly Species[];
}

/** Room for a name in the title face, about as wide as it gets. */
const labelWidth = (name: string): number => Math.min(230, name.length * 10.4 + 8);
/** Animals of a group shown together: more of the small ones, one of those that live alone. */
const schoolOf = ({ minGroup }: Species, length: number): number =>
  Math.min(minGroup, length < 120 ? 6 : length < 175 ? 4 : length < 250 ? 3 : 2);

/** Where in the water it is at home, from the surface down. */
const DEPTH: Record<Species["levels"][number], number> = { top: 0, mid: 1, bottom: 2 };

/** One scale for all: the longest animal takes this share of the width, up to a size where photos stay sharp. */
function scaleFor(animals: readonly Species[], width: number): number {
  const longest = Math.max(...animals.map(wholeLengthCm));
  return Math.min(36, (width * (width < 700 ? 0.62 : 0.3)) / longest);
}

/** Moves the animals of the lanes over the canvas and their links along with them. */
function letSwim(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  lanes: readonly Lane[],
  portraits: ReadonlyMap<string, Portrait>,
  shells: ReadonlySet<string>,
): () => void {
  const c = canvas.getContext("2d");
  if (!c) return () => {};
  const { clientWidth: width, clientHeight: height } = stage;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);

  const state = lanes.map((lane) => ({ lane, gone: 0, flow: 1, held: null as string | null }));
  const links = new Map(
    [...stage.querySelectorAll<HTMLElement>("[data-party]")].map((el) => [el.dataset.party, el]),
  );
  let time = 40;
  let beat = 0;

  const draw = () => {
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, width, height);
    for (const { lane, gone, flow } of state)
      for (const party of lane.parties) {
        const x = placeIn(lane, party, gone);
        const link = links.get(party.id);
        if (link) link.style.transform = `translateX(${(x - party.width / 2).toFixed(1)}px)`;
        const portrait = portraits.get(party.id);
        if (!portrait || x + party.width / 2 < -20 || x - party.width / 2 > width + 20) continue;
        const still = shells.has(party.id);
        // From back to front, with the first of the group last.
        for (let i = party.fellows.length - 1; i >= 0; i--) {
          const fellow = party.fellows[i];
          const own = i * 2.1 + party.x * 0.01;
          paintAnimal(c, portrait, {
            x: x + fellow.x * -lane.way + Math.sin(time * 0.43 + own) * 5,
            y: lane.y + fellow.y + Math.sin(time * 0.61 + own * 1.7) * 5,
            length: party.length,
            face: lane.way,
            roll: Math.sin(time * 0.5 + own) * 0.03,
            beat: beat * (150 / (party.length + 60)) + own,
            bend: still ? 0 : 0.3 + 0.35 * flow,
          });
        }
      }
  };

  let stop: (() => void) | null = null;
  const run = () => {
    stop ??= everyFrame((seconds) => {
      time += seconds;
      let pace = 0;
      for (const one of state) {
        // It slows down for whoever wants to press it, and then goes on.
        one.flow += ((one.held ? 0 : 1) - one.flow) * (1 - Math.exp(-seconds * 5));
        one.gone += one.lane.pace * one.flow * seconds;
        pace = Math.max(pace, one.flow);
      }
      beat += seconds * (2.6 + pace * 4.4);
      draw();
      return true;
    });
  };
  const rest = () => {
    stop?.();
    stop = null;
  };
  const view = new IntersectionObserver(([entry]) => (entry.isIntersecting ? run() : rest()));
  view.observe(stage);

  const laneOf = (target: EventTarget | null) => {
    const id = (target as Element | null)?.closest<HTMLElement>("[data-party]")?.dataset.party;
    return { id, one: state.find(({ lane }) => lane.parties.some((p) => p.id === id)) };
  };
  const hold = (event: Event) => {
    const { id, one } = laneOf(event.target);
    if (!id || !one) return;
    one.held = id;
    if (event.type !== "focusin") return;
    // Whoever comes by keyboard gets the whole animal into view.
    const party = one.lane.parties.find((p) => p.id === id);
    if (!party || !(event.target as Element).matches(":focus-visible")) return;
    const x = placeIn(one.lane, party, one.gone);
    const margin = party.width / 2 + 24;
    const want = Math.min(Math.max(x, margin), Math.max(margin, width - margin));
    one.gone += (want - x) * one.lane.way;
    draw();
  };
  const release = (event: Event) => {
    const { one } = laneOf(event.target);
    if (one) one.held = null;
  };
  stage.addEventListener("pointerover", hold);
  stage.addEventListener("pointerout", release);
  stage.addEventListener("focusin", hold);
  stage.addEventListener("focusout", release);
  draw();
  return () => {
    rest();
    view.disconnect();
    stage.removeEventListener("pointerover", hold);
    stage.removeEventListener("pointerout", release);
    stage.removeEventListener("focusin", hold);
    stage.removeEventListener("focusout", release);
  };
}

interface NameProps {
  species: Species;
}

function Name({ species }: NameProps) {
  const prefs = usePrefs();
  return (
    <>
      <span className="title block text-lg leading-6 text-balance decoration-rim decoration-1 underline-offset-4 group-hover:underline">
        {displayName(species.name)}
      </span>
      <span className="block">{fmtLength(species.sizeCm, prefs)}</span>
    </>
  );
}

/** Animals that cross the water at their true size beside one another. Each is a link. */
export function Swim({ label, animals }: SwimProps) {
  const reduced = useReducedMotion();
  const calm = usePrinting() || reduced;
  const [box, width] = useWidth<HTMLDivElement>();
  const { shapeOf, ready } = useShapes();
  return (
    <div
      ref={box}
      className="relative left-[calc(-1*var(--gutter))] w-screen [contain:inline-size] print:left-0 print:w-full"
    >
      {width > 0 &&
        ready &&
        (calm ? (
          <Still label={label} animals={animals} width={width} />
        ) : (
          <Stage key={width} label={label} animals={animals} width={width} shapeOf={shapeOf} />
        ))}
    </div>
  );
}

function Stage({
  label,
  animals,
  width,
  shapeOf,
}: SwimProps & { width: number; shapeOf: (species: Species) => Shape }) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const plan = useMemo(() => {
    const phone = width < 700;
    const scale = scaleFor(animals, width);
    return planLanes(
      animals.map((s) => {
        const length = wholeLengthCm(s) * scale;
        return {
          id: s.id,
          length,
          height: length / shapeOf(s).aspect,
          school: schoolOf(s, length),
          label: labelWidth(displayName(s.name)),
          depth: DEPTH[s.levels[0]],
        };
      }),
      { width, lanes: phone ? 4 : 3, gap: phone ? 48 : 90, below: phone ? 78 : 86 },
    );
  }, [animals, width, shapeOf]);

  useEffect(() => {
    const [host, paper] = [stage.current, canvas.current];
    if (!host || !paper) return;
    let stop: (() => void) | null = null;
    let here = true;
    const density = Math.min(2, window.devicePixelRatio || 1);
    const all = plan.lanes.flatMap((lane) => lane.parties);
    void Promise.all(
      animals.map(async (species) => {
        const length = all.find((party) => party.id === species.id)?.length ?? 0;
        const { url, aspect } = shapeOf(species);
        const look = { photo: url, species };
        return [species.id, await makePortrait(look, length, length / aspect, density)] as const;
      }),
    ).then((made) => {
      if (!here) return;
      const portraits = new Map(made.flatMap(([id, p]) => (p ? [[id, p] as const] : [])));
      const shells = new Set(animals.filter((s) => s.kind !== "fish").map((s) => s.id));
      stop = letSwim(host, paper, plan.lanes, portraits, shells);
      host.style.opacity = "";
    });
    return () => {
      here = false;
      stop?.();
    };
  }, [animals, plan, shapeOf]);

  return (
    <div
      ref={stage}
      className="relative overflow-clip transition-opacity duration-500 print:hidden"
      style={{ height: plan.height, opacity: 0 }}
    >
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
      <ul aria-label={label}>
        {plan.lanes.flatMap((lane) =>
          lane.parties.map((party) => {
            const species = animals.find((s) => s.id === party.id);
            return (
              species && (
                <li
                  key={party.id}
                  data-party={party.id}
                  className="absolute left-0"
                  style={{ top: lane.y - party.height / 2 - 6, width: party.width }}
                >
                  <Link
                    to={libraryPath("species", party.id)}
                    className="group block rounded-lg text-center outline-offset-2"
                    style={{ paddingTop: party.height + 14 }}
                  >
                    <Name species={species} />
                  </Link>
                </li>
              )
            );
          }),
        )}
      </ul>
    </div>
  );
}

/** The same animals at the same scale for whoever asked for less movement. */
function Still({ label, animals, width }: SwimProps & { width: number }) {
  const scale = scaleFor(animals, width) * 0.86;
  return (
    <ul
      aria-label={label}
      className="gutter flex flex-wrap items-end justify-between gap-x-12 gap-y-12 max-md:gap-x-6 print:px-0"
    >
      {animals.map((s) => (
        <li key={s.id} style={{ width: Math.max(150, wholeLengthCm(s) * scale) }}>
          <Link
            to={libraryPath("species", s.id)}
            className="group block rounded-lg outline-offset-6"
          >
            <span className="mb-3.5 block" style={{ width: wholeLengthCm(s) * scale }}>
              <SpeciesFigure species={s} decorative className="w-full" />
            </span>
            <Name species={s} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
