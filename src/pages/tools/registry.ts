import type { tools } from "../../copy/tools";

export type ToolId = keyof typeof tools.items;

interface ToolEntry {
  /** Library article that explains the subject and lists the sources. */
  article?: string;
  /** Knowledge base parameters the tool rests on, where no article covers it. */
  parameters?: readonly string[];
  related: readonly ToolId[];
}

/** Every calculator, in the order the index lists them. */
export const TOOLS: Record<ToolId, ToolEntry> = {
  volume: {
    article: "choosing-tank-size",
    related: ["water-change", "substrate", "weight"],
  },
  substrate: {
    article: "substrate-choices-and-depth",
    related: ["volume", "weight", "fertiliser"],
  },
  weight: {
    article: "floor-load-and-stand-levelling",
    related: ["volume", "substrate", "glass"],
  },
  glass: {
    parameters: ["glass-design-strength", "glass-safety-factor", "glass-bending-factor-ratio-2"],
    related: ["volume", "weight"],
  },
  "water-change": {
    article: "water-change-sizing",
    related: ["top-up", "dosing", "volume"],
  },
  "top-up": {
    article: "topping-up-and-evaporation",
    related: ["water-change", "hardness"],
  },
  hardness: {
    article: "ro-water-and-remineralising",
    related: ["co2", "top-up", "units"],
  },
  ammonia: {
    article: "ammonia-toxicity",
    related: ["water-change", "salt", "cycling"],
  },
  salt: {
    article: "nitrite-and-chloride",
    related: ["water-change", "ammonia", "dosing"],
  },
  cycling: {
    article: "fishless-cycling",
    related: ["ammonia", "hardness", "water-change"],
  },
  dosing: {
    article: "chlorine-and-chloramine",
    related: ["volume", "fertiliser", "salt"],
  },
  light: {
    article: "lighting-and-par",
    related: ["co2", "fertiliser", "electricity"],
  },
  co2: {
    article: "co2-and-drop-checkers",
    related: ["hardness", "light", "fertiliser"],
  },
  fertiliser: {
    article: "fertilising-and-estimative-index",
    related: ["dosing", "light", "co2"],
  },
  feeding: {
    article: "feeding-amounts-and-schedules",
    related: ["water-change", "ammonia"],
  },
  heater: {
    article: "heaters-and-wattage",
    related: ["electricity", "temperature"],
  },
  filter: {
    article: "choosing-a-filter-and-flow",
    related: ["volume", "electricity"],
  },
  electricity: {
    article: "what-a-tank-really-costs",
    related: ["heater", "filter", "light"],
  },
  units: {
    article: "tds-and-conductivity",
    related: ["temperature", "volume"],
  },
  temperature: {
    article: "temperature-oxygen-and-gas-exchange",
    related: ["heater", "units"],
  },
};

export const TOOL_IDS = Object.keys(TOOLS) as ToolId[];
export const isTool = (id: string | undefined): id is ToolId =>
  TOOL_IDS.some((known) => known === id);
