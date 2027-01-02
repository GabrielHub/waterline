import { beforeAll, describe, expect, it } from "vite-plus/test";
import decor from "../../../../public/assets/decor/index.json";
import hardscape from "../../../../public/assets/hardscape/index.json";
import { loadKb } from "../../../data";
import type { Kb } from "../../../data";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { findPieces } from "./search";
import { shelve } from "./shelves";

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
    expect(names("ferns java")).toEqual(["Java fern"]);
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

describe("the pieces that ship", () => {
  let kb: Kb;
  beforeAll(async () => {
    kb = await loadKb();
  });
  const rows = (list: unknown) => folder(...(list as AssetEntry[]));
  const shipped = {
    plants: none,
    rocks: rows(hardscape),
    wood: rows(hardscape),
    ornaments: rows(decor),
    equipment: none,
  };
  const found = (query: string) =>
    findPieces(query, shipped, kb)?.flatMap(({ items }) => items.map(({ asset }) => asset)) ?? [];

  it("knows stone and wood by the names of the library", () => {
    expect(found("seiryu stone")).toEqual(
      expect.arrayContaining(["seiryu-a", "seiryu-b", "seiryu-c"]),
    );
    expect(found("ohko")).toEqual(expect.arrayContaining(["dragon-a", "dragon-b"]));
    expect(found("slate")).toEqual(expect.arrayContaining(["slate-stack", "slate-shard"]));
    expect(found("texas holey rock")).toEqual(["texas-holey-rock"]);
    expect(found("honeycomb limestone")).toEqual(["texas-holey-rock"]);
    expect(found("driftwood")).toEqual(
      expect.arrayContaining(["spider-wood-a", "bogwood-stump", "malaysian-driftwood-a"]),
    );
    expect(found("driftwood")).not.toContain("bamboo-canes");
  });

  it("knows what people call a hiding place", () => {
    for (const query of ["cave", "caves", "hide", "hiding place"])
      expect(found(query), query).toEqual(
        expect.arrayContaining(["coconut-hide", "ceramic-cave", "terracotta-pot-tipped"]),
      );
    expect(found("log")).toContain("bogwood-stump");
  });

  it("puts what is called a cave before a stone with a hole in it", () => {
    const caves = found("cave");
    const called = decor.filter(({ name }) => /cave/i.test(name)).length;
    expect(caves.slice(0, called).sort()).toEqual(["ceramic-cave", "rock-cave", "skull-cave"]);
    expect(caves).toContain("slate-stack");
  });

  it("does not take every resin ornament for a castle", () => {
    expect(found("castle").filter((asset) => asset !== "resin-castle")).toEqual([]);
    expect(found("skull").filter((asset) => asset !== "skull-cave")).toEqual([]);
  });

  it("puts hiding places first and what nobody sells last", () => {
    const groups = shelve("ornaments", shipped.ornaments, kb).map(({ key }) => key);
    expect(groups[0]).toBe("shelter");
    expect(groups.at(-1)).toBe("display");
    expect(groups).not.toContain("other");
  });
});
