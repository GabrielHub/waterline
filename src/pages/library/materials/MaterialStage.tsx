import clsx from "clsx";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Material } from "../../../data";
import { useDesign } from "../../../domain/store";
import { drawnAt, heapPicture, loadImage, useAssetIndex, useCarried, useMedia } from "../../../ui";
import { rasterise } from "../lib/raster";
import type { Shown } from "../lib/raster";
import { useBox } from "../lib/useBox";
import type { MaterialShow } from "../lib/useMaterialShow";
import { useStageHeight } from "../lib/useStageHeight";
import { Bottom } from "../parts/Bottom";
import type { Standing } from "../parts/Bottom";
import type { Box } from "../parts/packRows";

const PHONE_HEIGHT = 300;
/** The title hangs this far into the water, and the dunes reach this far up. */
const CLEAR = 84;
const GROUND = 16;
const LARGEST = 720;
const WIDE_BLEED = [40, 40] as const;
const PHONE_BLEED = [20, 20] as const;
const NOTHING: readonly Standing[] = [];
/** One tile of a texture, in px on the screen. */
const TILE = 460;

/** A block of a texture with its upper side in the light. */
function blockOf(image: HTMLImageElement, { width, height, scale }: Shown): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const c = canvas.getContext("2d");
  const pattern = c?.createPattern(image, "repeat");
  if (!c || !pattern) return canvas;
  pattern.setTransform(new DOMMatrix().scale(TILE / image.naturalWidth));
  c.scale(scale, scale);
  const deep = height * 0.2;
  const light = c.createLinearGradient(width * 0.2, 0, width * 0.62, height);
  light.addColorStop(0, "rgb(255 255 255 / 0.18)");
  light.addColorStop(0.45, "rgb(4 24 28 / 0.08)");
  light.addColorStop(1, "rgb(4 24 28 / 0.6)");
  for (const [side, shade] of [
    [`M0 ${deep}H${width - deep}V${height}H0Z`, light],
    [`M0 ${deep}L${deep} 0H${width}L${width - deep} ${deep}Z`, "rgb(255 255 255 / 0.3)"],
    [`M${width} 0V${height - deep}L${width - deep} ${height}V${deep}Z`, "rgb(4 24 28 / 0.62)"],
  ] as const) {
    const face = new Path2D(side);
    c.fillStyle = pattern;
    c.fill(face);
    c.fillStyle = shade;
    c.fill(face);
  }
  return canvas;
}

interface MaterialStageProps {
  material: Material;
  show: MaterialShow | undefined;
  /** Grows by one when the reader chooses it as substrate. */
  poured: number;
  /** The words beside it. */
  children: ReactNode;
}

interface ArrivingProps {
  id: string;
  url: string;
  size: Box;
  left: number;
  drawn: boolean;
}

/** The picture as it comes over from the list and goes back there. In between, the same is `drawn` on the bottom. */
function Arriving({ id, url, size, left, drawn }: ArrivingProps) {
  return (
    <div
      className={clsx(
        "peer absolute",
        drawn && "not-has-[[style*=hidden]]:opacity-0 transition-opacity delay-300 duration-0",
      )}
      style={{ ...size, left, bottom: GROUND }}
    >
      <div ref={useCarried<HTMLDivElement>(`material ${id}`)}>
        <img src={url} alt="" className="block" style={size} />
      </div>
    </div>
  );
}

/** A large piece of a material, or a heap of it, on the tank bottom under the page. */
export function MaterialStage({ material: m, show, poured, children }: MaterialStageProps) {
  const { scene } = useDesign();
  const wide = useMedia("(width >= 1024px)");
  const [box, { width, height }] = useBox<HTMLElement>();
  const least = useStageHeight(box, width);
  const materials = useAssetIndex("materials");
  const loose = m.type === "substrate";
  const colour = heapPicture(m)?.colour ?? materials.get(scene.substrate.asset)?.swatch ?? null;

  const aspect = show?.aspect ?? (loose ? 3 : 1.7);
  const room = height - GROUND - (wide ? CLEAR : 12);
  const high = Math.min(room, Math.min(width, LARGEST) / aspect);
  const size = { width: Math.round(high * aspect), height: Math.round(high) };
  const key = `${m.id} ${size.width}x${size.height}`;
  const [made, setMade] = useState<{ key: string; picture: HTMLCanvasElement } | null>(null);
  const [drawn, setDrawn] = useState<HTMLCanvasElement | null>(null);
  const { width: long, height: tall } = size;

  useEffect(() => {
    if (!show || long < 2 || tall < 2) return;
    let here = true;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    void loadImage(show.url).then(
      (image) => {
        if (!here) return;
        const size = { width: long, height: tall, scale };
        const picture = show.aspect ? rasterise(image, size) : blockOf(image, size);
        setMade({ key, picture });
      },
      // Without a picture the words stand alone.
      () => {},
    );
    return () => {
      here = false;
    };
  }, [show, long, tall, key]);

  const things = useMemo(
    (): readonly Standing[] =>
      made?.key === key
        ? [
            {
              key: m.id,
              picture: made.picture,
              x: width / 2,
              width: long,
              height: tall,
              lift: 0,
              near: 1,
              foot: long * (loose ? 0.98 : 0.8),
              kind: "stone",
            },
          ]
        : NOTHING,
    [made, key, m.id, width, long, tall, loose],
  );

  return (
    <div className="grid gap-x-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="pt-24 max-lg:pb-4 max-md:pt-20 lg:pb-20">{children}</div>
      <figure
        ref={box}
        aria-hidden
        className="wl-drawn relative min-w-0 [contain:size]"
        style={{
          minHeight: wide ? least : Math.min(PHONE_HEIGHT, width / aspect + GROUND + 24),
          ...drawnAt(width, height),
        }}
      >
        {width > 0 && (
          <>
            {show?.aspect && (
              <Arriving
                id={m.id}
                url={show.url}
                size={size}
                left={(width - long) / 2}
                drawn={drawn !== null && drawn === made?.picture}
              />
            )}
            <Bottom
              things={things}
              width={width}
              height={height}
              bleed={wide ? WIDE_BLEED : PHONE_BLEED}
              colour={colour}
              poured={poured}
              onDrawn={setDrawn}
            />
          </>
        )}
      </figure>
    </div>
  );
}
