import { expect, test } from "vite-plus/test";
import { splitName } from "./title";

test.each([
  ["Bristlenose pleco", "Bristlenose pleco", null],
  ["Zebra pleco (L046)", "Zebra pleco", "L046"],
  ["Texas cichlid (rio grande cichlid)", "Texas cichlid", "Rio grande cichlid"],
  ["TDS (total dissolved solids)", "TDS", "Total dissolved solids"],
  ["Cryptocoryne retrospiralis (trade)", "Cryptocoryne retrospiralis", "Trade name"],
  ["Pine, cedar and other conifers", "Pine, cedar and other conifers", null],
  ["Air pump, small (up to 75 L)", "Air pump, small", "Up to 75 L"],
  [
    "Glass tank, 470 to 680 L (125 to 180 US gallons)",
    "Glass tank",
    "470 to 680 L (125 to 180 US gallons)",
  ],
  ["Heaters: wattage and placement", "Heaters", "Wattage and placement"],
])("splits %s", (name, title, rest) => {
  expect(splitName(name)).toEqual({ title, rest });
});
