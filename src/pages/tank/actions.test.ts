import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { tank as copy } from "../../copy/tank";
import type { SimController } from "../../sim/api";
import { useToasts } from "../../ui/toast";
import { takePhoto } from "./actions";
import { savePhoto } from "./photo";
import { resetTank, useTank } from "./store";

vi.mock("./photo", () => ({ savePhoto: vi.fn() }));

const messages = () => useToasts.getState().items.map(({ text }) => text);
const screenshot = vi.fn<SimController["screenshot"]>();

beforeEach(() => {
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("requestAnimationFrame", (draw: () => void) => setTimeout(draw));
  useToasts.setState({ items: [] });
  useTank.setState({
    sim: { screenshot } as Partial<SimController> as SimController,
    phase: "ready",
  });
});
afterEach(() => {
  resetTank();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test("a photo says at once that it is being saved, and a second press waits for the first", async () => {
  let finish = (): void => {};
  screenshot.mockReturnValue(
    new Promise((resolve) => {
      finish = () => resolve(new Blob());
    }),
  );
  const first = takePhoto();
  expect(messages()).toEqual([copy.dock.photoSaving]);
  expect(useTank.getState().savingPhoto).toBe(true);
  await takePhoto();
  finish();
  await first;
  expect(screenshot).toHaveBeenCalledTimes(1);
  expect(savePhoto).toHaveBeenCalledTimes(1);
  expect(messages()).toEqual([copy.dock.photoSaved]);
  expect(useTank.getState().savingPhoto).toBe(false);
});

test("a photo that fails says so and can be tried again", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  screenshot.mockRejectedValue(new Error("lost"));
  await takePhoto();
  expect(messages()).toEqual([copy.dock.photoFailed]);
  expect(useTank.getState().savingPhoto).toBe(false);
  log.mockRestore();
});
