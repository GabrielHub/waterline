import clsx from "clsx";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { library } from "../../../copy/library";
import type { Plant } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import { fmtLength } from "../../../domain/units";
import {
  drawnAt,
  engrave,
  loadImage,
  PlantFigure,
  useAssetIndex,
  useAssetStatus,
  useCarried,
  useMedia,
  usePlantExtent,
  usePlantImage,
} from "../../../ui";
import { usePlantNote } from "../lib/pictures";
import { isEpiphyte, isLawn, placesBeside, plantScale } from "../lib/plantStage";
import { rasterise, together } from "../lib/raster";
import { useBox } from "../lib/useBox";
import { useShown } from "../lib/useShown";
import { useStageHeight } from "../lib/useStageHeight";
import { Bottom } from "../parts/Bottom";
import type { Standing } from "../parts/Bottom";
import { Ruler } from "../parts/Measures";

const copy = library.plant;

/** The dunes of the tank bottom reach this far into the stage. */
const GROUND = 16;
/** The title hangs this far into the water. */
const CLEAR = 80;
/** From here on the words about the picture stand beside it. */
export const ROOMY = "(width >= 1280px)";
const PHONE_HEIGHT = 380;
/** The most that is in the first screen of a low phone. */
const LOW = "(width < 768px) and (height < 44rem)";
const LOW_HEIGHT = 300;
/** A floating plant leaves the water below it empty. */
const PHONE_RAFT = 290;
const PHONE_WORDS = 116;
/** More of the ones already planted would hide each other. */
const MOST = 10;
const MOST_STONES = 6;
const BEHIND = { size: 0.78, shade: 0.34 };
/** What a plant that must not be buried is tied to. */
const PERCH = "seiryu-b";
const PERCH_URL = `${import.meta.env.BASE_URL}assets/hardscape/${PERCH}.webp`;
/** Room over the sides, to the words on the left and to the edge of the window on the right. */
const LEFT = 56;
const WIDE_BLEED = [LEFT, 40] as const;
const PHONE_BLEED = [20, 20] as const;
const NOTHING: readonly Standing[] = [];

interface Pictures {
  /** What they were made for. */
  key: string;
  plant: HTMLCanvasElement;
  behind: HTMLCanvasElement;
  mirrored: HTMLCanvasElement;
}

/** Comes over from the list, and goes back to it. */
function Carried({ plant }: { plant: Plant }) {
  return (
    <div ref={useCarried<HTMLDivElement>(`plant ${plant.id}`)} className="size-full">
      <PlantFigure plant={plant} decorative className="size-full" />
    </div>
  );
}

interface PlantStageProps {
  plant: Plant;
  /** How many grow in the reader's tank. */
  planted: number;
  /** The words beside it, on wide screens. */
  children: ReactNode;
}

/**
 * The plant rooted on the tank bottom under the page, as tall against the surface as it grows in the reader's water.
 * The ones the reader already has stand behind it, and new ones come down through the surface.
 */
