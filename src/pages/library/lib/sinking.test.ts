import { describe, expect, test } from "vite-plus/test";
import { groundAt, GROUND_LOW } from "./ground";
import { moveGrain, sink, thrownUp } from "./sinking";
import type { Sinking } from "./sinking";

const FRAME = 1 / 60;

function fall(terminal: number) {
  const thing: Sinking = { y: -140, speed: 0, stage: "air" };
  const events: string[] = [];
  let seconds = 0;
  while (thing.stage !== "down" && seconds < 20) {
    const event = sink(thing, FRAME, 400, terminal);
    if (event) events.push(event);
    seconds += FRAME;
  }
  return { thing, events, seconds };
}

describe("sink", () => {
  test("splashes once, lands once and rests on the ground", () => {
    const { thing, events } = fall(200);
    expect(events).toEqual(["splash", "land"]);
    expect(thing.y).toBe(400);
  });
  test("a stone is faster than a plant, and neither keeps anyone waiting", () => {
    const [plant, stone] = [fall(200), fall(700)];
    expect(stone.seconds).toBeLessThan(plant.seconds);
    expect(plant.seconds).toBeLessThan(2.5);
  });
});

test("grains fly up, come down on the ground and stay there", () => {
  let seed = 0;
  const random = () => (seed = (seed + 0.37) % 1);
  const grains = thrownUp(100, 400, 30, 220, random);
  expect(grains.every((g) => g.vy < 0)).toBe(true);
  for (let i = 0; i < 240; i++) for (const g of grains) moveGrain(g, FRAME, () => 400);
  expect(grains.every((g) => g.resting && g.y === 400)).toBe(true);
  expect(grains.some((g) => g.x < 90) && grains.some((g) => g.x > 110)).toBe(true);
});

test("the ground never sinks under its lowest point", () => {
  const heights = Array.from({ length: 101 }, (_, i) => groundAt(i / 100));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(GROUND_LOW - 2);
  expect(Math.max(...heights)).toBeLessThan(32);
});
