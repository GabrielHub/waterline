import type { SimController } from "../../sim/api";

const wantsFake = (): boolean => new URLSearchParams(window.location.search).get("sim") === "fake";

/** Asked on a throwaway canvas: a failed attempt would spoil the real one. */
function hasWebgl2(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return gl !== null;
}

/** False when this browser cannot draw the tank at all. The stand-in is flat and needs nothing special. */
export const canShowTank = (): boolean => (import.meta.env.DEV && wantsFake()) || hasWebgl2();

/** The visitor told the browser to use little data. Only some browsers say so. */
export function savesData(): boolean {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  return (
    connection?.saveData === true || window.matchMedia("(prefers-reduced-data: reduce)").matches
  );
}

/** Loads the simulator, which is a large separate chunk, and starts it on a canvas. */
export async function loadSim(): Promise<(canvas: HTMLCanvasElement) => SimController> {
  // Written out here so that production builds leave the stand-in out.
  if (import.meta.env.DEV && wantsFake()) return (await import("./fakeSim")).createFakeSim;
  return (await import("../../sim/engine")).createSim;
}
