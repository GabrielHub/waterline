import { beforeAll, describe, expect, it } from "vite-plus/test";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";

/*
 * "Can I keep X in a tank of that size" is what many people ask first. The ear once took it for a question about ponds,
 * so its plain wordings are recognised by their words. Each is asked with a larger community tank open.
 */

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});

describe("a kind and the size of a tank", () => {
  it.each([
    ["Can I keep neon tetras in a 10 gallon tank?", "maybe", /small for neon tetras/],
    ["are neon tetras ok in a 10 gallon", "maybe", /small for neon tetras/],
    ["can neon tetras live in a 10 gallon tank", "maybe", /small for neon tetras/],
    ["can I keep a goldfish in a 20 gallon tank", "no", /too small for goldfish/],
    ["is a 20 gallon enough for a goldfish", "no", /too small for goldfish/],
    ["can i keep an oscar in a 55 gallon", "no", /too small for oscars/],
    ["can i keep koi in a 75 gallon tank", "no", /too small for koi/],
    ["can i keep a betta in a 1 gallon tank", "no", /too small for bettas/],
    ["can i keep a betta in a 5g tank", "yes", /betta/],
    ["is 5 gallons enough for a betta", "yes", /betta/],
    ["can an axolotl live in a 20 gallon long", "no", /axolotls/],
    ["can i keep a betta in a five gallon tank", "yes", /betta/],
    ["can i keep a betta in a two and a half gallon tank", "no", /too small for bettas/],
    ["can i keep a goldfish in a twenty-five gallon tank", "no", /too small for goldfish/],
    ["can i keep an oscar in a two hundred gallon tank", "yes", /oscar/],
    ["can i keep a betta and a goldfish in a 20 gallon tank", "no", /goldfish/],
  ] as const)("“%s” is judged for an empty tank of that size", (question, verdict, headline) => {
    const answer = desk.ask(question);
    expect(answer.headline).toMatch(headline);
    expect(answer.verdict).toBe(verdict);
  });

  it("suggests no fish for a tank that is too small for any", () => {
    for (const question of [
      "can i have fish in a 1 gallon tank",
      "what can i keep in a 3 gallon tank",
      "what fish for a 3 gallon tank",
      "can i have any fish in a half gallon tank",
    ])
      expect(desk.ask(question).headline, question).toMatch(/avoid fish/);
  });

  it("suggests animals for a tank that can hold some", () => {
    for (const gallons of [10, 20, 29, 55]) {
      const answer = desk.ask(`what fish can i keep in a ${gallons} gallon tank`);
      expect(answer.headline, String(gallons)).not.toMatch(/avoid fish|not sure/);
    }
  });

  it("reads a size that is written in words or ends in a letter", () => {
    for (const question of [
      "what fish can i keep in a five gallon tank",
      "what can i keep in a 5g",
    ])
      expect(JSON.stringify(desk.ask(question).reasons), question).toMatch(/empty 19 L/);
    expect(JSON.stringify(desk.ask("can shrimp live in a 1 gallon jar"))).toMatch(/too small/);
  });

  it("gives a shop size the sides it has in the shop, whatever tank is open", () => {
    const cube = communityTank();
    cube.tank = { ...cube.tank, lengthCm: 45, widthCm: 45, heightCm: 45 };
    for (const open of [communityTank(), cube]) {
      const text = JSON.stringify(desk.ask("can I keep goldfish in a 20 gallon long", open));
      expect(text).toMatch(/76 cm long/);
      expect(desk.ask("can i keep neon tetras in a 10 gallon tank", open).verdict).toBe("maybe");
    }
  });

  it("still knows a pond, and water that is not a tank", () => {
    expect(desk.ask("can I keep a goldfish in a pond").headline).toMatch(/pond/);
    expect(JSON.stringify(desk.ask("can i add 1 gallon to the tank"))).not.toMatch(/empty 3.8/);
  });
});
