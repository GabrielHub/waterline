import clsx from "clsx";
import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";
import { common } from "../copy/common";
import type { Kb } from "../data";
import type { Species } from "../data/schema";
import { wholeLengthCm } from "../domain/size";
import { glassThicknessMm } from "../domain/geometry";
import { listNames, lowerName, pluralName, sentence } from "../domain/names";
import { tankFit } from "../domain/stocking";
import { usePrefs } from "../domain/store";
import { CAP_ID, DIRT_ID } from "../domain/substrate";
import type { Livestock, Preferences, TankDesign } from "../domain/types";
import { fmtLength, fmtVolume } from "../domain/units";
import { BedFace, BedSlope } from "./cutaway/Bed";
import { rulerSteps, shownCounts } from "./cutaway/layout";
import type { Shoal } from "./cutaway/layout";
import { useSpots } from "./cutaway/useSpots";
import { overRimCm, thingsOf } from "./cutaway/things";
import type { Thing } from "./cutaway/things";
import { useThingIndex } from "./cutaway/useThingIndex";
import { surfacePath, useWaterline } from "./cutaway/waterline";
import { cutoutUrl, useAssetIndex } from "./figures/assetIndex";
import type { AssetEntry } from "./figures/assetIndex";
import { engravedAspect } from "./figures/engraved";
import { useWidth } from "./hooks";
import { ShoalCanvas } from "./shoal/ShoalCanvas";
import type { ShoalGroup, ShoalHandle } from "./shoal/ShoalCanvas";
import { restsOnBottom, walks } from "./shoal/manner";
import { splash } from "./shoal/splash";
import type { Swimmer } from "./shoal/swim";
import { modelFor } from "./speciesModel";
import { AtSurface } from "./surface/atSurface";
import { dock, useSubmerged } from "./surface/level";

export interface CutawayProps {
  design: TankDesign;
  /** Null while the knowledge base loads: the tank is drawn, the animals follow. */
  kb: Kb | null;
  /** Species to bring forward, for example the ones an issue is about. The rest fade. */
  highlight?: string | readonly string[] | null;
  /** Makes the animals clickable. */
  onPick?: (speciesId: string) => void;
  /** Animals being considered. They swim in with an outline and are not counted as part of the tank. */
  preview?: Livestock | readonly Livestock[] | null;
  /**
   * Upper limit for the height of the drawing in px. Tall tanks get narrower instead. What stands above the rim comes
   * on top, so that the same tank has the same size with every filter.
   */
  maxHeight?: number;
  /** Keeps a line free for the note under the drawing, so a preview does not move what follows. */
  reserveNote?: boolean;
  /** Says how to fill a tank without animals. False while adding them is not possible yet. */
  emptyNote?: boolean;
  /** Names the animals the tank is too small for and what they need. False where an answer beside it does. */
  needsNote?: boolean;
  /**
   * The surface of the page is the surface of this tank. Goes at the very top of the `deep` band of a page, and moves
   * itself up so that the two levels meet.
   */
  afloat?: boolean;
  /** Stands over the drawing, at the places it speaks about. */
  notes?: (at: DrawnTank) => ReactNode;
  className?: string;
}

/** Where the drawing has what, in px from its top left corner. */
export interface DrawnTank {
  /** Inside of the glass on both sides, and its thickness. */
  left: number;
  right: number;
  wall: number;
  surface: number;
  floor: number;
  /** End of the drawing, under the ruler. */
  foot: number;
  pxPerCm: number;
  things: readonly Thing[];
}

interface Group {
  key: string;
  species: Species;
  count: number;
  shown: number;
  preview: boolean;
  /** Why the tank is too small for it, or null. */
  needs: string | null;
  lengthCm: number;
  heightCm: number;
  photo: string | null;
}

