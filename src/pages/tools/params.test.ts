import { describe, expect, it } from "vite-plus/test";
import { flag, number, oneOf, readAssumed, readParams, recordId, writeParams } from "./params";

const spec = {
  length: number(1, 300),
  shape: oneOf(["cube", "sphere"]),
  lid: flag,
  bed: recordId,
};
const defaults = { length: 90, shape: "cube", lid: true, bed: "play-sand" } as const;

describe("tool parameters", () => {
  it("survives a round trip through the address", () => {
    const values = { length: 91.44, shape: "sphere", lid: false, bed: "aqua-soil" } as const;
    const text = writeParams(spec, values);
    expect(text).toBe("length=91.44&shape=sphere&lid=0&bed=aqua-soil");
    expect(readParams(spec, new URLSearchParams(text), defaults)).toEqual(values);
  });

  it("falls back value by value when a link is damaged", () => {
    const read = (text: string) => readParams(spec, new URLSearchParams(text), defaults);
    expect(read("")).toEqual(defaults);
    expect(read("length=9000&shape=pyramid&lid=maybe&bed=%3Cscript%3E")).toEqual(defaults);
    expect(read("length=&shape=sphere")).toEqual({ ...defaults, shape: "sphere" });
    expect(read("length=abc&lid=0")).toEqual({ ...defaults, lid: false });
  });

  it("remembers which values nobody has given", () => {
    const search = new URLSearchParams(writeParams(spec, defaults, ["length", "bed"]));
    expect(readAssumed(search)).toEqual(["length", "bed"]);
    expect(readParams(spec, search, { ...defaults, length: 40 })).toEqual(defaults);
    expect(readAssumed(new URLSearchParams(writeParams(spec, defaults)))).toEqual([]);
  });

  it("does not write rounding noise", () => {
    expect(writeParams({ length: number(0, 10) }, { length: 0.1 + 0.2 })).toBe("length=0.3");
  });
});
