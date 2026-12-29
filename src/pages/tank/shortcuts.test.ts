import { describe, expect, test } from "vite-plus/test";
import { commandFor } from "./shortcuts";

const press = (
  key: string,
  held: Partial<Record<"ctrlKey" | "shiftKey" | "altKey", true>> = {},
) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...held,
});
const view = { decorating: false, selected: false, diving: false };

describe("keyboard shortcuts", () => {
  test("open the tools whatever the caps lock says", () => {
    expect(commandFor(press("f"), view)).toBe("feed");
    expect(commandFor(press("F"), view)).toBe("feed");
    expect(commandFor(press("2"), view)).toBe("dive");
  });

  test("leave the swimming keys alone while diving", () => {
    const diving = { ...view, diving: true };
    for (const key of ["w", "a", "s", "d", "e", "q", "c"])
      expect(commandFor(press(key), diving)).toBeNull();
    expect(commandFor(press("f"), diving)).toBe("feed");
    expect(commandFor(press("Escape"), diving)).toBe("leave");
  });

  test("keep the browser's own shortcuts outside decorate mode", () => {
    expect(commandFor(press("d", { ctrlKey: true }), view)).toBeNull();
    expect(commandFor(press("p", { ctrlKey: true }), view)).toBeNull();
    expect(commandFor(press("d", { altKey: true }), view)).toBeNull();
  });

  test("undo, redo and adjust while decorating", () => {
    const decorating = { ...view, decorating: true };
    expect(commandFor(press("z", { ctrlKey: true }), decorating)).toBe("undo");
    expect(commandFor(press("Z", { ctrlKey: true, shiftKey: true }), decorating)).toBe("redo");
    expect(commandFor(press("Delete"), decorating)).toBeNull();
    const selected = { ...decorating, selected: true };
    expect(commandFor(press("Delete"), selected)).toBe("remove");
    expect(commandFor(press("+"), selected)).toBe("larger");
    expect(commandFor(press("d", { ctrlKey: true }), selected)).toBe("duplicate");
  });

  test("ignore keys that mean nothing here", () => {
    expect(commandFor(press("constructor"), view)).toBeNull();
    expect(commandFor(press("x"), view)).toBeNull();
  });
});
