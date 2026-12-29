import { ChevronsUpDown } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { PointerEvent, ReactNode } from "react";
import { isCalm, springEasing, useMedia, useWidth } from "../../../ui";
import { tools as copy } from "../../../copy/tools";
import { levelDropCm } from "../../../domain/calculators";
import type { ShapeDims, TankShape } from "../../../domain/geometry";
import { surfaceAreaCm2 } from "../../../domain/geometry";
import { fmtWater } from "../../../domain/units";
import type { ToolContext } from "../context";
import { Ground } from "./Ground";
import { outlineOf } from "./shapes";
import { useFollow } from "./useFollow";
import { WIDE } from "./wide";

/** Room beside a drawing for the words there, px, and how far the walls stand out above the rim. */
const BESIDE = { wide: 140, narrow: 56, none: 2 };
const RIM = 6;
/** So far below the surface the title of the page ends, px. */
const CLEAR = 90;
const GLASS = "stroke-ink/80";
const WATER = "fill-rim/30";

interface FrameProps {
  /** What the drawing shows, for people who cannot see it. */
  label: string;
  /** Size of the tank, cm. */
  across: number;
  tall: number;
  /** Where the water stands, cm from the top. On wide screens the surface of the page is this one. */
  surface: number;
  maxHeight: number;
  beside: number;
  caption?: string;
  /** Receives px per cm. */
  children: (scale: number, afloat: boolean) => ReactNode;
}

/** Sizes a drawing in cm to the column it stands in, and hangs it into the surface of the page. */
function Frame(props: FrameProps) {
  const { label, across, tall, surface, maxHeight, beside, caption, children } = props;
  const [ref, width] = useWidth<HTMLDivElement>();
  const afloat = useMedia(WIDE);
  const scale = Math.max(0.01, Math.min((width - beside) / across, maxHeight / tall));
  return (
    <figure>
      <div ref={ref} className="[contain:inline-size]">
        {width > 0 && (
          <svg
            width={across * scale + beside}
            height={tall * scale + RIM + 2}
            role="img"
            aria-label={label}
            className="block overflow-visible"
            style={afloat ? { marginTop: -RIM - surface * scale } : undefined}
          >
            <g transform={`translate(1.5 ${RIM})`}>{children(scale, afloat)}</g>
          </svg>
        )}
      </div>
      {caption && <figcaption className="mt-3 text-sm text-silt">{caption}</figcaption>}
    </figure>
  );
}

interface CloudProps {
  /** The dose. A new one is poured in anew. */
  dose: string;
  width: number;
  /** How deep the water is that it spreads through, px. */
  deep: number;
}

/** A dose spreading from the surface. */
function Cloud({ dose, width, deep }: CloudProps) {
  const id = useId();
  const cloud = useRef<SVGEllipseElement>(null);
  const last = useRef(dose);
  useEffect(() => {
    if (last.current === dose) return;
    last.current = dose;
    if (isCalm()) return;
    cloud.current?.animate(
      { transform: ["scale(0.12, 0.05)", "none"] },
      { duration: 1400, easing: springEasing("settle") },
    );
  }, [dose]);
  return (
    <>
      <radialGradient id={id}>
        <stop offset="0" stopOpacity="0.62" className="[stop-color:var(--ink)]" />
        <stop offset="0.5" stopOpacity="0.24" className="[stop-color:var(--ink)]" />
        <stop offset="1" stopOpacity="0" className="[stop-color:var(--ink)]" />
      </radialGradient>
      <ellipse
        ref={cloud}
        cx={width / 2}
        rx={width * 0.46}
        ry={Math.max(8, deep)}
        fill={`url(#${id})`}
        style={{ transformOrigin: `${width / 2}px 0` }}
      />
    </>
  );
}

interface HandleProps {
  x: number;
  y: number;
  onHold: () => void;
  /** Called with how far the finger is from where it took hold, px. */
  onPull: (by: number) => void;
}

