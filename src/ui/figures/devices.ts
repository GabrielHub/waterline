import type { Material } from "../../data/schema";
import sizes from "./deviceSizes.json";
import colours from "./heapColours.json";

/** A cut-out picture without a background. */
export interface CutPicture {
  url: string;
  /** Width over height. */
  aspect: number;
}

export interface Heap extends CutPicture {
  /** The colour of the heap from far away, `#rrggbb`. */
  colour: string;
}

const SIZES: Readonly<Record<string, number[]>> = sizes;
const COLOURS: Readonly<Record<string, string>> = colours;

/** Which picture shows an equipment record: the longest beginning of its id that is listed here wins. */
const SHOWN: Readonly<Record<string, string>> = {
  "aquascaping-tool-set": "tool-set",
  "automatic-feeder": "feeder",
  "buffer-": "powder",
  "canister-filter-": "canister",
  "chemical-media-": "filter-media",
  "chiller-": "chiller",
  "circulation-pump": "wave-pump",
  "co2-disposable-cartridge": "co2-cartridge",
  "co2-diy-": "co2-bottles",
  "co2-drop-checker": "drop-checker",
  "co2-paintball": "co2-cylinder",
  "co2-regulator-cylinder": "co2-cylinder",
  "conditioner-": "bottle",
  "conditioner-dry-dechlorinator": "powder",
  "cooling-fan": "fan",
  "fertiliser-": "pump-bottle",
  "fertiliser-dry-salts": "salts",
  "fertiliser-root-tabs": "tablets",
  "fish-net": "net",
  "food-algae-wafers": "food-wafers",
  "food-baby-brine-shrimp": "food-live",
  "food-betta-pellets": "food-pellets",
  "food-gel": "powder",
  "food-goldfish-cichlid-pellets": "food-pellets",
  "food-micro-pellets": "food-pellets",
  "food-shrimp": "food-pellets",
  "food-sinking-wafers": "food-wafers",
  "gfci-adapter": "adapter",
  "hang-on-back-filter-": "hob-filter",
  "lid-hinged-glass": "lid-glass",
  "light-": "light-bar",
  "light-clip-on-budget": "light-clip",
  "light-led-hood": "light-hood",
  "light-timer": "timer",
  "remineraliser-": "powder",
  "ro-di-unit": "ro-unit",
  "stand-rimless-cabinet": "cabinet",
  "tank-acrylic": "tank-rimless",
  "tank-set-473-stand": "tank-kit",
  "test-ammonia-alert": "test-badge",
  "test-ph-meter": "test-meter",
  "test-tds-meter": "test-meter",
  "test-thermometer": "thermometer",
  "water-change-hose": "hose",
  "water-change-pump": "water-pump",
};

const folder = (name: "devices" | "heaps", id: string): string =>
  `${import.meta.env.BASE_URL}assets/${name}/${id}.webp`;

/** The longest key that `id` begins with. */
const beginning = (keys: readonly string[], id: string): string | undefined =>
  keys.filter((key) => id.startsWith(key)).sort((a, b) => b.length - a.length)[0];

/** The picture of a device: for the id of an equipment record, or for that of a picture, such as `canister`. */
export function devicePicture(id: string): CutPicture | null {
  const listed = beginning(Object.keys(SHOWN), id);
  const shows = id in SIZES ? id : listed ? SHOWN[listed] : beginning(Object.keys(SIZES), id);
  if (!shows) return null;
  const [width, height] = SIZES[shows];
  return { url: folder("devices", shows), aspect: width / height };
}

/**
 * A poured heap of a loose material, with grains of its own size and colour. All heaps are drawn to one scale: the
 * picture is 12.4 cm wide. Null for everything that is not loose.
 */
export const heapPicture = ({ id }: Pick<Material, "id">): Heap | null =>
  id in COLOURS ? { url: folder("heaps", id), aspect: 1200 / 435, colour: COLOURS[id] } : null;
