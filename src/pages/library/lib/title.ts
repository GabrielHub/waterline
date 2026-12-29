import { library } from "../../../copy/library";
import { sentence } from "../../../domain/names";

export interface PageName {
  /** Floats on the water. */
  title: string;
  /** What the full name adds to it, said beside it: a trade code, a size, a second name. */
  rest: string | null;
}

/**
 * Splits a long name into what floats and what is said beside it: "Glass tank, 40 to 60 L (10 to 15 gal)",
 * "TDS (total dissolved solids)", "Fish-in cycling: keeping fish safe".
 */
export function splitName(name: string): PageName {
  const colon = name.indexOf(": ");
  if (colon > 0) return { title: name.slice(0, colon), rest: sentence(name.slice(colon + 2)) };
  const bracket = /^(.+?)\s*\(([^()]+)\)$/.exec(name);
  const base = bracket?.[1] ?? name;
  // Only sizes. In "Pine, cedar and other conifers" the comma belongs to the name.
  const size = /^(.+?), (\d.*)$/.exec(base);
  const extra = bracket?.[2];
  const rest = size ? (extra ? `${size[2]} (${extra})` : size[2]) : extra;
  if (rest === "trade") return { title: base, rest: library.tradeName };
  return { title: size?.[1] ?? base, rest: rest ? sentence(rest) : null };
}
