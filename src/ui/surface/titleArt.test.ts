import { describe, expect, test } from "vite-plus/test";
import { wrapEvenly } from "./titleArt";

const width = (line: string) => line.length;

describe("breaking a title into lines", () => {
  test("keeps every word in order and never takes more lines than asked for", () => {
    const text = "Can I add six neon tetras to my tank next week?";
    for (const count of [1, 2, 3, 4]) {
      const lines = wrapEvenly(text, count, width);
      expect(lines.join(" ")).toBe(text);
      expect(lines.length).toBeLessThanOrEqual(count);
    }
  });

  test("makes the longest line as short as it can be", () => {
    expect(wrapEvenly("one two three four", 2, width)).toEqual(["one two", "three four"]);
  });

  test("leaves a single word alone", () => {
    expect(wrapEvenly("Substrate", 3, width)).toEqual(["Substrate"]);
  });
});
