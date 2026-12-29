import { describe, expect, it } from "vite-plus/test";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { findPieces } from "./search";

const folder = (...rows: AssetEntry[]) => new Map(rows.map((row) => [row.id, row]));
const none = folder();
const folders = {
  plants: folder({ id: "java-fern", name: "Java fern", covers: ["Microsorum pteropus"] }),
  rocks: folder({ id: "seiryu-a", name: "Seiryu stone", category: "rock" }),
  wood: folder({ id: "bogwood-stump", name: "Bogwood stump", category: "wood" }),
  ornaments: folder({ id: "amphora", name: "Terracotta amphora", category: "vessels" }),
  equipment: none,
};
const names = (query: string) =>
  findPieces(query, folders, null)?.flatMap(({ items }) => items.map(({ name }) => name));

describe("findPieces", () => {
  it("asks nothing of an empty field", () => {
    expect(findPieces("  ", folders, null)).toBeNull();
  });
  it("finds a piece by the start of any word in its name", () => {
    expect(names("stu")).toEqual(["Bogwood stump"]);
    expect(names("ferns java")).toEqual([]);
    expect(names("Fern java")).toEqual(["Java fern"]);
  });
  it("finds a plant by its other names and a piece by its kind", () => {
    expect(names("microsorum")).toEqual(["Java fern"]);
    expect(names("pots")).toEqual(["Terracotta amphora"]);
  });
  it("says so when nothing fits", () => {
    expect(names("dragon")).toEqual([]);
  });
});
