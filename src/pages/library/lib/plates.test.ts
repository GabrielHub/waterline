import { expect, it } from "vite-plus/test";
import glossary from "../../../data/kb/glossary.json";
import { GUIDE_PLATES, PROBLEM_PLATES, TERM_PLATES } from "./plates";

const files = new Set(
  Object.keys(
    import.meta.glob("../../../../public/assets/{critters,devices,fish,hardscape,plants}/*.webp"),
  ).map((path) => path.replace(/^.*assets\/|\.webp$/g, "")),
);

it("points at files that exist", () => {
  const used = [TERM_PLATES, PROBLEM_PLATES, GUIDE_PLATES].flatMap((plates) =>
    Object.values(plates),
  );
  expect(used.filter((file) => !files.has(file))).toEqual([]);
});

it("shows terms of the glossary, one for each letter", () => {
  const terms = new Map((glossary as { id: string; term: string }[]).map((t) => [t.id, t.term]));
  const letters = Object.keys(TERM_PLATES).map((id) => terms.get(id)?.charAt(0) ?? id);
  expect(new Set(letters).size).toBe(letters.length);
  expect(letters.filter((letter) => letter.length > 1)).toEqual([]);
});
