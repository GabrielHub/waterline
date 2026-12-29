import { beforeAll, describe, expect, it } from "vite-plus/test";

import type { TankDesign, WaterTest } from "../domain/types";
import { textsOf } from "./context";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import type { Answer } from "./types";

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});

const measured = (values: Partial<WaterTest>): WaterTest[] => [
  { id: "t1", at: "2026-06-14T12:00:00.000Z", ...values },
];
const base = communityTank();
const litres = (lengthCm: number, widthCm: number, heightCm: number): TankDesign["tank"] => ({
  ...base.tank,
  lengthCm,
  widthCm,
  heightCm,
  lid: true,
});
const quiet: Partial<TankDesign> = { substrateId: "pool-filter-sand", plants: [] };

const TANKS = {
  community: base,
  empty: communityTank({
    ...quiet,
    tank: litres(60, 30, 36),
    status: "planning",
    startedAt: null,
    livestock: [],
  }),
  cycling: communityTank({
    ...quiet,
    status: "cycling",
    startedAt: "2026-06-01T00:00:00.000Z",
    livestock: [],
  }),
  betta: communityTank({
    ...quiet,
    tank: litres(45, 28, 30),
    livestock: [{ speciesId: "betta", count: 1 }],
  }),
  goldfish: communityTank({
    ...quiet,
    tank: litres(120, 45, 50),
    water: { ...base.water, tempC: 20, ph: 7.4, gh: 10 },
    equipment: { ...base.equipment, heater: false },
    livestock: [{ speciesId: "fantail-goldfish", count: 2 }],
  }),
  shrimp: communityTank({
    ...quiet,
    tank: litres(45, 28, 30),
    livestock: [{ speciesId: "cherry-shrimp", count: 15 }],
  }),
  malawi: communityTank({
    ...quiet,
    tank: litres(150, 50, 55),
    water: { ...base.water, ph: 8.2, gh: 14, kh: 10 },
    livestock: [{ speciesId: "cobalt-zebra", count: 8 }],
  }),
  crowded: communityTank({
    ...quiet,
    tank: litres(45, 28, 30),
    livestock: [
      { speciesId: "neon-tetra", count: 40 },
      { speciesId: "bronze-corydoras", count: 20 },
    ],
  }),
  ammonia: communityTank({ tests: measured({ ammonia: 2, nitrite: 0.25, nitrate: 10 }) }),
  nitrite: communityTank({ tests: measured({ ammonia: 0, nitrite: 1, nitrate: 10 }) }),
} satisfies Record<string, TankDesign>;

/** Asks what stands before and after each ">" in turn, and returns the last answer. */
const heard = (tank: keyof typeof TANKS, talk: string): Answer =>
  desk.talk(talk.split(" > "), TANKS[tank]);
const all = (answer: Answer): string => [answer.headline, ...textsOf(answer)].join(" ");

type Case = readonly [tank: keyof typeof TANKS, talk: string, headline: RegExp];

