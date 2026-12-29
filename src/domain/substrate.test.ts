import { describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import { substrateOf } from "./chemistry";
import { defaultDesign } from "./defaults";
import { fixtureKb } from "./planning.fixtures";
import { findSubstrate, withKnownSubstrate } from "./substrate";

const GENERAL = ["aqua-soil", "natural-sand", "black-sand", "river-gravel", "white-aragonite"];

describe("general names for a substrate", () => {
  it("stand for a real record, in the plan and when a rule looks one up", async () => {
    const kb = await loadKb();
    for (const substrateId of GENERAL) {
      const design = withKnownSubstrate({ ...defaultDesign(), substrateId });
      expect(kb.materialsById.get(design.substrateId)?.type, substrateId).toBe("substrate");
      expect(substrateOf({ ...design, substrateId }, kb)?.id).toBe(design.substrateId);
    }
    expect(substrateOf({ ...defaultDesign(), substrateId: "aqua-soil" }, kb)?.nutrientRich).toBe(
      true,
    );
  });

  it("leave real ids, unknown ids and bare glass alone", async () => {
    const kb = await loadKb();
    for (const substrateId of ["play-sand", "none", "xyzzy-grit"]) {
      const design = { substrateId };
      expect(withKnownSubstrate(design)).toBe(design);
    }
    expect(findSubstrate("none", kb.materialsById)).toBeUndefined();
    expect(substrateOf({ ...defaultDesign(), substrateId: "none" }, kb)).toBeUndefined();
    expect(findSubstrate("constructor", kb.materialsById)).toBeUndefined();
  });

  it("give way to a record with that very id", () => {
    expect(findSubstrate("aqua-soil", fixtureKb().materialsById)?.id).toBe("aqua-soil");
  });
});
