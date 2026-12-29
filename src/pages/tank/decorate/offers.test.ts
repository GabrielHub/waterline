import { beforeAll, expect, test } from "vite-plus/test";
import hardscape from "../../../../public/assets/hardscape/index.json";
import { loadKb } from "../../../data";
import type { Kb } from "../../../data";
import { defaultDesign } from "../../../domain/defaults";
import type { PlacedItem, TankDesign } from "../../../domain/types";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { currentOffer } from "./offers";
import type { Placed } from "./offers";
import { applyScape, offerForScape, SCAPES } from "./scapes";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const entries = new Map((hardscape as AssetEntry[]).map((entry) => [entry.id, entry]));
const design = defaultDesign();
const [nature] = SCAPES;
const arranged = (): TankDesign => ({
  ...design,
  scene: applyScape(nature, design, kb, () => true),
});
const offer = (now: TankDesign, placed: readonly Placed[]) =>
  currentOffer(now, kb, placed, (_, id) => entries.get(id));
const isHardscape = ({ kind }: PlacedItem) => kind === "hardscape";

test("a layout asks once about its stones and once about its wood", () => {
  const now = arranged();
  let placed: readonly Placed[] = now.scene.items.filter(isHardscape);
  const asked: string[] = [];
  for (let next = offer(now, placed); next; next = offer(now, placed)) {
    asked.push(next.id);
    const { about } = next;
    placed = placed.filter(({ id }) => !about.has(id));
  }
  expect(asked.toSorted()).toEqual(["water:lowers", "water:raises"]);
});

test("nothing is asked about a layout that was undone", () => {
  const now = arranged();
  expect(offerForScape(nature, now, kb)).not.toBeNull();
  expect(offerForScape(nature, design, kb)).toBeNull();
  expect(offer(design, now.scene.items.filter(isHardscape))).toBeNull();
});

test("a layout without plants asks to take the plants out of the plan, and only until that is done", () => {
  const bare = SCAPES.find(({ id }) => id === "riftlake")!;
  const now: TankDesign = { ...design, scene: applyScape(bare, design, kb, () => true) };
  expect(now.plants.length).toBeGreaterThan(0);
  const asked = offerForScape(bare, now, kb)!;
  const answered = { ...now, ...asked.apply!(now) };
  expect(answered.plants).toEqual([]);
  expect(answered.substrateId).not.toBe(now.substrateId);
  expect(offerForScape(bare, answered, kb)).toBeNull();
});
