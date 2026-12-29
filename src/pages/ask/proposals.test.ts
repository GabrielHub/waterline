import { describe, expect, it } from "vite-plus/test";
import type { Answer, Topic } from "../../advisor";
import { ask as copy } from "../../copy/ask";
import { fixtureKb, PARAMETERS, runningTank } from "../../domain/planning.fixtures";
import { METRIC } from "../../domain/units";
import { doneText, nameAnimals, proposedTank, withLabel } from "./proposals";
import type { ChangeAction } from "./proposals";

const kb = fixtureKb(PARAMETERS);
const tank = runningTank();
const topic: Topic = {
  intent: "add",
  animals: [],
  plants: [],
  materials: [],
  problems: [],
  question: "",
};
const answer = (over: Partial<Answer>): Answer => ({
  verdict: "yes",
  headline: "Yes.",
  reasons: [],
  actions: [],
  facts: [],
  sources: [],
  followUps: [],
  topic,
  by: "local",
  ...over,
});
const countOf = (id: string, design: typeof tank | null): number | undefined =>
  design?.livestock.find((row) => row.speciesId === id)?.count;

describe("the tank an answer proposes", () => {
  it("holds everything the question was about", () => {
    const proposed = proposedTank(
      tank,
      answer({
        preview: { speciesId: "betta", count: 1 },
        topic: {
          ...topic,
          animals: [
            { id: "betta", count: 1 },
            { id: "cardinal-tetra", count: 5 },
          ],
        },
      }),
    );
    expect(countOf("betta", proposed)).toBe(1);
    expect(countOf("cardinal-tetra", proposed)).toBe(25);
  });

  it("leaves out animals the tank already has when the question is whether they get along", () => {
    const proposed = proposedTank(
      tank,
      answer({
        preview: { speciesId: "betta", count: 1 },
        topic: {
          ...topic,
          intent: "together",
          animals: [
            { id: "betta", count: 1 },
            { id: "cardinal-tetra", count: 5 },
            { id: "guppy", count: 5 },
          ],
        },
      }),
    );
    expect(countOf("cardinal-tetra", proposed)).toBe(20);
    expect(countOf("guppy", proposed)).toBe(5);
  });

  it("shows as many animals as the button adds", () => {
    const proposed = proposedTank(
      tank,
      answer({
        preview: { speciesId: "guppy", count: 2 },
        actions: [{ label: "Add 8", type: "add-species", speciesId: "guppy", count: 8 }],
      }),
    );
    expect(countOf("guppy", proposed)).toBe(8);
  });

  it("falls back to the first change on offer", () => {
    const warmer: ChangeAction = { label: "Warmer", type: "set-temperature", tempC: 27 };
    const open = { label: "Read", type: "open", kind: "articles", id: "a" } as const;
    expect(proposedTank(tank, answer({ actions: [open, warmer] }))?.water.tempC).toBe(27);
  });

  it("is nothing when the answer only informs or saves a test", () => {
    const save: ChangeAction = { label: "Save", type: "record-test", test: { nitrate: 20 } };
    expect(proposedTank(tank, answer({}))).toBeNull();
    expect(proposedTank(tank, answer({ actions: [save] }))).toBeNull();
  });
});

describe("naming a change", () => {
  const add = (speciesId: string, count: number): ChangeAction => ({
    label: "Add",
    type: "add-species",
    speciesId,
    count,
  });

  it("says more for animals the tank already has", () => {
    const after = proposedTank(tank, answer({ actions: [add("cardinal-tetra", 6)] }));
    expect(after && withLabel(tank, after, kb)).toBe(
      copy.numbers.with(copy.numbers.more(6, "cardinal tetras")),
    );
  });

  it("has no label when no animals are added or their names are too long for one", () => {
    expect(withLabel(tank, { ...tank, livestock: [] }, kb)).toBeNull();
    const several = ["cardinal-tetra", "betta", "guppy"].map((id) => ({
      speciesId: id,
      count: 30,
    }));
    expect(withLabel(tank, { ...tank, livestock: several }, kb)).toBeNull();
  });

  it("reports what a button did", () => {
    expect(doneText(add("cardinal-tetra", 6), kb, METRIC)).toBe(
      copy.done.added("6 cardinal tetras"),
    );
    expect(doneText({ label: "", type: "set-lid", lid: true }, kb, METRIC)).toBe(copy.done.lidOn);
    expect(
      doneText({ label: "", type: "set-temperature", tempC: 25 }, kb, { ...METRIC, temp: "F" }),
    ).toBe(copy.done.temperature("77 °F"));
  });

  it("names both species and the number after a swap, however long that gets", () => {
    const swap: ChangeAction = {
      label: "",
      type: "swap-species",
      from: "cardinal-tetra",
      to: "bronze-corydoras",
      count: 6,
    };
    expect(doneText(swap, kb, METRIC)).toBe(
      copy.done.swapped("cardinal tetras", nameAnimals([{ speciesId: swap.to, count: 6 }], kb)),
    );
  });
});
