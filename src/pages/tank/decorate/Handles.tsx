import clsx from "clsx";
import {
  Angle,
  Copy,
  MoveVertical,
  Rotate3d,
  Scaling,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useRef } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { tank as copy } from "../../../copy/tank";
import type { PlacedItem } from "../../../domain/types";
import type { SimEvents } from "../../../sim/api";
import { useKb } from "../../../data";
import { useDesign } from "../../../domain/store";
import { IconButton, Unbroken, useIsPhone } from "../../../ui";
import { useAssetIndex } from "../../../ui/figures/assetIndex";
import { useWidth } from "../../../ui/hooks";
import { adjust, STEP } from "../adjust";
import { useTank } from "../store";
import { mostOf } from "./fit";
import { FOLDER_OF, namedItem } from "./shelves";

const words = copy.decorate.selected;

/** Distance of the handles from the middle of the item, CSS pixels. Clear of a thumb on the item itself. */
const RADIUS = 76;
/** Handles stop at this distance from the edge of the view. */
const MARGIN = 104;
/** Above the ring there is one more row of buttons, except on phones. */
const TOP = `calc(var(--bar-top) + ${RADIUS + 62}px)`;
const TOP_PHONE = `calc(var(--bar-top) + ${RADIUS + 14}px)`;
/** Below it is the line that says what to do. */
const BOTTOM = 172;
const METRES_PER_PX = 0.0012;

type Point = readonly [x: number, y: number];
interface Drag {
  start: PlacedItem;
  from: Point;
}
type Change = Parameters<typeof adjust>[0];

interface HandleProps {
  icon: LucideIcon;
  label: string;
  at: Point;
  /** `from` and `to` are measured from the middle of the item. */
  onDrag: (start: PlacedItem, from: Point, to: Point) => Change;
  /** One step per arrow key: right and up go forward. */
  onStep: (direction: 1 | -1, key: string) => Change;
  className?: string;
}

const KEYS: Record<string, 1 | -1> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };

function Handle({ icon: Icon, label, at, onDrag, onStep, className }: HandleProps) {
  const drag = useRef<(Drag & { centre: Point }) | null>(null);
  const relative = (event: PointerEvent, [x, y]: Point): Point => [
    event.clientX - x,
    event.clientY - y,
  ];
  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    const item = useTank.getState().selection?.item;
    const ring = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!item || !ring) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const centre: Point = [ring.left, ring.top];
    drag.current = { start: item, centre, from: relative(event, centre) };
  };
  const onPointerMove = (event: PointerEvent) => {
    const now = drag.current;
    if (now) adjust(onDrag(now.start, now.from, relative(event, now.centre)));
  };
  const end = () => {
    drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const direction = KEYS[event.key];
    if (!direction) return;
    event.preventDefault();
    adjust(onStep(direction, event.key));
  };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKeyDown}
      className={clsx(
        "pane pinch pointer-events-auto absolute flex size-10 -translate-1/2 touch-none items-center justify-center rounded-full shadow-float pointer-coarse:size-11",
        className,
      )}
      style={{ left: at[0], top: at[1] }}
    >
      <Icon className="size-5" strokeWidth={2} aria-hidden />
    </button>
  );
}

const angleOf = ([x, y]: Point) => Math.atan2(y, x);
const lengthOf = ([x, y]: Point) => Math.hypot(x, y);
const ON_RING = RADIUS * Math.SQRT1_2;

interface HandlesProps {
  /** Its measures are open in the tray. */
  tuned: boolean;
  onTune: () => void;
}

/** Controls around the selected item, right where it stands. Dragging the item itself moves it. */
export function Handles({ tuned, onTune }: HandlesProps) {
  const selection = useTank((s) => s.selection);
  const placing = useTank((s) => s.placing !== null || s.sculpting !== null);
  return selection && !placing ? (
    <Ring key={selection.item.id} selection={selection} tuned={tuned} onTune={onTune} />
  ) : null;
}

/** Between the name and the edge of the window, px. */
const EDGE = 12;

