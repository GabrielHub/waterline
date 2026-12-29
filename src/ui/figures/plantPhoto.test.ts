import { expect, it } from "vite-plus/test";
import plants from "../../data/kb/plants.json";
import pictures from "../../../public/assets/plants/index.json";
import { PHOTOGRAPHED, plantPhoto } from "./plantPhoto";

it("only names plants from the library and pictures that ship with the app", () => {
  const known = new Set(plants.map((p) => p.id));
  const shipped = new Set(pictures.map((p) => p.id));
  expect(PHOTOGRAPHED.filter((id) => !known.has(id))).toEqual([]);
  expect(PHOTOGRAPHED.filter((id) => !shipped.has(plantPhoto({ id })!.asset))).toEqual([]);
});

it("says when a photo shows a relative, and keeps the drawing where nothing comes close", () => {
  expect(plantPhoto({ id: "java-fern" })).toMatchObject({ asset: "java-fern", exact: true });
  expect(plantPhoto({ id: "java-fern-philippine" })).toMatchObject({ exact: false });
  expect(plantPhoto({ id: "madagascar-lace-plant" })).toBeNull();
});
