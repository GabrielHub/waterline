import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { common } from "../copy/common";
import { useApp } from "../domain/store";
import { toast, undoLast, useToasts, withUndo } from "./toast";
import { forgetChanges } from "./undo";

const messages = () => useToasts.getState().items.map(({ text }) => text);
const count = (speciesId: string) =>
  useApp
    .getState()
    .active()
    .livestock.find((row) => row.speciesId === speciesId)?.count ?? 0;
const put = (speciesId: string, n: number) => () => useApp.getState().setCount(speciesId, n);
const undo = () => useToasts.getState().items.at(-1)?.undo?.();

beforeEach(() => {
  useApp.getState().update({ livestock: [] });
  useToasts.setState({ items: [] });
});

describe("withUndo", () => {
  it("puts the tank back as it was", () => {
    const before = useApp.getState().active();
    withUndo(put("neon-tetra", 6), { text: "Added 6 neon tetras" });
    expect(count("neon-tetra")).toBe(6);
    undo();
    expect(useApp.getState().active()).toEqual(before);
    expect(messages()).toEqual([]);
  });

  it("offers the way back for the newest change only", () => {
    withUndo(put("neon-tetra", 6), { text: "Added 6 neon tetras" });
    withUndo(put("oscar", 1), { text: "Added 1 oscar" });
    expect(messages()).toEqual(["Added 1 oscar"]);
    undo();
    expect([count("neon-tetra"), count("oscar")]).toEqual([6, 0]);
  });

  it("withdraws the offer after a change that has no message", () => {
    withUndo(put("neon-tetra", 6), { text: "Added 6 neon tetras" });
    put("neon-tetra", 7)();
    expect(messages()).toEqual([]);
  });

  it("goes back to the tank that was changed, whichever is open", () => {
    const { active, add, setActive } = useApp.getState();
    const { id } = active();
    add({ ...active(), id: "other" }, false);
    withUndo(put("neon-tetra", 6), { text: "Added 6 neon tetras" });
    setActive("other");
    expect(messages()).toHaveLength(1);
    undo();
    expect(useApp.getState().activeId).toBe(id);
    expect(count("neon-tetra")).toBe(0);
  });
});

describe("undoLast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    forgetChanges();
  });
  afterEach(() => vi.useRealTimers());
  const later = () => vi.advanceTimersByTime(2000);

  it("takes back changes one by one, also those without a message", () => {
    put("neon-tetra", 6)();
    later();
    put("neon-tetra", 7)();
    later();
    expect(undoLast()).toBe(true);
    expect(count("neon-tetra")).toBe(6);
    expect(undoLast()).toBe(true);
    expect(count("neon-tetra")).toBe(0);
    expect(undoLast()).toBe(false);
  });

  it("takes back what was changed in one go in one go", () => {
    for (const n of [1, 2, 3, 4]) put("neon-tetra", n)();
    undoLast();
    expect(count("neon-tetra")).toBe(0);
  });

  it("does what the button in the message does, and says so", () => {
    put("oscar", 1)();
    later();
    withUndo(put("neon-tetra", 6), { text: "Added 6 neon tetras" });
    undoLast();
    expect([count("neon-tetra"), count("oscar")]).toEqual([0, 1]);
    expect(messages()).toEqual([common.undone]);
  });

  it("stops at a tank that came or went", () => {
    put("neon-tetra", 6)();
    later();
    const { active, add } = useApp.getState();
    add({ ...active(), id: "new" });
    expect(undoLast()).toBe(false);
  });
});

describe("toast", () => {
  it("keeps other messages when the tank changes, and three at most", () => {
    toast({ text: "Link copied" });
    put("neon-tetra", 6)();
    expect(messages()).toEqual(["Link copied"]);
    for (const text of ["a", "b", "c"]) toast({ text });
    expect(messages()).toEqual(["a", "b", "c"]);
  });
});
