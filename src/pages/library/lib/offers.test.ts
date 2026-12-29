import { beforeAll, expect, it } from "vite-plus/test";
import { loadKb } from "../../../data";
import type { Kb } from "../../../data";
import { offerFor } from "./offers";

const water = { tempC: 25, ph: 7, gh: 8, kh: 5 } as Parameters<typeof offerFor>[2];
let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

it.each([
  ["low light plant", "/library/plants?light=low", /^Browse \d+ plants for low light$/],
  ["Easy carpet plants", "/library/plants?care=easy&form=carpet", /carpeting plants easy to grow$/],
  ["peaceful tetras", "/library/animals?temper=peaceful&group=tetra", /peaceful tetras$/],
  ["cold water fish", "/library/animals?water=cool", /animals for cool water$/],
])("offers the list for “%s”", (query, to, text) => {
  const offer = offerFor(query, kb, water);
  expect(offer?.to).toBe(to);
  expect(offer?.text).toMatch(text);
});

it.each(["neon tetra", "plant melt", "fish gasping", "java fern", "light", "plants"])(
  "offers nothing for “%s”",
  (query) => {
    expect(offerFor(query, kb, water)).toBeNull();
  },
);