export function PlantStage({ plant: p, planted, children }: PlantStageProps) {
  const { tank, scene } = useDesign();
  const prefs = usePrefs();
  const wide = useMedia("(width >= 1024px)");
  const roomy = useMedia(ROOMY);
  const [box, { width, height }] = useBox<HTMLElement>();
  const least = useStageHeight(box, width);
  const photo = usePlantImage(p);
  const note = usePlantNote(p);
  const extent = usePlantExtent()(p);
  const known = useAssetStatus("plants") !== "loading";
  const stoneKnown = useAssetStatus("hardscape") !== "loading";
  const perchAspect = useAssetIndex("hardscape").get(PERCH)?.aspect;
  const colour = useAssetIndex("materials").get(scene.substrate.asset)?.swatch ?? null;

  const floats = p.form === "floating";
  const perches = isEpiphyte(p) && perchAspect !== undefined;
  const lawn = isLawn(p);
  const shown = useShown(planted, perches ? MOST_STONES : MOST);
  const depthCm = tank.heightCm - tank.waterGapCm;
  const high = height - GROUND;
  /** The right edge belongs to the ruler and its figures. */
  const zone = floats ? width : width - (roomy ? 224 : 132);
  const room = { high, wide: zone * 0.94, depthCm };
  /** A plant that is as wide as it can get leaves the water over it empty, but for the words. */
  const widest = (room.wide * extent.heightCm) / extent.widthCm;
  const most = useMedia(LOW) ? LOW_HEIGHT : PHONE_HEIGHT;
  const onPhone = floats
    ? PHONE_RAFT
    : perches
      ? most
      : Math.round(Math.min(most, Math.max(PHONE_RAFT, widest + GROUND + PHONE_WORDS)));
  const { pxPerCm, enlarged } = plantScale(room, extent, floats);
  const long = Math.round(extent.widthCm * pxPerCm);
  const tall = Math.round(extent.heightCm * pxPerCm);
  const perchWide = perches ? Math.round(Math.min(zone, Math.max(250, long * 0.8))) : 0;
  const perchTall = perches ? Math.round(perchWide / perchAspect) : 0;
  /** How far the plant is off the ground on its stone. */
  const lift = perches ? Math.round(Math.max(0, Math.min(perchTall * 0.72, high - tall - 60))) : 0;
  const middle = zone / 2;
  /** The whole picture, with the stone. */
  const fullWide = Math.max(long, perchWide);
  const fullTall = Math.max(tall + lift, perchTall);

  /** The journey from the list goes to the place that the plant has first, so that has to be the right one. */
  const ready = width > 0 && height >= (wide ? least : 1) && (stoneKnown || !isEpiphyte(p));

  const [pictures, setPictures] = useState<Pictures | null>(null);
  const url = photo?.url;
  const key = `${p.id} ${url} ${long}x${tall} ${perchWide} ${lift}`;
  useEffect(() => {
    if (!known || !ready) return;
    let here = true;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    // From where the figure has it, and not from the page: an engraving is still an empty plate there at first.
    const plant = url ? loadImage(url) : engrave(p, long * scale).then(loadImage);
    void Promise.all([plant, perchWide ? loadImage(PERCH_URL) : null]).then(
      ([image, stone]) => {
        if (!here) return;
        const make = (size: number, shade: number, mirrored: boolean): HTMLCanvasElement => {
          const look = { scale, shade, mirrored };
          const plant = rasterise(image, { ...look, width: long * size, height: tall * size });
          if (!stone) return plant;
          const under = { ...look, width: perchWide * size, height: perchTall * size };
          return together(plant, rasterise(stone, under), lift * size * scale);
        };
        setPictures({
          key,
          plant: make(1, 0, false),
          behind: make(BEHIND.size, BEHIND.shade, false),
          mirrored: make(BEHIND.size, BEHIND.shade, true),
        });
      },
      // Without it the figure itself stays in place.
      () => {},
    );
    return () => {
      here = false;
    };
  }, [key, known, ready, p, url, long, tall, perchWide, perchTall, lift]);

  const things = useMemo((): readonly Standing[] => {
    if (!pictures || pictures.key !== key) return NOTHING;
    const foot = lawn ? fullWide * 0.9 : perchWide ? perchWide * 0.8 : Math.min(92, long * 0.5);
    const one = {
      kind: floats ? "raft" : "plant",
      width: fullWide,
      height: fullTall,
      foot,
      stiff: perchWide ? perchTall / fullTall : 0,
    } as const;
    const less = {
      ...one,
      width: fullWide * BEHIND.size,
      height: fullTall * BEHIND.size,
      foot: foot * BEHIND.size,
    } as const;
    /** Leaves of a floating plant that stay dry. */
    const dry = floats ? fullTall * 0.05 : 0;
    const side = (i: number) => (i % 2 ? pictures.mirrored : pictures.behind);
    const list: Standing[] = [
      { ...one, picture: pictures.plant, key: p.id, x: middle, lift: dry, near: 1 },
    ];
    if (lawn || floats) {
      // A patch goes on to both sides, as far as the words on the left let it.
      const step = long * (floats ? 0.86 : 0.58);
      for (let i = 1; i <= 5; i++)
        for (const way of [-1, 1]) {
          const x = middle + way * i * step;
          if (x - less.width / 2 < -LEFT || x - less.width / 2 > width) continue;
          list.push({
            ...less,
            picture: side(way < 0 ? 1 : 0),
            key: `patch ${way * i}`,
            x,
            lift: dry * 0.8,
            near: i % 2 ? 0.3 : 0.6,
          });
        }
    }
    const taken = Math.min(0.6, (long / zone) * (perches ? 0.9 : 0.5));
    placesBeside(shown, taken).forEach((place, i) =>
      list.push({
        ...less,
        picture: side(i),
        key: `kept ${i}`,
        x: less.width * 0.36 + place * (zone - less.width * 0.72),
        lift: dry * 0.8,
        near: lawn ? 1.1 + i * 0.01 : 0.1 + i * 0.01,
      }),
    );
    return list;
  }, [
    pictures,
    key,
    p.id,
    floats,
    perches,
    lawn,
    long,
    middle,
    zone,
    width,
    shown,
    perchWide,
    perchTall,
    fullWide,
    fullTall,
  ]);

  const [drawn, setDrawn] = useState<HTMLCanvasElement | null>(null);
  const live = things.length > 0 && drawn === things[0].picture;
  const depth = copy.depth(fmtLength(depthCm, prefs));
  /** The plant would reach out of the water. Where there is room beside it, a line shows how far. */
  const marked = !floats && extent.heightCm > depthCm * 1.05 && middle - long / 2 > 150;
  const words = (
    <span className="mt-1 block text-sm">
      {enlarged ? copy.enlarged : marked ? null : depth} {roomy && note}
    </span>
  );
  /** Where the top of the plant is, from the lower edge of the stage. */
  const top = GROUND + lift + tall;
  const under = height - top < 190;
  const ownRuler = enlarged || perches;

  return (
    <div className="grid gap-x-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:gap-x-16 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      {wide && <div className="pt-24 pb-20">{children}</div>}
      <figure
        ref={box}
        className="wl-drawn relative min-w-0 [contain:size]"
        style={{ minHeight: wide ? least : onPhone, ...drawnAt(width, height) }}
      >
        {ready && (
          <>
            <div
              // Gives way to the same on the canvas, but not while the plant is still on its way over from the list.
              className={clsx(
                "peer absolute isolate",
                live &&
                  "not-has-[[style*=hidden]]:opacity-0 transition-opacity delay-300 duration-0",
              )}
              style={{
                left: middle - long / 2,
                width: long,
                height: tall,
                ...(floats ? { top: 0 } : { bottom: GROUND + lift }),
              }}
            >
              <Carried plant={p} />
              {perches && (
                <img
                  src={PERCH_URL}
                  alt=""
                  className="absolute left-1/2 z-[-1] max-w-none -translate-x-1/2"
                  style={{ width: perchWide, bottom: -lift }}
                />
              )}
            </div>
            <Bottom
              things={things}
              width={width}
              height={height}
              bleed={wide ? WIDE_BLEED : PHONE_BLEED}
              colour={colour}
              onDrawn={setDrawn}
            />
            {floats ? (
              <div className="absolute" style={{ left: middle - long / 2, top: tall + 20 }}>
                <Ruler lengthCm={extent.widthCm} px={long} />
                <figcaption className="mt-1.5">
                  <span className="title block text-lg xl:text-xl">
                    {copy.patch(fmtLength(extent.widthCm, prefs))}
                  </span>
                  {words}
                </figcaption>
              </div>
            ) : (
              <>
                <div
                  className="absolute right-0"
                  style={{ bottom: GROUND + (ownRuler ? lift : 0) }}
                >
                  <Ruler
                    upright
                    lengthCm={ownRuler ? extent.heightCm : Math.max(depthCm, extent.heightCm)}
                    px={ownRuler ? tall : Math.max(depthCm, extent.heightCm) * pxPerCm}
                  />
                </div>
                <span
                  aria-hidden
                  className="absolute border-t border-dashed border-ink"
                  style={{ bottom: top, left: middle + long * 0.2, right: 44 }}
                />
                <figcaption
                  className={clsx(
                    "absolute right-13 max-w-24 text-right text-balance xl:max-w-52",
                    under && "pt-2",
                  )}
                  style={under ? { top: Math.max(CLEAR, height - top) } : { bottom: top + 8 }}
                >
                  <span className="title block text-lg xl:text-xl xl:whitespace-nowrap">
                    {copy.tall(fmtLength(p.heightCm[1], prefs))}
                  </span>
                  {words}
                </figcaption>
                {marked && (
                  <p
                    className="absolute left-0 border-b border-ink pb-1 text-sm"
                    style={{ bottom: GROUND + depthCm * pxPerCm, width: middle - long / 2 - 12 }}
                  >
                    {depth}
                  </p>
                )}
              </>
            )}
          </>
        )}
      </figure>
    </div>
  );
}
