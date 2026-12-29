import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import { fixtureTank } from "./testing";
import { checkFlow, flowFit, flowNeed, needsCalmOutlet } from "./flow";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const needOf = (animals: Record<string, number>, co2: "none" | "injected" = "none") => {
  const design = fixtureTank({ status: "running" });
  return flowNeed(
    {
      ...design,
      livestock: Object.entries(animals).map(([speciesId, count]) => ({ speciesId, count })),
      equipment: { ...design.equipment, co2 },
    },
    kb,
  );
};

describe("the filter of a plan", () => {
  const check = (animals: Record<string, number>, turnover: number) => {
    const design = fixtureTank({ status: "running" });
    return checkFlow(
      {
        ...design,
        livestock: Object.entries(animals).map(([speciesId, count]) => ({ speciesId, count })),
        equipment: { ...design.equipment, turnover, filterType: "canister" },
      },
      kb,
    );
  };

  it("tires fish from still water sooner than others", () => {
    expect(check({ "pearl-gourami": 3 }, 9).fit).toBe("strong");
    expect(check({ "pearl-gourami": 3 }, 7).fit).toBe("good");
    expect(check({ "pearl-gourami": 3 }, 7).calm.map((s) => s.id)).toEqual(["pearl-gourami"]);
    expect(check({ "hillstream-loach": 5 }, 30).fit).toBe("good");
    expect(check({ "hillstream-loach": 5 }, 8).fit).toBe("weak");
  });

  it("does not call the flow that goldfish need for their waste too strong", () => {
    expect(check({ "fantail-goldfish": 3 }, 9)).toMatchObject({ need: "messy", fit: "good" });
  });
});

describe("the flow a tank needs", () => {
  it("is gentle only for tanks of bettas, shrimp and snails", () => {
    expect(needOf({ betta: 1, "nerite-snail": 2 })).toBe("gentle");
    expect(needOf({ "cherry-shrimp": 20 })).toBe("gentle");
    expect(needOf({ "honey-gourami": 3, "neon-tetra": 10 })).toBe("community");
    expect(needOf({})).toBe("community");
  });

  it("goes by the animals that make most of the waste", () => {
    expect(needOf({ "fantail-goldfish": 3 })).toBe("messy");
    expect(needOf({ "red-zebra-cichlid": 8 })).toBe("messy");
    expect(needOf({ "neon-tetra": 20, "bronze-corydoras": 6, "bristlenose-pleco": 1 })).toBe(
      "community",
    );
  });

  it("is strongest for loaches from rapids, and high with added CO2", () => {
    expect(needOf({ "hillstream-loach": 5 })).toBe("stream");
    expect(needOf({ "neon-tetra": 10 }, "injected")).toBe("high-tech");
  });

  it("allows some slack around the range", () => {
    expect(["weak", "good", "good", "strong"]).toEqual(
      [4, 4.5, 10, 10.5].map((turnover) => flowFit(turnover, "community")),
    );
    expect(needsCalmOutlet({ flow: "low" }, "community")).toBe(true);
    expect(needsCalmOutlet({ flow: "low" }, "gentle")).toBe(false);
  });
});
