import { describe, expect, it } from "vite-plus/test";
import { split } from "./headline";

describe("the title of an answer", () => {
  it.each([
    ["Yes, 6 neon tetras fit.", "Yes, 6 neon tetras fit.", null],
    ["No. Goldfish eat them.", "No.", "Goldfish eat them."],
    [
      "Keep it at 77 °F. That suits everything here.",
      "Keep it at 77 °F.",
      "That suits everything here.",
    ],
    ["Fine gravel of 1.5 mm. Roots grip it.", "Fine gravel of 1.5 mm.", "Roots grip it."],
    ["Gasping at the surface: act now.", "Gasping at the surface: act now.", null],
    [
      "These would grow well here: creeping ludwigia, dwarf aquarium lily and Cryptocoryne undulata.",
      "These would grow well here.",
      "Creeping ludwigia, dwarf aquarium lily and Cryptocoryne undulata.",
    ],
  ])("splits %j", (headline, title, rest) => {
    const said = split(headline);
    expect(said.title.replaceAll("\u00a0", " ")).toBe(title);
    expect(said.rest?.replaceAll("\u00a0", " ") ?? null).toBe(rest);
  });

  it("keeps a number with its unit", () => {
    expect(split("Two 150 W heaters.").title).toBe("Two 150\u00a0W heaters.");
  });
});
