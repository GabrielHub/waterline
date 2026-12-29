import { describe, expect, it } from "vite-plus/test";
import { Wave } from "./wave";

const settle = (wave: Wave, seconds: number) => {
  let moving = true;
  for (let t = 0; t < seconds && moving; t += 1 / 60) moving = wave.advance(1 / 60);
  return moving;
};

describe("the water surface", () => {
  it("is flat until something touches it", () => {
    const wave = new Wave();
    wave.resize(1200);
    expect(wave.advance(1 / 60)).toBe(false);
    expect(wave.at(600)).toBe(0);
  });

  it("dips where it is pushed and passes the wave on", () => {
    const wave = new Wave();
    wave.resize(1200);
    wave.push(300, 200, 28);
    for (let i = 0; i < 4; i++) wave.advance(1 / 60);
    expect(wave.at(300)).toBeGreaterThan(1);
    expect(Math.abs(wave.at(900))).toBeLessThan(0.1);
    let farthest = 0;
    for (let i = 0; i < 90; i++) {
      wave.advance(1 / 60);
      farthest = Math.max(farthest, Math.abs(wave.at(900)));
    }
    expect(farthest).toBeGreaterThan(0.3);
  });

  it("comes to rest within a few seconds and stays within sight", () => {
    const wave = new Wave();
    wave.resize(1440);
    wave.push(400, 260, 40);
    wave.tilt(90);
    let highest = 0;
    for (let i = 0; i < 60; i++) {
      wave.advance(1 / 60);
      for (let x = 0; x < 1440; x += 40) highest = Math.max(highest, Math.abs(wave.at(x)));
    }
    expect(highest).toBeLessThan(30);
    expect(settle(wave, 8)).toBe(false);
    expect(wave.at(400)).toBe(0);
  });

  it("survives a slow frame", () => {
    const wave = new Wave();
    wave.resize(900);
    wave.push(450, 400, 30);
    for (let i = 0; i < 40; i++) wave.advance(0.05);
    for (let x = 0; x < 900; x += 30) expect(Math.abs(wave.at(x))).toBeLessThan(40);
  });
});
