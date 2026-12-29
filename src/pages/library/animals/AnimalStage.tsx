import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { library } from "../../../copy/library";
import type { Species } from "../../../data";
import { wholeLengthCm } from "../../../domain/size";
import { usePrefs } from "../../../domain/store";
import { fmtLength } from "../../../domain/units";
import { drawnAt, useCarried, useMedia, useWidth } from "../../../ui";
import { useSpots } from "../../../ui/cutaway/useSpots";
import { restsOnBottom, walks } from "../../../ui/shoal/manner";
import { ShoalCanvas } from "../../../ui/shoal/ShoalCanvas";
import { splash } from "../../../ui/shoal/splash";
import { useCutout } from "../lib/pictures";
import { useShown } from "../lib/useShown";
import { useStageHeight } from "../lib/useStageHeight";
import { Ruler } from "../parts/Measures";
import { Swimming } from "./Swimming";

const copy = library.animal;

/** The title hangs this far into the water. */
const UNDER_TITLE = 76;
/** In a low window the animal starts right behind it, or it would only begin below the first screen. */
const LOW = "(width < 768px) and (height < 44rem)";
const CLOSE_UNDER = 40;
/** Ruler and size under the animal. */
const RULER = 116;
const LARGEST = 760;
/** Animals kept in the tank swim under it, never more than can be told apart. */
const MOST = 9;
/** Their water: beside the caption on wide screens, and below it on a phone. */
const BESIDE = 0.42;
const BELOW = 84;
const AIR = 150;

const DEPTH = { top: 0, mid: 0.5, bottom: 1 } as const;
/** Where it lives, from 0 at the surface to 1 on the bottom. */
const depthOf = ({ levels }: Species): number =>
  levels.reduce((sum, level) => sum + DEPTH[level], 0) / levels.length;

function mannerOf(s: Species): "hovers" | "rests" | "still" {
  return walks(s) ? "still" : restsOnBottom(s) ? "rests" : "hovers";
}

interface AnimalStageProps {
  species: Species;
  /** How many live in the reader's tank. */
  kept: number;
  /** What the picture shows when it is not this animal. */
  note: string | null;
  /** The words beside it. */
  children: ReactNode;
}

/** The animal in the water under its name: very large, at the depth where it lives. The reader's own swim under it. */
export function AnimalStage({ species, kept, note, children }: AnimalStageProps) {
  const prefs = usePrefs();
  const [box, width] = useWidth<HTMLDivElement>();
  const wide = useMedia("(width >= 1024px)");
  const low = useMedia(LOW);
  const room = useStageHeight(box, width);
  const cutout = useCutout(species);
  const shown = useShown(kept, MOST);
  const manner = mannerOf(species);
  const rests = manner !== "hovers";
  const lengthCm = wholeLengthCm(species);

  const tallest = wide ? room - UNDER_TITLE - RULER : 340;
  const long = Math.min(width, LARGEST, tallest * cutout.aspect);
  const tall = long / cutout.aspect;
  const top = low
    ? CLOSE_UNDER
    : UNDER_TITLE + (wide ? Math.max(0, tallest - tall) : 40) * depthOf(species);
  const height = wide ? room : top + tall + RULER + BELOW;
  const left = wide ? width * BESIDE : 0;

  const small = Math.min(44, Math.max(30, long * 0.08));
  const scale = small / lengthCm;
  const smallTall = small / cutout.aspect;
  const water = useMemo(
    () => ({ lengthCm: (width - left) / scale, waterCm: height / scale, frontCm: 0, backCm: 0 }),
    [width, left, height, scale],
  );
  const arranged = useSpots(
    [
      {
        key: species.id,
        count: shown,
        lengthCm,
        heightCm: lengthCm / cutout.aspect,
        levels: species.levels,
        rests,
        schools: species.minGroup >= 4,
      },
    ],
    water,
  );
  // All at the lower edge, clear of the ruler. The shoal takes the room it needs upwards from there.
  const spots = useMemo(
    () => arranged.map((spot) => ({ ...spot, y: smallTall / 2 / scale })),
    [arranged, smallTall, scale],
  );
  const groups = useMemo(
    () => [
      {
        key: species.id,
        lengthCm,
        heightCm: lengthCm / cutout.aspect,
        schools: species.minGroup >= 4,
        rests,
        walks: manner === "still",
        photo: cutout.url,
        species,
        tooBig: false,
        faded: false,
      },
    ],
    [species, lengthCm, cutout.aspect, cutout.url, manner, rests],
  );
  /** Grows with every animal that breaks the surface. */
  const [splashes, setSplashes] = useState(0);
  const size = fmtLength(lengthCm, prefs);

  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:gap-x-16 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="lg:pt-24">{children}</div>
      <figure
        ref={box}
        className="wl-drawn relative order-first min-w-0 [contain:inline-size] lg:order-none"
        style={{ height, ...drawnAt(width, height) }}
      >
        {width > 0 && (
          <>
            <ShoalCanvas
              groups={groups}
              spots={spots}
              things={NOTHING}
              box={water}
              width={width}
              height={height}
              left={left}
              floor={height}
              pxPerCm={scale}
              air={AIR}
              lively={cutout.ready}
              ring={null}
              onSplash={({ xCm, lengthCm: length, share }) => {
                const edge = box.current?.getBoundingClientRect().left ?? 0;
                splash(edge + left + xCm * scale, length * scale, share);
                setSplashes((n) => n + 1);
              }}
              onMove={still}
            />
            <div className="absolute" style={{ left: (width - long) / 2, top }}>
              <Carried id={species.id}>
                <Swimming
                  species={species}
                  photo={cutout.url}
                  width={long}
                  height={tall}
                  manner={manner}
                  startled={splashes}
                />
              </Carried>
              <div className="mt-4">
                <Ruler lengthCm={lengthCm} px={long} />
                <figcaption className="mt-1.5 flex flex-wrap items-baseline gap-x-3">
                  <span className="title text-xl">
                    {species.kind === "turtle" ? copy.wholeSize(size) : copy.adultSize(size)}
                  </span>
                  {note && <span className="text-sm">{note}</span>}
                </figcaption>
              </div>
            </div>
          </>
        )}
      </figure>
    </div>
  );
}

/** Comes over from the list, and goes back to it. */
function Carried({ id, children }: { id: string; children: ReactNode }) {
  return <div ref={useCarried<HTMLDivElement>(`animal ${id}`)}>{children}</div>;
}

const NOTHING = [] as const;
const still = () => {};
