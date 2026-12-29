import { afterEach, expect, test, vi } from "vite-plus/test";
import { roomList } from "./rooms";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("a download that fails is told apart from an empty list, and is tried again", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
  expect((await roomList()).status).toBe("failed");
  vi.stubGlobal("fetch", () => Promise.resolve(new Response("", { status: 503 })));
  expect((await roomList()).status).toBe("failed");
  log.mockRestore();

  const study = { id: "study", name: "Study" };
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json([study, { id: 4 }])));
  expect(await roomList()).toEqual({ status: "ready", rooms: [study] });
});
