import type { TankDesign } from "./types";

/** The tank with its tests, finished jobs and diary. A share code leaves those out. */
export const toFile = (design: TankDesign): string =>
  JSON.stringify({ app: "waterline", design }, null, 2);

/** Saves the tank as a file on the device and returns the name of the file. */
export function downloadTank(design: TankDesign): string {
  const name = `${design.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "tank"}.json`;
  const url = URL.createObjectURL(new Blob([toFile(design)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
  return name;
}