const MARGIN = { top: 14, right: 54, bottom: 34, left: 1 };
/** Below this width in px the drawing gets all of it, and the height is only read aloud. */
const SLIM = 480;
const GLASS: Record<TankDesign["tank"]["glass"], string> = {
  standard: "light-dark(#a7cbbd, #4a7a6d)",
  "low-iron": "light-dark(#c5dde0, #4d7078)",
  acrylic: "light-dark(#d9e0e3, #5b6b70)",
};
const FRAME: Record<Exclude<TankDesign["tank"]["frame"], "rimless">, string> = {
  black: "light-dark(#1d2628, #06100f)",
  brass: "#a88743",
  oak: "#b18f63",
};
const FRAME_CM = 2;

function shortfall(design: TankDesign, species: Species, prefs: Preferences): string | null {
  const { volumeOk, lengthOk, shortfall: short } = tankFit(design, species);
  // Elsewhere a tank that is only small for them is said to work.
  if (short !== "stop") return null;
  const needs = [
    volumeOk ? null : common.cutaway.needsVolume(fmtVolume(species.minTankL, prefs)),
    lengthOk ? null : common.cutaway.needsLength(fmtLength(species.minTankLengthCm, prefs)),
  ].filter((text) => text !== null);
  return needs.length ? needs.join(` ${common.cutaway.and} `) : null;
}

function toGroups(
  design: TankDesign,
  kb: Kb | null,
  preview: readonly Livestock[],
  prefs: Preferences,
  indexes: Record<"fish" | "critters", ReadonlyMap<string, AssetEntry>>,
): Group[] {
  const rows = [
    ...design.livestock.map((row) => ({ row, preview: false })),
    ...preview.filter((row) => row.count > 0).map((row) => ({ row, preview: true })),
  ].flatMap(({ row, preview: isPreview }) => {
    const species = kb?.speciesById.get(row.speciesId);
    return species && row.count > 0 ? [{ row, species, preview: isPreview }] : [];
  });
  const shown = shownCounts(rows.map(({ row }) => row.count));
  return rows.map(({ row, species, preview: isPreview }, i) => {
    const model = modelFor(species, row.variety);
    const aspect = model ? indexes[model.folder].get(model.asset)?.aspect : undefined;
    return {
      key: `${isPreview ? "preview:" : ""}${species.id}`,
      species,
      count: row.count,
      shown: shown[i],
      preview: isPreview,
      needs: shortfall(design, species, prefs),
      lengthCm: wholeLengthCm(species),
      heightCm: wholeLengthCm(species) / (aspect ?? engravedAspect(species)),
      photo: model && aspect ? cutoutUrl(model.folder, model.asset) : null,
    };
  });
}

function Ruler({
  lengthCm,
  scale,
  prefs,
}: {
  lengthCm: number;
  scale: number;
  prefs: Preferences;
}) {
  const inches = prefs.length === "in";
  const unitCm = inches ? 2.54 : 1;
  const total = lengthCm / unitCm;
  const steps = rulerSteps(scale * unitCm, inches);
  const ticks = Array.from(
    { length: Math.floor(total / steps.tick + 1e-6) + 1 },
    (_, i) => i * steps.tick,
  );
  const end = lengthCm * scale;
  return (
    <g className="fill-silt stroke-rim text-xs" aria-hidden>
      <path
        d={`M0 0H${end}${ticks.map((t) => `M${t * unitCm * scale} 0v${t % steps.label === 0 ? 6 : 3}`).join("")}M${end} 0v6`}
        fill="none"
      />
      {ticks
        // The full length is always labelled, so numbers that would run into it are left out.
        .filter((t) => t % steps.label === 0 && end - t * unitCm * scale > 56)
        .map((t) => (
          <text
            key={t}
            x={t * unitCm * scale}
            y={19}
            textAnchor={t === 0 ? "start" : "middle"}
            stroke="none"
          >
            {t}
          </text>
        ))}
      <text x={end} y={19} textAnchor="end" stroke="none" className="fill-ink">
        {fmtLength(lengthCm, prefs)}
      </text>
    </g>
  );
}

