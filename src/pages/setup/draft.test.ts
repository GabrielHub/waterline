import { beforeEach, expect, test } from "vite-plus/test";
import { useDraft } from "./draft";
import { positionOf, RESULT } from "./form";

beforeEach(() => useDraft.getState().reset());

test("remembers how far the questions were seen, also after going back", () => {
  const { patch, setScreen } = useDraft.getState();
  patch({ start: "new" });
  setScreen("filter");
  setScreen("size");
  expect(useDraft.getState()).toMatchObject({
    screen: "size",
    reached: positionOf("filter", "new"),
  });
  setScreen(RESULT);
  setScreen("look");
  expect(useDraft.getState().reached).toBe(positionOf(RESULT, "new"));
});

test("starts counting again on the other way through", () => {
  const { patch, setScreen } = useDraft.getState();
  patch({ start: "new" });
  setScreen("look");
  patch({ start: "new" });
  expect(useDraft.getState().reached).toBe(positionOf("look", "new"));
  patch({ start: "existing" });
  expect(useDraft.getState().reached).toBe(0);
});
