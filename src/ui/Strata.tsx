import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { settled } from "../data/settled";
import { useDesign } from "../domain/store";
import { DIRT_ID } from "../domain/substrate";
import { duneAt, RISE } from "./dunes";
import { flatUrl, useAssetIndex } from "./figures/assetIndex";
import { useNear } from "./hooks";

const DUNES = Array.from({ length: 41 }, (_, i) => {
  const u = i / 40;
  return `${(u * 100).toFixed(1)}% ${(RISE - duneAt(u)).toFixed(1)}px`;
}).join(", ");

/** The bottom of your tank, in the material you chose for it. Lies under the text of a `bed`. */
export function BedGround() {
  const { substrateId, scene } = useDesign();
  const asset = substrateId === DIRT_ID ? "aqua-soil" : scene.substrate.asset;
  const swatch = useAssetIndex("materials").get(asset)?.swatch;
  const [ground, near] = useNear<HTMLDivElement>();
  const [drawn, setDrawn] = useState(false);
  // Its colour is there at once. The grains come after everything that people wait for.
  useEffect(() => {
    if (!near) return;
    let live = true;
    void settled().then(() => live && setDrawn(true));
    return () => {
      live = false;
    };
  }, [near]);
  return (
    <div
      ref={ground}
      aria-hidden
      className="wl-ground"
      style={
        {
          "--dunes": `polygon(${DUNES}, 100% 100%, 0% 100%)`,
          "--substrate": drawn ? `url("${flatUrl(asset)}")` : "none",
          backgroundColor: swatch,
        } as CSSProperties
      }
    />
  );
}
