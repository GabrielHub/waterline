/** Words of the ask page, the ask box and the quick ask dialog. */
export const ask = {
  box: {
    label: "Your question",
    placeholder: "Ask about your tank",
    /** In the large box, where there is room to say what else it answers. */
    roomy: "Ask about your tank or what you’d like to add",
    followUp: "Ask a follow-up",
    submit: "Ask",
    stop: "Stop",
    /** Only where the optional backend is switched on. Without it nothing is sent. */
    sent: "Waterline’s server sends your question and this tank’s details to Claude, an AI model by Anthropic. Notes on tests and your other tanks stay on this device.",
  },

  quick: {
    title: (tank: string) => `Ask about ${tank}`,
    suggestions: "Suggested questions",
  },

  start: { suggestions: "Questions about your tank" },

  thread: {
    label: "Questions and answers",
    earlier: "Earlier questions",
    showAll: (n: number) => (n === 1 ? "Show 1 earlier question" : `Show ${n} earlier questions`),
    clear: "Clear questions and answers",
    cleared: "Questions and answers cleared",
    working: "Checking your tank and the library",
    writing: "Writing the answer",
    /** Below a complete built-in answer, while Claude is still working on another. */
    waiting: "Waiting for Claude’s answer",
    ready: (headline: string) => `Answer: ${headline}`,
    unanswered: "No answer",
    stopped: "Stopped before the answer was ready.",
    cut: "Stopped early. This answer is incomplete.",
    failed: "The answer did not load. Ask again. Your tank is unchanged.",
    askAgain: "Ask again",
  },

  loading: {
    library: "Loading the library",
    failed: "The library did not load. Check your connection, then try again.",
  },

  answer: {
    choices: "Did you mean…",
    /** The same choice below steps that already help: what it looks like may point to something else. */
    closer: "Does one of these fit better?",
    numbers: "What changes",
    facts: "Key facts",
    about: (animals: string) => `About ${animals}`,
    actions: "What you can do",
    followUps: "Follow-up questions",
  },

  numbers: {
    before: "Before",
    after: "After",
    with: (animals: string) => `With ${animals}`,
    more: (count: number, animals: string) => `${count} more ${animals}`,
    water: "Water volume",
    temperature: "Water temperature",
    shared: {
      tempC: "Temperature for all species",
      ph: "pH for all species",
      gh: "General hardness for all species",
    },
    nitrate: "Estimated weekly nitrate rise",
    monthly: "Estimated monthly running cost",
    ppm: (n: string) => `${n} ppm`,
    any: "No animals or plants",
    noOverlap: "None",
  },

  done: {
    added: (what: string) => `Added ${what}`,
    removed: (what: string) => `Removed ${what}`,
    swapped: (from: string, to: string) => `Swapped ${from} for ${to}`,
    temperature: (to: string) => `Set the temperature to ${to}`,
    substrate: (to: string) => `Changed the substrate to ${to}`,
    equipment: "Changed the equipment",
    lidOn: "Added a lid",
    lidOff: "Removed the lid",
    test: "Saved the water test",
    tapNitrate: "Saved your tap water’s nitrate",
    undo: "Undo",
  },

  basis: {
    title: "How this was worked out",
    tank: (p: {
      name: string;
      time: string;
      size: string;
      water: readonly string[];
      animals: number;
      plants: number;
    }) =>
      `When you asked ${p.time}, your plan for ${p.name} included ${p.size} of water (${p.water.join(", ")}), ${
        p.animals === 1 ? "1 animal" : `${p.animals || "no"} animals`
      } and ${p.plants === 1 ? "1 plant" : `${p.plants || "no"} plants`}.`,
    today: (time: string) => `today at ${time}`,
    on: (date: string) => `on ${date}`,
    water: {
      tested: () => "The pH and hardness come from your water tests.",
      partly: (tested: string, rest: string) =>
        `Your water tests cover ${tested}. Test ${rest} too, because the value here may be an estimate.`,
      unclear: () => "Some of these water values may be estimates. Test your water to check them.",
      estimated: () => "The pH and hardness are estimates. Test your water to check them.",
    },
    local: "Waterline worked out this answer on your device.",
    claude: "Claude wrote this answer using these figures and the library.",
    library: "From the library:",
    thin: "(limited evidence, so check another source)",
    changed: "Your tank has changed since you asked.",
  },

  /** The readings inside a sentence. */
  chemistry: { ph: "pH", gh: "general hardness", kh: "carbonate hardness" },

  tank: {
    now: "Now",
    preview: "With the change",
    view: "Tank view",
    stocked: (percent: string) => `Your estimated stocking level is ${percent}.`,
    stockedAfter: (before: string, after: string) =>
      `Your estimated stocking level would go from ${before} to ${after}.`,
    /** Beside the figure under the drawing. */
    level: "Your estimated stocking level",
    levelAfter: "Estimated stocking level with this change",
    upFrom: (before: string) => `up from ${before}`,
    downFrom: (before: string) => `down from ${before}`,

    used: "Tank details used in answers",
    size: "Tank size",
    sizeValue: ([length, width, height]: readonly string[], water: string) =>
      `${length} long, ${width} front to back, ${height} tall. Holds ${water} of water.`,
    values: "Water",
    waterValue: (values: readonly string[], note: string) => `${values.join(", ")} (${note})`,
    waterNote: {
      tested: () => "pH and hardness tested",
      partly: (tested: string) => `only ${tested} tested`,
      unclear: () => "some may be estimates",
      estimated: () => "pH and hardness estimated",
    },
    animals: "Animals",
    plants: "Plants",
    plantsValue: (n: number) => (n === 0 ? "None" : n === 1 ? "1 plant" : `${n} plants`),
    none: "None",
    editStock: "Change animals and plants",
    editPlan: "Change water and equipment",
  },
} as const;