export function Ring({
  selection,
  tuned,
  onTune,
}: HandlesProps & { selection: NonNullable<SimEvents["select"]> }) {
  const sim = useTank((s) => s.sim);
  const kb = useKb();
  const isPhone = useIsPhone();
  const { item, fixed = [], held = false } = selection;
  const entry = useAssetIndex(FOLDER_OF[item.kind]).get(item.asset);
  const design = useDesign();
  const { name, similar } = namedItem(item, design, entry, kb);
  // The drawing stops at the glass, and so does the saved size.
  const inGlass = (scale: number) => (entry ? Math.min(scale, mostOf(item, entry, design)) : scale);
  const [stage, stageWidth] = useWidth<HTMLDivElement>();
  const [plate, plateWidth] = useWidth<HTMLDivElement>();
  const [x, y] = selection.screen;
  // The name is wider than the ring, so near the edge it moves aside on its own.
  const middle = Math.min(Math.max(x, MARGIN), stageWidth - MARGIN);
  const half = plateWidth / 2 + EDGE;
  const aside = Math.max(0, half - middle) - Math.max(0, middle + half - stageWidth);
  return (
    <div
      ref={stage}
      className="pointer-events-none absolute inset-0 overflow-hidden [container-type:size]"
    >
      <div
        className={clsx(
          "absolute top-0 left-0 transition-[transform,opacity] ease-linear",
          // While a hand moves the piece, nothing stands in front of it. They come back once it stands.
          held ? "opacity-0 duration-[100ms,120ms]" : "duration-[100ms,250ms] delay-[0ms,300ms]",
        )}
        style={{
          // Kept inside the view, so an item at the edge can still be turned.
          transform: `translate(clamp(${MARGIN}px, ${x}px, calc(100cqw - ${MARGIN}px)), clamp(${isPhone ? TOP_PHONE : TOP}, ${y}px, calc(100cqh - ${BOTTOM}px)))`,
        }}
      >
        <div
          className="absolute -translate-1/2 rounded-full border border-[#fff]/70 shadow-[0_0_0_1px_rgb(0_0_0/0.25)] transition-[opacity,scale] duration-400 ease-press starting:scale-70 starting:opacity-0"
          style={{ width: RADIUS * 2, height: RADIUS * 2 }}
          aria-hidden
        />
        <Handle
          icon={Rotate3d}
          label={words.dragTurn}
          at={[ON_RING, -ON_RING]}
          onDrag={(start, from, to) => () => ({
            // Clockwise on the screen is clockwise seen from above.
            rotY: start.rotY - (angleOf(to) - angleOf(from)),
          })}
          onStep={(direction) => (item) => ({ rotY: item.rotY - direction * STEP.turn })}
        />
        <Handle
          icon={Scaling}
          label={words.dragSize}
          at={[ON_RING, ON_RING]}
          onDrag={(start, from, to) => () => ({
            scale: inGlass(start.scale * (Math.max(12, lengthOf(to)) / lengthOf(from))),
          })}
          onStep={(direction) => (item) => ({
            scale: inGlass(item.scale * STEP.scale ** direction),
          })}
        />
        {!fixed.includes("y") && (
          <Handle
            icon={MoveVertical}
            label={words.dragHeight}
            at={[-ON_RING, -ON_RING]}
            onDrag={(start, from, to) => () => ({ y: start.y + (from[1] - to[1]) * METRES_PER_PX })}
            onStep={(direction) => (item) => ({ y: item.y + direction * STEP.y })}
          />
        )}
        {!fixed.includes("tiltX") && (
          <Handle
            icon={Angle}
            label={words.dragTilt}
            at={[-ON_RING, ON_RING]}
            onDrag={(start, from, to) => () => ({
              tiltZ: start.tiltZ - (to[0] - from[0]) * 0.008,
              tiltX: start.tiltX + (to[1] - from[1]) * 0.008,
            })}
            onStep={(direction, key) =>
              key === "ArrowUp" || key === "ArrowDown"
                ? (item) => ({ tiltX: item.tiltX - direction * STEP.tilt })
                : (item) => ({ tiltZ: item.tiltZ - direction * STEP.tilt })
            }
          />
        )}
        {/* Above, because the pointer that just placed the item rests below. On phones the tray says all of it. */}
        {!isPhone && (
          <div
            ref={plate}
            className="pane pointer-events-auto absolute flex w-max max-w-[calc(100cqw-1.5rem)] items-center gap-0.5 rounded-[1.75rem] py-1 pr-1 pl-5 shadow-float"
            style={{ bottom: RADIUS + 14, translate: `calc(-50% + ${aside}px) 0` }}
          >
            <span className="title mr-2 max-w-80 text-lg">
              <Unbroken>{name}</Unbroken>
              {similar && (
                <span className="mb-0.5 block font-sans text-xs font-normal tracking-normal text-silt">
                  {words.similar}
                </span>
              )}
            </span>
            <IconButton
              icon={Copy}
              label={words.duplicate}
              tooltip="top"
              onClick={() => sim?.duplicateSelected()}
            />
            <IconButton
              icon={Trash2}
              label={words.remove}
              tooltip="top"
              onClick={() => sim?.deleteSelected()}
            />
            <IconButton
              icon={SlidersHorizontal}
              label={words.adjust}
              tooltip="top"
              pressed={tuned}
              onClick={onTune}
            />
          </div>
        )}
      </div>
    </div>
  );
}
