import { expect, it, test } from "vite-plus/test";
import { library } from "../../../copy/library";
import { loadKb } from "../../../data";
import { familiesOf, nameUnder, tankLength } from "./devices";

it("knows every kind it has a description for, once", async () => {
  const { equipment } = await loadKb();
  const families = familiesOf(equipment, equipment);
  const titles = families.flatMap((family) => family.about?.title ?? []).sort();
  expect(titles).toEqual(
    Object.values(library.equipment.kinds)
      .map((kind) => kind.title)
      .sort(),
  );
  expect(families.flatMap((family) => family.items)).toHaveLength(equipment.length);
});

test.each([
  ["Canister filters", "Canister filter, medium (150 to 350 L)", "Medium (150 to 350 L)"],
  [
    "Canister filters",
    "Canister filter with built in heater",
    "Canister filter with built in heater",
  ],
  ["Chillers", "Compressor chiller, 1/3 HP and up", "Compressor chiller, 1/3 HP and up"],
])("under “%s” “%s” is called “%s”", (title, name, short) => {
  expect(nameUnder(title, name)).toBe(short);
});

it("draws tanks about as long as shops sell them", () => {
  expect(tankLength({ forTankL: [75, 75] })).toBeCloseTo(75.5, 0);
  expect(tankLength({ forTankL: [470, 470] })).toBeCloseTo(182, 0);
});
