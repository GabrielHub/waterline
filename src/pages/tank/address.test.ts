import { describe, expect, test } from "vite-plus/test";
import { decorateUrl, SECTIONS, takeSection } from "./address";

const read = (url: string) => {
  const { section, rest } = takeSection(new URL(url, "http://localhost").searchParams);
  return { section, rest: rest.toString() };
};

describe("address of a Decorate section", () => {
  test("leads to the section it names", () => {
    for (const section of SECTIONS)
      expect(read(decorateUrl(section))).toEqual({ section, rest: "" });
  });

  test("ignores what is not a section", () => {
    for (const url of ["/", "/?decorate", "/?decorate=lava", "/?decorate=Rocks", "/?wood"])
      expect(read(url).section).toBeUndefined();
  });

  test("keeps the rest of the address", () => {
    expect(read("/?sim=fake&decorate=wood")).toEqual({ section: "wood", rest: "sim=fake" });
    expect(read("/?sim=fake&decorate=lava")).toEqual({ section: undefined, rest: "sim=fake" });
  });
});
