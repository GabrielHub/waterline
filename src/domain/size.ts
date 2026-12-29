import type { Species } from "../data/schema.ts";

/** Share of a turtle, from snout to tail tip, that is shell. Turtles are measured by the shell alone. */
const SHELL = 0.72;

/** Length of the whole animal, for drawing it beside others. */
export const wholeLengthCm = ({ kind, sizeCm }: Pick<Species, "kind" | "sizeCm">): number =>
  kind === "turtle" ? sizeCm / SHELL : sizeCm;
