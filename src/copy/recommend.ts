/** Words for the tanks that setup suggests: src/domain/recommend.ts. */
export const RECOMMEND_COPY = {
  titles: {
    layers: (star: string, school: string) => `${star} above ${school}`,
    layersPlain: (a: string, b: string) => `${a} and ${b}`,
    shoal: (animals: string) => `A large shoal of ${animals}`,
    shoalSmall: (animals: string) => `A shoal of ${animals}`,
    character: (star: string) => `${star} with calm company`,
    guest: (star: string, company: string) => `${star} with ${company}`,
    micro: (animals: string) => `Tiny ${animals}`,
    inverts: (animals: string) => `A quiet tank for ${animals}`,
    rift: (animals: string) => `A rocky shore for ${animals}`,
    lively: (animals: string) => `Lively ${animals}`,
    solo: (animals: string) => `A tank for ${animals}`,
  },
  summaries: {
    layers: "You can watch fish at different depths, from the surface to the bottom of your tank.",
    /** No species near the surface, or none near the bottom. */
    layersPart: "You can watch fish at more than one depth of your tank.",
    shoal:
      "One species in a large group. Shoaling fish tend to feel safer and hide less with plenty of company.",
    shoalSmall: "Shoaling fish swim together in the open. They tend to feel safer in company.",
    character: "One fish stands out for its personality. Calm tank mates help it feel secure.",
    characterGroup:
      "A few fish stand out for their personality. Calm tank mates help them feel secure.",
    micro: "Tiny animals make a small tank look larger.",
    inverts: "This is the quietest option. The shrimp graze slowly throughout the day.",
    rift: "Colourful cichlids swim among bare rocks. They prefer hard water and leave little room for plants.",
    lively: "These strong swimmers stay on the move. Watch them swim the length of your tank.",
    solo: "Your tank is set up to meet the needs of one species.",
    soloCompany: "Your tank is set up around one species. The other animals fit in with it.",
  },
  reasons: {
    walstad:
      "The Walstad method uses soil under sand to feed roots. Fast-growing plants take up ammonium from waste. Plant densely from the start and keep the filter running.",
    mustHave: (animals: string) => `Your plan includes the ${animals} you chose.`,
    waterFits: (water: string, measured: boolean) =>
      measured
        ? `The tap water you measured (${water}) suits all these animals.`
        : `Your estimated tap water (${water}) suits all these animals. Test it before you buy any.`,
    waterClose: (water: string, measured: boolean) =>
      measured
        ? `The tap water you measured (${water}) is close to what these animals need.`
        : `Your estimated tap water (${water}) is close to what these animals need. Test it before you buy any.`,
    levels: (parts: string) => `You’ll usually see ${parts}.`,
    level: { bottom: "at the bottom", mid: "in the middle", top: "near the surface" },
    calm: "All these fish swim at a gentle pace.",
    lively: "The plan includes fish that stay active for most of the day.",
    margin: (percent: number) =>
      `The estimated stocking level is ${percent}%. That leaves some margin, but regular water changes still matter.`,
    unheated: (temp: string) => `It needs no heater in a room that stays at ${temp} or warmer.`,
    easy: "Every animal here is easy to keep.",
    lowEffort: "These plants need little trimming and grow without injected CO2.",
    noGas: "These plants grow without injected CO2. The fast growers need regular trimming.",
    price: (total: string, limit: string) =>
      `The estimated setup cost of ${total} is within your ${limit} budget.`,
  },
  cautions: {
    cap: (animals: string) =>
      `${animals} are left out because they dig through the sand and expose the soil.`,
    /** `reason` names the minimum that is not met, from src/copy/stocking.ts. */
    tooSmall: (reason: string) => `${reason} The plan leaves them out.`,
    /** The space has room for a larger tank, and one of the wishes would fit in it. */
    sizeBudget: "A larger tank fits your space, but it costs more than this plan’s budget.",
    sizeWeight:
      "A larger tank fits your space, but the furniture cannot carry it. A proper tank stand can.",
    clash: (animals: string, others: string) =>
      `${animals} are left out because they cannot share your tank with ${others}.`,
    oneGroup: (animals: string, others: string) =>
      `${animals} are left out. Your tank is small for them and for ${others}, and has room for one group.`,
    /** `have` is the span the plan aims for, or null without a heater. */
    wrongWarmth: (animals: string, need: string, have: string | null) =>
      have
        ? `${animals} are left out. They need ${need} and your plan aims for ${have}.`
        : `${animals} are left out. They need ${need}, which takes a heater in most rooms.`,
    wrongWater: (animals: string, need: string, have: string, measured: boolean) =>
      `${animals} are left out. They need ${need}, and your tap water has ${measured ? "" : "about "}${have}.`,
    /** Nobody should drive to the nearest shop for these. */
    order: (animals: string) => `You may have to order the ${animals}.`,
    specialist: (animals: string) =>
      `Look for the ${animals} in an aquarium shop. Large pet shops seldom have them.`,
    difficult: (animals: string) =>
      `${animals} are difficult to keep. Read about their care before you buy any.`,
    /** Animals that suit the tank, but that no complete plan can be made around. */
    noPlan: (animals: string) =>
      `${animals} are left out because no complete plan works with them in your tank.`,
    noPlanTogether: (animals: string) =>
      `${animals} are left out because no complete plan works with all your choices together.`,
    /** Shrimp were asked for. */
    shrimpUnsuited:
      "This plan has no shrimp. None in the library suit the water, temperature or size of your tank.",
    shrimpEaten: "This plan has no shrimp because its other animals may eat them.",
    shrimpNoRoom: "This plan has no shrimp because its other animals take up the room.",
    unknown: (name: string) => `${name} is not in the library yet, so the plan leaves it out.`,
    overBudget: (total: string, limit: string) =>
      `The estimated setup cost of ${total} is over your ${limit} budget.`,
    overMonthly: (total: string, limit: string) =>
      `The estimated running cost of ${total} a month is over your ${limit} limit.`,
    /** Animals that go in months after the filter is ready, and how it reads when nothing goes in before them. */
    oldTank: (animals: string, day: number, one = false) =>
      `Wait until around day ${day} to add the ${animals}. ${one ? "It needs" : "They need"} an older tank.`,
    oldTankFirst: (animals: string, day: number, one = false) =>
      `You can add your first animals around day ${day}. The ${animals} ${one ? "needs" : "need"} an older tank.`,
    /** Plants were left out to stay closer to the budget. */
    fewerPlants: (count: number) =>
      `To save money, the plan starts with ${count === 1 ? "1 plant" : `${count} plants`}. You can add more at any time.`,
    dimmer: "A basic light keeps costs down. These plants grow in low light.",
    overTime: (minutes: number, goal: number) =>
      `Caring for your tank takes about ${minutes} minutes a week. You planned for ${goal}.`,
  },
} as const;
