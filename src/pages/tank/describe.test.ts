import { expect, test } from "vite-plus/test";
import { loadKb } from "../../data";
import { defaultDesign } from "../../domain/defaults";
import { METRIC } from "../../domain/units";
import { describe } from "./describe";

test("the picture is told with its size, its animals and its plants", async () => {
  const design = defaultDesign();
  const text = describe(design, await loadKb(), METRIC);
  expect(text).toMatch(/^The tank is 90 cm long/);
  expect(text).toMatch(/It holds \d+ .+\. Plants in the picture: .+\. \d+ stones/);
  const empty = { ...design, livestock: [], scene: { ...design.scene, items: [] } };
  expect(describe(empty, null, METRIC)).toMatch(/It holds no animals yet\.$/);
});
