import { SCHEDULE_COPY } from "../copy/schedule";
import { daysSince } from "./days";
import { animalsInside } from "./readings";
import type { TankDesign } from "./types";

/**
 * How far the filter is. "unknown": the tank runs, but nobody has said since when, so nothing is claimed about its
 * filter and the page should ask when it was filled.
 */
export type FilterStage = "planned" | "growing" | "young" | "mature" | "unknown";

/** A filter needs four to eight weeks. Six is the middle of that. */
const MATURE_DAYS = 42;

export function filterStage(
  { status, startedAt }: Pick<TankDesign, "status" | "startedAt">,
  now = new Date(),
): FilterStage {
  if (status === "planning") return "planned";
  if (status === "cycling") return "growing";
  const age = startedAt ? daysSince(startedAt, now) : NaN;
  if (!Number.isFinite(age)) return "unknown";
  return age < MATURE_DAYS ? "young" : "mature";
}

/** The sentence under the stage of the tank. */
export const stageText = (
  design: Pick<TankDesign, "status" | "startedAt" | "livestock" | "tasksDone">,
  now = new Date(),
): string => {
  const stage = filterStage(design, now);
  return SCHEDULE_COPY.stage[
    stage === "growing" && animalsInside(design) === "yes" ? "settling" : stage
  ];
};