const FAMILIES: Record<string, readonly Case[]> = {
  "a question about the animals that live here adds none": [
    [
      "betta",
      "is my tank big enough for my betta",
      /^Your tank is (big enough|too small) for bettas/,
    ],
    ["shrimp", "how do i get more colour in my shrimp", /^(?!Yes)/],
    ["malawi", "are my cichlids too crowded", /stock/],
    ["goldfish", "my goldfish is swimming upside down > what do i feed him", /fantail/],
    ["shrimp", "what temp for shrimp", /^Cherry shrimp need \d/],
    ["community", "what wafers for corydoras", /^Feed Sterba's corydoras/],
  ],
  "a follow-up keeps its subject": [
    ["betta", "bettas tail is falling apart > will it grow back", /grow back/],
    ["betta", "betta wont eat his pellets > what else can i give him", /^Feed bettas/],
    ["community", "one of my fish has a swollen belly > should i stop feeding", /^(?!Feed )/],
    ["community", "i want to add plants > are fake ones ok", /soft/],
    ["empty", "what fish should i start with > when can i put them in", /weeks/],
    ["community", "do i need to quarantine new fish > i dont have a second tank", /plastic tub/],
    ["shrimp", "shrimp are not moving > are they dead", /pink or cloudy/],
    ["malawi", "white spots on my cichlid > can i use salt for that", /^Only if/],
    ["community", "platies had babies > what do i feed them", /tiny meals/],
    [
      "community",
      "platies had babies > what do i feed them > will the other fish eat them",
      /eats young/,
    ],
    [
      "betta",
      "betta stopped eating and hides > should i add salt",
      /^(Do not add medicine until|Not as a routine|Only as a short treatment)/,
    ],
  ],
  "copper never goes in with shrimp": [
    ["shrimp", "how do i dose a copper medicine", /^Copper can kill cherry shrimp/],
    ["shrimp", "i put copper medicine in the tank", /copper poisoning\. Act today/],
    ["shrimp", "how much of the medicine do i use", /^Check the label for copper first/],
  ],
  "ammonia or nitrite on record comes first": [
    ["nitrite", "my corys are at the surface", /nitrite|Gasping/],
    ["ammonia", "is 2 ppm bad", /ammonia reading of 2 ppm is dangerous/],
    [
      "ammonia",
      "2 ppm ammonia is that dangerous > what do i do right now",
      /^Change 50% of the water today/,
    ],
    ["nitrite", "can i feed them", /Stop feeding/],
    ["nitrite", "fish are going brown in the gills", /nitrite poisoning/],
    ["ammonia", "when can i add more fish", /^Not yet/],
  ],
  "a filter that is not ready is not called ready": [
    ["cycling", "is my tank ready", /^(?!.*no problems)/],
    ["cycling", "is it done when nitrite is 0", /^(?!Those readings are fine)/],
    ["cycling", "nitrite is off the charts what do i do", /part of cycling/],
    ["cycling", "ammonia is not going down after 2 weeks", /KH, pH and temperature/],
    ["empty", "can i set it up and add fish the same weekend", /^Not yet/],
  ],
  "an illness fits the animal that has it": [
    ["shrimp", "little white dots on my shrimp", /vorticella/],
    ["shrimp", "shrimp are not moving", /^(?!.*CO2)/],
    ["malawi", "cichlid has a swollen belly", /Malawi bloat/],
    ["community", "fish has a white spot on its eye", /cloudy eye/],
    ["community", "gourami has white fluff on his mouth", /columnaris/],
    ["community", "one of my neons lost its stripe", /^Loss of colour/],
    ["goldfish", "why does my goldfish keep going to the top", /^Gasping/],
    ["community", "my corys are at the surface", /normal for them/],
    ["community", "my cardinals look pale in the morning", /^That’s normal/],
  ],
  "equipment that fails is no question about its size": [
    ["community", "filter hardly any flow", /^Weak filter flow/],
    ["community", "heater broke and its 19 degrees", /^Heater not heating/],
    ["community", "my heater light stays on all the time", /thermometer/],
    ["community", "power went out for 5 hours is my filter dead", /rinse the media in tank water/],
    ["community", "we have a power cut", /^Power cut/],
    ["crowded", "can i just get a bigger filter", /swimming space/],
    ["community", "should i buy a new filter", /filter/],
    ["community", "is my filter good enough", /^Yes, the planned filter/],
  ],
  "ordinary beginner questions get an answer, not a guide": [
    ["empty", "i just bought a 60 litre tank what now", /^Cycle the filter first/],
    ["community", "the glass has green spots i cant rub off", /green spot algae/i],
    ["community", "how often should i vacum the sand", /just above the sand/],
    ["malawi", "which plants survive with malawis", /Anubias or Java fern/],
    ["community", "whats the cheapest way to get plants", /fish club/],
  ],
  "goldfish and plecos are kept apart, as the guide says": [
    ["goldfish", "can i put a pleco with goldfish", /should not live with/],
    ["goldfish", "is my goldfish lonely", /another goldfish/],
  ],
  "who eats whom is said first when it is asked": [
    ["community", "do pearl gouramis eat shrimp", /may eat young cherry shrimp\.$/],
  ],
};

describe("everyday questions", () => {
  for (const [family, cases] of Object.entries(FAMILIES))
    describe(family, () => {
      it.each(cases)("in the %s tank: %s", (tank, talk, headline) => {
        expect(heard(tank, talk).headline).toMatch(headline);
      });
    });

  it("asks for a water change before salt, medicine or a filter clean", () => {
    for (const talk of [
      "should i clean the filter",
      "can i add salt",
      "fish has white spots > what medicine do i use",
    ])
      expect(all(heard("ammonia", talk)), talk).toMatch(/Change \d+% of the water today/);
  });

  it("does not call salt a routine for rift lake cichlids", () => {
    const answer = heard("malawi", "do malawi cichlids need salt");
    expect(answer.verdict).not.toBe("yes");
    expect(answer.headline).toMatch(/^No plain salt/);
  });

  it("offers no animals when a word in the question asks for something else", () => {
    for (const question of [
      "what temp for shrimp",
      "what wafers for corydoras",
      "what gravel is best for plants",
      "can i use a small heater",
      "male changed colour",
    ])
      expect(desk.ask(question).preview, question).toBeUndefined();
  });
});
