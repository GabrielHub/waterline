import type { EquipmentSpec, TankDesign } from "../../../domain/types";

/** Pictures of the devices in a tank, by what the plan calls them: see `DeviceFigure`. */

export const FILTER_DEVICE: Readonly<Record<EquipmentSpec["filterType"], string | null>> = {
  sponge: "sponge-filter",
  hob: "hob-filter",
  internal: "internal-filter",
  canister: "canister",
  matten: "matten-filter",
  sump: "sump",
  none: null,
};

export const LAMP_DEVICE: Readonly<Record<TankDesign["scene"]["lamp"]["style"], string>> = {
  slim: "light-bar",
  wood: "light-bar-wood",
  "pendant-brass": "light-pendant-brass",
  "pendant-black": "light-pendant",
};

/** What each job is done with. */
const TOOLS: Readonly<Record<string, string>> = {
  check: "thermometer",
  "co2-bottle": "co2-cylinder",
  "co2-check": "drop-checker",
  "cycle-dose": "bottle",
  "cycle-test": "test-kit",
  equipment: "adapter",
  feed: "food-flakes",
  fertilise: "pump-bottle",
  glass: "magnet-cleaner",
  growth: "tool-set",
  "liquid-carbon": "pump-bottle",
  minerals: "test-kit",
  "root-tabs": "tablets",
  "setup-ammonia": "bottle",
  "setup-fill": "hose",
  "setup-flush": "hose",
  "setup-light": "timer",
  soil: "powder",
  "test-water": "test-kit",
  "top-up": "hose",
  trim: "tool-set",
  "urgent-change": "hose",
  vacuum: "gravel-vacuum",
  "water-change": "hose",
};

export const toolFor = (job: string, { equipment }: TankDesign): string =>
  TOOLS[job] ??
  // The rest is about the filter, or about animals that move in.
  (job === "filter" || job === "setup-run"
    ? (FILTER_DEVICE[equipment.filterType] ?? "heater")
    : "net");