/** The knob on the water line. The figure in the sentence does the same for the keyboard and for screen readers. */
function Handle({ x, y, onHold, onPull }: HandleProps) {
  const from = useRef<number | null>(null);
  const release = () => {
    from.current = null;
  };
  return (
    <g
      transform={`translate(${x} ${y})`}
      className="cursor-ns-resize touch-none text-paper"
      onPointerDown={(event: PointerEvent<SVGGElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        from.current = event.clientY;
        onHold();
      }}
      onPointerMove={(event) => {
        if (from.current !== null) onPull(event.clientY - from.current);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <circle r={24} fill="transparent" />
      <circle r={16} className="fill-ink" />
      <ChevronsUpDown x={-9} y={-9} size={18} aria-hidden />
    </g>
  );
}

interface TankSketchProps {
  label: string;
  /** Inside size of the face that is shown, cm. */
  acrossCm: number;
  heightCm: number;
  /** Where the surface is now. */
  levelCm: number;
  /** Where the surface was before. */
  wasCm?: number;
  /** Depth of the substrate at the left and at the right. */
  bedCm: readonly [number, number];
  /** Depth of the potting soil under the sand, included in the bed. */
  soilCm?: number;
  /** The texture of the substrate. */
  asset: string;
  /** How far the water has gone down, in words, beside the drawing. */
  gone?: string;
  /** Words above the bed at its left and right end. */
  bedLabels?: readonly [string, string];
  /** A dose, with the height down to which the water is meant for it, and how much water that is. */
  poured?: { dose: string; toCm: number; treats: string };
  /** Lets the reader pull the water line up and down. */
  onLevel?: (cm: number) => void;
  caption?: string;
}

/** A tank cut open, true to scale: glass, water, bed, and the water that is missing. */
export function TankSketch({
  label,
  asset,
  gone,
  bedLabels,
  poured,
  onLevel,
  caption,
  ...sizes
}: TankSketchProps) {
  const id = useId();
  /** The level at which the finger took hold. */
  const grip = useRef(0);
  const { across, tall, level, was, left, right, soil, down } = useFollow({
    across: sizes.acrossCm,
    tall: sizes.heightCm,
    level: sizes.levelCm,
    was: sizes.wasCm ?? sizes.levelCm,
    left: sizes.bedCm[0],
    right: sizes.bedCm[1],
    soil: sizes.soilCm ?? 0,
    down: poured?.toCm ?? 0,
  });
  return (
    <Frame
      label={label}
      across={across}
      tall={tall}
      surface={tall - was}
      maxHeight={460}
      beside={useMedia(WIDE) && (gone || poured) ? BESIDE.wide : BESIDE.none}
      caption={caption}
    >
      {(scale, afloat) => {
        const w = across * scale;
        const h = tall * scale;
        const y = (cm: number) => h - Math.min(tall, Math.max(0, cm)) * scale;
        const lowered = was - level > 0.05;
        return (
          <>
            <defs>
              <clipPath id={`${id}-tank`}>
                <path d={`M0 0H${w}V${h - 4}q0 4 -4 4H4q-4 0 -4 -4Z`} />
              </clipPath>
              <Ground id={`${id}-bed`} asset={asset} />
              {soil > 0 && <Ground id={`${id}-soil`} asset="aqua-soil" />}
              <linearGradient id={`${id}-shade`} x2="0" y2="1">
                <stop offset="0" stopOpacity="0" />
                <stop offset="1" stopOpacity="0.45" />
              </linearGradient>
            </defs>
            <g clipPath={`url(#${id}-tank)`}>
              <rect y={y(level)} width={w} height={h} className={WATER} />
              <path d={`M0 ${h}V${y(left)}L${w} ${y(right)}V${h}Z`} fill={`url(#${id}-bed)`} />
              {soil > 0 && (
                <path
                  d={`M0 ${h}V${y(Math.min(soil, left))}L${w} ${y(Math.min(soil, right))}V${h}Z`}
                  fill={`url(#${id}-soil)`}
                />
              )}
              <path d={`M0 ${h}V${y(left)}L${w} ${y(right)}V${h}Z`} fill={`url(#${id}-shade)`} />
            </g>
            {poured && (
              <>
                <svg y={y(level)} width={w} height={h - y(level)}>
                  <Cloud dose={poured.dose} width={w} deep={y(down) - y(level)} />
                </svg>
                {poured.toCm > 0 && <WaterLine y={y(down)} width={w} old />}
              </>
            )}
            {lowered && !afloat && <WaterLine y={y(was)} width={w} old />}
            {(lowered || !afloat) && <WaterLine y={y(level)} width={w} />}
            <path
              d={`M0 -${RIM - 2}V${h - 4}q0 4 4 4H${w - 4}q4 0 4 -4V-${RIM - 2}`}
              fill="none"
              strokeWidth={3}
              className={GLASS}
            />
            {afloat && (gone || poured) && (
              <text
                x={w + 16}
                y={Math.max(y(was) + CLEAR, gone ? y(level) : (y(level) + y(down)) / 2)}
                dy="0.35em"
                className="title fill-ink text-xl"
              >
                {gone ?? poured?.treats}
              </text>
            )}
            {bedLabels && (
              <g className="fill-ink text-base">
                <text x={14} y={y(left) - 14}>
                  {bedLabels[0]}
                </text>
                <text x={w - 14} y={y(right) - 14} textAnchor="end">
                  {bedLabels[1]}
                </text>
              </g>
            )}
            {onLevel && (
              <Handle
                x={w - 40}
                y={y(level)}
                onHold={() => {
                  grip.current = sizes.levelCm;
                }}
                onPull={(by) => onLevel(grip.current - by / scale)}
              />
            )}
          </>
        );
      }}
    </Frame>
  );
}

const WaterLine = ({ y, width, old }: { y: number; width: number; old?: boolean }) => (
  <line
    x2={width}
    y1={y}
    y2={y}
    strokeWidth={old ? 1 : 2}
    strokeDasharray={old ? "5 5" : undefined}
    className={old ? "stroke-silt" : "stroke-ink"}
  />
);

interface ShapeSketchProps {
  label: string;
  shape: TankShape;
  dims: ShapeDims;
  /** Distance from the rim to the water, and depth of the bed, cm. */
  gapCm: number;
  bedCm: number;
  asset: string;
  captions: { above: string; front: string };
  length: (cm: number) => string;
}

/** Any tank shape from the front, and from above at the same scale, one over the other as in a plan. */
export function ShapeSketch({
  label,
  shape,
  dims,
  gapCm,
  bedCm,
  asset,
  captions,
  length,
}: ShapeSketchProps) {
  const id = useId();
  const real = outlineOf(shape, dims);
  const { gap, bed, ...sizes } = useFollow({ ...dims, gap: gapCm, bed: bedCm });
  const { plan, across, deep, height, round } = outlineOf(shape, sizes);
  const wide = useMedia(WIDE);
  const frame = { across, beside: wide ? BESIDE.wide : BESIDE.narrow };
  /** Both views together get this much height, so neither may take all of it. */
  const share = (part: number) => ((wide ? 640 : 460) * part) / (deep + height);
  return (
    <div className="space-y-8">
      <Frame
        {...frame}
        label={label}
        tall={height}
        surface={gap}
        maxHeight={share(height)}
        caption={captions.front}
      >
        {(scale, afloat) => {
          const w = across * scale;
          const h = height * scale;
          const surface = Math.min(height, Math.max(0, gap)) * scale;
          const floor = Math.min(height, Math.max(0, bed)) * scale;
          return (
            <>
              <defs>
                <clipPath id={`${id}-tank`}>
                  {round ? (
                    <circle cx={w / 2} cy={h / 2} r={w / 2} />
                  ) : (
                    <rect width={w} height={h} rx={3} />
                  )}
                </clipPath>
                <Ground id={`${id}-bed`} asset={asset} />
              </defs>
              <g clipPath={`url(#${id}-tank)`}>
                <rect y={surface} width={w} height={h} className={WATER} />
                <rect y={h - floor} width={w} height={floor} fill={`url(#${id}-bed)`} />
                {!afloat && <WaterLine y={surface} width={w} />}
              </g>
              {round ? (
                <circle
                  cx={w / 2}
                  cy={h / 2}
                  r={w / 2}
                  fill="none"
                  strokeWidth={3}
                  className={GLASS}
                />
              ) : (
                <path d={`M0 0V${h}H${w}V0`} fill="none" strokeWidth={3} className={GLASS} />
              )}
              {(!afloat || h / 2 > surface + CLEAR) && (
                <text x={w + 14} y={h / 2} dy="0.35em" className="fill-ink text-base">
                  {length(real.height)}
                </text>
              )}
            </>
          );
        }}
      </Frame>
      <PlanView {...{ ...frame, plan, deep }} maxHeight={share(deep)} caption={captions.above}>
        {[length(real.across), length(real.deep)]}
      </PlanView>
    </div>
  );
}

interface PlanViewProps {
  plan: string;
  across: number;
  deep: number;
  beside: number;
  maxHeight: number;
  caption: string;
  /** Its size from left to right, and from front to back. */
  children: readonly [string, string];
}

function PlanView({ plan, across, deep, beside, maxHeight, caption, children }: PlanViewProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const scale = Math.max(0.01, Math.min((width - beside) / across, maxHeight / deep));
  const [w, h] = [across * scale, deep * scale];
  return (
    <figure aria-hidden>
      <div ref={ref} className="[contain:inline-size]">
        {width > 0 && (
          <svg width={w + beside} height={h + 3} className="block overflow-visible">
            <path
              d={plan}
              transform={`translate(1.5 1.5) scale(${scale})`}
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
              className={`${WATER} ${GLASS}`}
            />
            <g className="fill-ink text-base">
              <text x={w / 2} y={h / 2} dy="0.35em" textAnchor="middle">
                {children[0]}
              </text>
              <text x={w + 15} y={h / 2} dy="0.35em">
                {children[1]}
              </text>
            </g>
          </svg>
        )}
      </div>
      <figcaption className="mt-3 text-sm text-silt">{caption}</figcaption>
    </figure>
  );
}

/** The front pane cut through at its real thickness, with the water that leans on it. */
export function GlassSketch({ label, mm }: { label: string; mm: number }) {
  return (
    <figure>
      <div role="img" aria-label={label} className="flex h-96 max-md:h-72 lg:-mt-8">
        <div className="mt-8 grow bg-linear-to-b from-rim/15 to-rim/80 max-lg:border-t-2 max-lg:border-ink" />
        <div
          className="shrink-0 rounded-t-[2px] bg-linear-to-r from-[#d9f2e6] via-[#7fc4ab] to-[#c5ead9]"
          style={{ width: `${useFollow({ mm }).mm}mm` }}
        />
        <div className="w-1/4" />
      </div>
      <figcaption className="mt-3 text-sm text-silt">{label}</figcaption>
    </figure>
  );
}

interface DoseSketchProps {
  ctx: ToolContext;
  /** The dose as text. */
  dose: string;
  /** Water that gets it, litres. All of the water in the tank when it is left out. */
  litres?: number;
}

/** The person's tank with the dose spreading in the water it is meant for. */
export function DoseSketch({ ctx, dose, litres = ctx.waterL }: DoseSketchProps) {
  const { tank, scene } = ctx.design;
  const { frontCm, asset } = scene.substrate;
  const level = tank.heightCm - tank.waterGapCm;
  const whole = litres >= ctx.waterL * 0.999;
  const treats = fmtWater(litres, ctx.prefs);
  return (
    <TankSketch
      label={copy.shared.doseSketch(treats)}
      acrossCm={tank.lengthCm}
      heightCm={tank.heightCm}
      levelCm={level}
      bedCm={[frontCm, frontCm]}
      asset={asset}
      poured={{
        dose,
        toCm: whole ? 0 : level - levelDropCm(litres, surfaceAreaCm2(tank)),
        treats,
      }}
      caption={copy.shared.doseCaption}
    />
  );
}
