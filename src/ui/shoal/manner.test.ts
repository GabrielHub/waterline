import { describe, expect, it } from "vite-plus/test";
import type { Species } from "../../data/schema";
import { restsOnBottom, walks } from "./manner";

const catfish: Pick<Species, "kind" | "group" | "bodyShape" | "levels"> = {
  kind: "fish",
  group: "corydoras",
  levels: ["bottom"],
  bodyShape: "standard",
};

describe("restsOnBottom", () => {
  it("is true for catfish on the bottom and for everything that is not a fish", () => {
    expect(restsOnBottom(catfish)).toBe(true);
    expect(restsOnBottom({ ...catfish, kind: "shrimp", levels: ["mid"] })).toBe(true);
  });

  it("is false for fish that hover, near the bottom or above it", () => {
    expect(restsOnBottom({ ...catfish, group: "tetra" })).toBe(false);
    expect(restsOnBottom({ ...catfish, levels: ["mid", "bottom"] })).toBe(false);
  });
});

describe("walks", () => {
  it("is for shrimp and snails", () => {
    expect(walks({ kind: "shrimp" })).toBe(true);
    expect(walks({ kind: "fish" })).toBe(false);
  });
});