/**
 * The same object until its content changes, so that what depends on it does not start over with every render.
 * `key` stands for the content where that is long.
 */
function useStable<T>(value: T, key = JSON.stringify(value)): T {
  // The key stands for the value.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => value, [key]);
}

/** The tank as a section drawing: everything in it at true size, at the height in the water where it lives. */
export function Cutaway({
  design,
  kb,
  highlight,
  onPick,
  preview,
  maxHeight = 520,
  reserveNote = false,
  emptyNote = true,
  needsNote = true,
  afloat: wantsAfloat = false,
  notes,
  className,
}: CutawayProps) {
  const id = useId();
  const afloat = useContext(AtSurface) && wantsAfloat;
  /** The tank has stayed in view and the surface of the page has not, so it gets its own line back. */
  const own = useSubmerged(dock()) || !afloat;
  const prefs = usePrefs();
  const [box, width] = useWidth<HTMLDivElement>();
  const indexes = { fish: useAssetIndex("fish"), critters: useAssetIndex("critters") };
  const drawing = useRef<SVGSVGElement>(null);
  const shoal = useRef<ShoalHandle>(null);
  const label = useRef<HTMLSpanElement>(null);
  /** The animal under the pointer, or the first one of a school that has the focus. */
  const [active, setActive] = useState<Swimmer | null>(null);
  const [ring, setRing] = useState<string | null>(null);
  const [settled, setSettled] = useState(false);
  /** Grows with every animal that breaks the surface. */
  const [stirred, setStirred] = useState(0);

  const { tank, scene } = design;
  const { lengthCm, heightCm } = tank;
  const waterCm = Math.max(1, heightCm - tank.waterGapCm);
  const wall = glassThicknessMm(tank) / 10;

  const groups = toGroups(design, kb, preview ? [preview].flat() : [], prefs, indexes);
  const shoals = groups.map((g): Shoal => ({
    key: g.key,
    kind: g.species.id,
    count: g.shown,
    lengthCm: g.lengthCm,
    heightCm: g.heightCm,
    levels: g.species.levels,
    rests: restsOnBottom(g.species),
    schools: g.species.minGroup >= 4,
  }));
  const inside = {
    lengthCm,
    waterCm,
    frontCm: scene.substrate.frontCm,
    backCm: scene.substrate.backCm,
  };
  const spots = useSpots(shoals, inside, design.id);

  const line = useRef<SVGPathElement>(null);
  const body = useRef<SVGPathElement>(null);
  useWaterline({ line, body, lengthCm, levelCm: waterCm, load: stirred });

  const loaded = kb !== null;
  useEffect(() => {
    if (!loaded) return;
    const timer = window.setTimeout(() => setSettled(true), 400);
    return () => window.clearTimeout(timer);
  }, [loaded]);

  const slim = width < SLIM;
  const right = slim ? MARGIN.left : MARGIN.right;
  // An animal longer than the tank sticks out on both sides, so the drawing makes room for all of it.
  const outside = Math.max(0, ...groups.map((g) => g.lengthCm * 1.04 - lengthCm)) / 2;
  const scale = Math.max(
    0.5,
    Math.min(
      (width - MARGIN.left - right) / (lengthCm + (wall + outside) * 2),
      (maxHeight - MARGIN.top - MARGIN.bottom) / (heightCm + wall),
    ),
  );
  const ox = MARGIN.left + (wall + outside) * scale;
  // A filter on the rim needs room above it. Over the surface of a page there is enough.
  const topCm = heightCm + (afloat ? 0 : overRimCm(scene.items));
  const oy = MARGIN.top + topCm * scale;
  const height = oy + wall * scale + MARGIN.bottom;

  const wanted = typeof highlight === "string" ? [highlight] : (highlight ?? []);
  const activeGroup = active && groups.find((g) => g.key === active.school.key);
  const focused = activeGroup ? [activeGroup.species.id] : wanted;
  const inTank = groups.map((g): ShoalGroup => ({
    key: g.key,
    kind: g.species.id,
    considered: g.preview,
    lengthCm: g.lengthCm,
    heightCm: g.heightCm,
    schools: g.species.minGroup >= 4,
    rests: restsOnBottom(g.species),
    walks: walks(g.species),
    photo: g.photo,
    species: g.species,
    tooBig: g.needs !== null,
    faded: focused.length > 0 && !focused.includes(g.species.id),
  }));
  const living = useStable(
    inTank,
    JSON.stringify(inTank.map(({ species, ...group }) => [species.id, group])),
  );
  const tankBox = useStable(inside);
  const index = useThingIndex();
  // Their pictures are large. Before the animals are known, those would only be held up by them.
  const known = kb !== null;
  const things = useMemo(
    () => (known ? thingsOf({ scene, tank }, index) : []),
    [known, scene, tank, index],
  );
  const nameOf = (g: Group) =>
    g.preview
      ? common.cutaway.considering(sentence(g.species.name), g.count)
      : common.cutaway.pick(sentence(g.species.name), g.count);

  const say = (intro: string, list: readonly Group[]): string[] =>
    list.length === 0
      ? []
      : [
          intro,
          ...list.map((g) =>
            common.cutaway.animal(
              sentence(g.species.name),
              g.count,
              fmtLength(g.lengthCm, prefs),
              listNames(g.species.levels.map((level) => common.cutaway.levels[level])),
            ),
          ),
        ];

  const tooSmall = groups.filter((g) => g.needs);
  const total = groups.reduce((sum, g) => sum + g.count, 0);
  const shownTotal = groups.reduce((sum, g) => sum + g.shown, 0);
  const frame = tank.frame === "rimless" ? null : FRAME[tank.frame];
  const dirted = design.substrateId === DIRT_ID;
  const [fine, coarse] = kb?.materialsById.get(dirted ? CAP_ID : design.substrateId)?.grainMm ?? [
    2, 2,
  ];
  const grain = (fine + coarse) / 2;
  /**
   * New animals fall from here. Over a page surface there is room for a real drop. On a phone the lines above the title
   * are close, and nothing should fall across them.
   */
  const air = afloat ? (slim ? 84 : 150) : 64;
  const waterTop = oy - waterCm * scale;

  const pointAt = (event: PointerEvent): Swimmer | null => {
    const corner = drawing.current?.getBoundingClientRect();
    if (!corner) return null;
    return shoal.current?.pick(event.clientX - corner.left, event.clientY - corner.top) ?? null;
  };
  const moveLabel = () => {
    const tag = label.current;
    if (!tag || !active || !activeGroup) return;
    const x = Math.min(Math.max(ox + active.x * scale, 80), Math.max(80, width - 80));
    const y = oy - (active.y + activeGroup.heightCm / 2) * scale - 6;
    tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  };
  const restingWater = `${surfacePath(lengthCm, waterCm, () => 0)}L${lengthCm} 0L0 0Z`;

  return (
    <figure className={clsx("min-w-0", className)} aria-label={common.cutaway.label(design.name)}>
      <div
        ref={box}
        // On paper the words below stand in for it: it is sized for the window, and browsers let its grain and its
        // canvas cover the text of the page.
        className="relative [contain:inline-size] print:hidden"
        style={afloat ? { marginTop: -waterTop } : undefined}
      >
        {width > 0 && (
          <svg
            width={width}
            height={height}
            aria-hidden
            className="pointer-events-none absolute top-0 left-0 block overflow-visible"
          >
            <g transform={`translate(${ox} ${oy}) scale(${scale})`}>
              <linearGradient id={`${id}-light`} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="var(--ink)" stopOpacity={0.2} />
                <stop offset="1" stopColor="var(--ink)" stopOpacity={0.05} />
              </linearGradient>
              {/* The lamp hangs above, and water swallows its light on the way down. */}
              <path
                ref={body}
                d={restingWater}
                fill={afloat ? "transparent" : `url(#${id}-light)`}
              />
              <BedSlope substrate={scene.substrate} lengthCm={lengthCm} grainMm={grain} />
            </g>
          </svg>
        )}
        {width > 0 && (
          <ShoalCanvas
            ref={shoal}
            groups={living}
            spots={spots}
            things={things}
            box={tankBox}
            tank={design.id}
            width={width}
            height={height}
            left={ox}
            floor={oy}
            pxPerCm={scale}
            air={air}
            afloat={afloat}
            lively={settled}
            ring={ring}
            onSplash={({ xCm, lengthCm: long, share }) => {
              const corner = drawing.current?.getBoundingClientRect().left ?? 0;
              if (!own) splash(corner + ox + xCm * scale, long * scale, share);
              else setStirred((n) => n + (1 + Math.abs(long) / 6) * share);
            }}
            onMove={moveLabel}
          />
        )}
        {width > 0 && (
          <svg
            ref={drawing}
            width={width}
            height={height}
            {...(onPick
              ? { role: "group", "aria-describedby": `${id}-text` }
              : { "aria-hidden": true })}
            className={clsx(
              "relative block overflow-visible",
              activeGroup && onPick && "cursor-pointer",
            )}
            onPointerMove={(event) => setActive(pointAt(event))}
            onPointerLeave={() => setActive(null)}
            onClick={(event) => {
              const group = groups.find(
                (g) => g.key === pointAt(event as unknown as PointerEvent)?.school.key,
              );
              if (group) onPick?.(group.species.id);
            }}
          >
            <g transform={`translate(${ox} ${oy}) scale(${scale})`}>
              <BedFace
                substrate={scene.substrate}
                lengthCm={lengthCm}
                grainMm={grain}
                dirted={dirted}
              />

              {/* For the keyboard and screen readers, where a press does something. The animals themselves are on
                  the canvas, and the text below names them all. */}
              {(onPick ? groups : []).map((g) => (
                <g
                  key={g.key}
                  role="button"
                  tabIndex={0}
                  aria-label={nameOf(g)}
                  className="outline-none"
                  onFocus={(event) => {
                    if (!event.currentTarget.matches(":focus-visible")) return;
                    setActive(shoal.current?.first(g.key) ?? null);
                    setRing(g.key);
                  }}
                  onBlur={() => {
                    setActive(null);
                    setRing(null);
                  }}
                  onClick={(event) => {
                    // A press of a screen reader has no position to look up.
                    if (event.detail === 0) onPick?.(g.species.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    onPick?.(g.species.id);
                  }}
                >
                  <rect
                    y={-waterCm}
                    width={lengthCm}
                    height={waterCm}
                    fill="none"
                    pointerEvents="none"
                  />
                </g>
              ))}

              <path
                ref={line}
                d={surfacePath(lengthCm, waterCm, () => 0)}
                fill="none"
                stroke="var(--ink)"
                strokeOpacity={own ? 0.62 : 0}
                className="transition-[stroke-opacity] duration-300"
                strokeWidth={1.25 / scale}
                strokeLinejoin="round"
              />
            </g>

            <Panes {...{ tank, wall, scale, ox, oy, frame, afloat }} />

            <g transform={`translate(${ox} ${oy + wall * scale + 7})`}>
              <Ruler lengthCm={lengthCm} scale={scale} prefs={prefs} />
            </g>
            {!slim && (
              <g
                transform={`translate(${ox + (lengthCm + wall) * scale + 7} ${oy})`}
                className="fill-silt stroke-rim text-xs"
                aria-hidden
              >
                <path d={`M0 0h6M0 ${-waterCm * scale}h6M0 0V${-waterCm * scale}`} fill="none" />
                <text x={9} y={(-waterCm * scale) / 2} dy="0.32em" stroke="none">
                  {fmtLength(waterCm, prefs)}
                </text>
              </g>
            )}
          </svg>
        )}
        {activeGroup && (
          <span
            ref={label}
            aria-hidden
            className="pointer-events-none absolute top-0 left-0 z-10 rounded-full bg-ink px-3 py-1 text-xs whitespace-nowrap text-paper"
          >
            {nameOf(activeGroup)}
          </span>
        )}
        {width > 0 &&
          notes?.({
            left: ox,
            right: ox + lengthCm * scale,
            wall: wall * scale,
            surface: waterTop,
            floor: oy,
            foot: height,
            pxPerCm: scale,
            things,
          })}
      </div>

      <div className={clsx("print:hidden", reserveNote && "min-h-6")}>
        {tooSmall.length > 0 && (
          <p className="mt-1 text-sm text-cardinal">
            {[
              common.cutaway.tooSmallLead,
              ...(needsNote ? tooSmall : []).map((g) =>
                common.cutaway.tooSmall(
                  sentence(g.count > 1 ? pluralName(g.species.name) : lowerName(g.species.name)),
                  g.needs ?? "",
                  g.count,
                ),
              ),
            ].join(" ")}
          </p>
        )}
        {shownTotal < total && (
          <p className="mt-1 text-sm text-silt">{common.cutaway.capped(shownTotal, total)}</p>
        )}
        {emptyNote && loaded && groups.length === 0 && (
          <p className="mt-1 text-sm text-silt">{common.cutaway.empty}</p>
        )}
      </div>

      <p id={`${id}-text`} className="sr-only print:not-sr-only">
        {[
          common.cutaway.size(
            fmtLength(lengthCm, prefs),
            fmtLength(tank.widthCm, prefs),
            fmtLength(heightCm, prefs),
          ),
          common.cutaway.water(fmtLength(waterCm, prefs)),
          scene.substrate.frontCm + scene.substrate.backCm > 0
            ? common.cutaway.substrate(
                fmtLength(scene.substrate.frontCm, prefs),
                fmtLength(scene.substrate.backCm, prefs),
              )
            : common.cutaway.bare,
          ...say(
            common.cutaway.animalsIntro,
            groups.filter((g) => !g.preview),
          ),
          ...say(
            common.cutaway.consideredIntro,
            groups.filter((g) => g.preview),
          ),
        ].join(" ")}
      </p>
    </figure>
  );
}

interface PanesProps {
  tank: TankDesign["tank"];
  wall: number;
  scale: number;
  ox: number;
  oy: number;
  frame: string | null;
  afloat: boolean;
}

/**
 * The cut edges of the glass at their real thickness, plus rim, base trim and lid. A tank that is afloat ends in a
 * thin line of glass whatever frame it has: the title of the page stands there.
 */
function Panes({ tank, wall, scale, ox, oy, frame, afloat }: PanesProps) {
  const t = wall * scale;
  const w = tank.lengthCm * scale;
  const h = tank.heightCm * scale;
  const trim = FRAME_CM * scale;
  const left = ox - t;
  const glass = {
    fill: GLASS[tank.glass],
    fillOpacity: 0.42,
    stroke: "var(--ink)",
    strokeOpacity: 0.4,
    strokeWidth: 1,
  };
  return (
    <g pointerEvents="none">
      <rect x={left} y={oy - h} width={t} height={h} {...glass} />
      <rect x={ox + w} y={oy - h} width={t} height={h} {...glass} />
      <rect x={left} y={oy} width={w + t * 2} height={t} {...glass} />
      {tank.lid && <rect x={left} y={oy - h - 4} width={w + t * 2} height={3} {...glass} />}
      {frame && afloat && (
        <rect x={left} y={oy - h} width={w + t * 2} height={2} {...glass} opacity={0.55} />
      )}
      {frame && (
        <g fill={frame}>
          {!afloat && <rect x={left - 1} y={oy - h - 1} width={w + t * 2 + 2} height={trim} />}
          <rect x={left - 1} y={oy + t + 1 - trim} width={w + t * 2 + 2} height={trim} />
        </g>
      )}
    </g>
  );
}
