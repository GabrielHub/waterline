import { expect, it } from "vite-plus/test";
import { loadKb } from "../../data";
import sizes from "./deviceSizes.json";
import { devicePicture, heapPicture } from "./devices";

const files = new Set(
  Object.keys(import.meta.glob("../../../public/assets/{devices,heaps}/*.webp")).map((path) =>
    path.replace(/^.*public\//, ""),
  ),
);
const fileOf = (url: string | undefined): string | undefined => url?.replace(/^.*(?=assets\/)/, "");

it("has a picture for every record of the equipment list", async () => {
  const kb = await loadKb();
  const without = kb.equipment.filter((e) => !files.has(fileOf(devicePicture(e.id)?.url) ?? ""));
  expect(without.map((e) => e.id)).toEqual([]);
  expect(devicePicture("canister-filter-large")?.url).toMatch(/\/canister\.webp$/);
  expect(devicePicture("conditioner-dry-dechlorinator")?.url).toMatch(/\/powder\.webp$/);
  expect(devicePicture("heater-150w")?.url).toMatch(/\/heater\.webp$/);
  expect(devicePicture("heater-inline")?.url).toMatch(/\/heater-inline\.webp$/);
  expect(devicePicture("nothing-like-it")).toBeNull();
});

it("knows the size of every picture of a device", () => {
  const devices = [...files].filter((f) => f.startsWith("assets/devices/"));
  expect(devices.sort()).toEqual(
    Object.keys(sizes)
      .map((id) => `assets/devices/${id}.webp`)
      .sort(),
  );
});

it("has a heap for every loose material", async () => {
  const kb = await loadKb();
  const loose = kb.materials.filter((m) => m.type === "substrate");
  expect(loose.length).toBeGreaterThan(20);
  expect(loose.filter((m) => !files.has(fileOf(heapPicture(m)?.url) ?? ""))).toEqual([]);
  expect(heapPicture({ id: "oak-leaves" })).toBeNull();
});
