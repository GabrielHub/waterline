import { useCallback } from "react";
import type { Plant } from "../../../data";
import { useAssetIndex, useAssetStatus } from "../../../ui";
import { isEpiphyte } from "../lib/plantStage";
import { plantShare } from "../lib/text";
import type { Box } from "../parts/packRows";
import { usePlantAspect } from "../parts/useShapes";

/** What a plant that must not be buried is tied to. */
export const PERCH = "seiryu-b";
/** Width of that stone as a share of the plant, and how much of its height the plant stands on. */
export const PERCH_WIDE = 0.66;
const PERCH_STEP = 0.62;

/** Height follows the plant, and the width follows from its shape. */
function pictureBox(plant: Plant, aspect: number, room: number): Box {
  const phone = room < 700;
  const share = plantShare(plant.heightCm[1]);
  const height = share * (phone ? 240 : 380);
  // Two in a row on a phone, or 242 plants are a very long way down.
  const width = Math.min(height * aspect, phone ? (room - 16) / 2 : 400);
  return { width, height: width / aspect };
}

/** A house plant has no picture: the engraver knows water plants only, and would draw a pothos as a stem plant. */
const houseBox = (room: number): Box => ({
  width: room < 700 ? (room - 16) / 2 : 220,
  height: room < 700 ? 56 : 88,
});

/** How much room the picture of a plant takes in a list, and how far up its stone lifts it. */
export function usePlantBox() {
  const { aspectOf, ready } = usePlantAspect();
  const perch = useAssetIndex("hardscape").get(PERCH)?.aspect;
  const known = useAssetStatus("hardscape") !== "loading";
  /** How far a plant is off the ground on its stone. */
  const liftOf = useCallback(
    (plant: Plant, width: number) =>
      perch && isEpiphyte(plant) ? ((width * PERCH_WIDE) / perch) * PERCH_STEP : 0,
    [perch],
  );
  const sizeOf = useCallback(
    (plant: Plant, room: number) => {
      if (plant.underwater) return houseBox(room);
      const { width, height } = pictureBox(plant, aspectOf(plant), room);
      return { width, height: height + liftOf(plant, width) };
    },
    [aspectOf, liftOf],
  );
  return { sizeOf, liftOf, ready: ready && known };
}
