import { inSentence, names } from "./names";

const ENGRAVING = "Engraving";

/** Words used by the shell and shared components. Page copy lives in its own file. */
export const common = {
  brand: "Waterline",
  skipLink: "Skip to content",

  nav: {
    label: "Main",
    tank: "Tank",
    stock: "Stock",
    plan: "Plan",
    ask: "Ask",
    library: "Library",
    tools: "Tools",
  },

  pages: {
    setup: { title: "Set up your tank" },
    stock: { title: "Stock" },
    plan: { title: "Plan" },
    ask: { title: "Ask" },
    tools: { title: "Tools" },
    method: { title: "How Waterline works" },
    shared: { title: "Shared tank" },
  },

  /** While a page waits for the library, and when that does not arrive. */
  library: {
    loading: "Opening the library",
    failed: {
      title: "The library did not load",
      body: "Check your internet connection and try again. Your tanks are unchanged.",
    },
    retry: "Try again",
  },

  shell: {
    loading: "Loading the page",
    showControls: "Show controls",
    setUp: "Set up your tank",
    /** For a narrow bar with large text. */
    setUpShort: "Set up",
    footerMethod: "How Waterline works",
    footerStorage: "Your tanks are saved in this browser on this device.",
    /** Follows it where the optional backend is switched on. */
    footerSent: "Asking a question sends it to Claude with your tank’s details.",
  },

  tanks: {
    switcher: (name: string) => `Open tank menu for ${name}`,
    heading: "Your tanks",
    rename: "Rename",
    duplicate: "Duplicate",
    remove: "Delete",
    create: "Set up a new tank",
    /** Heads what can be done with the open tank. */
    open: "This tank",
    share: "Share",
    print: "Print plan",
    saveFile: "Download tank file",
    openFile: "Open tank file",
    fileSaved: (file: string) => `Started downloading ${file}`,
    fileOpened: (name: string) => `Added new tank “${name}”`,
    fileBad: "Invalid file. Choose another Waterline tank file.",
    fileUnreadable: "Couldn’t read this file. Select it again.",
    renameTitle: "Rename tank",
    nameLabel: "Tank name",
    nameMissing: "Enter a tank name.",
    save: "Save name",
    cancel: "Cancel",
    copyOf: (name: string) => `Copy of ${name}`,
    removeTitle: (name: string) => `Delete ${name}?`,
    removeBody:
      "Deleting this tank also removes its plan, water tests, diary and decorations from this browser. You cannot undo this.",
    removeConfirm: "Delete tank",
    removeCancel: "Keep tank",
    renamed: (name: string) => `Renamed to ${name}`,
    duplicated: (name: string) => `Created ${name}`,
    removed: (name: string) => `Deleted ${name}`,
  },

  settings: {
    title: "Settings",
    volume: "Volume",
    litres: "Litres",
    gallons: "US gallons",
    length: "Length",
    centimetres: "Centimetres",
    inches: "Inches",
    temperature: "Temperature",
    celsius: "Celsius",
    fahrenheit: "Fahrenheit",
    theme: "Theme",
    themeSystem: "Match device",
    themeLight: "Light",
    themeDark: "Dark",
    sound: "Tank sounds",
    soundVolume: "Sound volume",
    quality: "3D detail",
    qualityHint: "Reduce 3D detail if movement looks jerky or your device gets warm.",
    qualityOptions: {
      auto: "Automatic",
      low: "Low",
      medium: "Medium",
      high: "High",
      ultra: "Highest",
    },
  },

  errors: {
    pageTitle: "This page stopped working",
    pageBody: "Reload the page. Your saved tanks are unchanged.",
    loadTitle: "This page did not load",
    loadBody:
      "Check your internet connection, then reload the page. Your saved tanks are unchanged.",
    reload: "Reload page",
    home: "Go to your tank",
    details: "Technical details",
    notFoundTitle: "Page not found",
    notFoundBody: "The link may be out of date. Check the address or go to your tank.",
  },

  field: {
    optional: "optional",
    between: (low: string, high: string) => `Enter a number from ${low} to ${high}.`,
    atLeast: (low: string) => `Enter ${low} or more.`,
    atMost: (high: string) => `Enter ${high} or less.`,
    notANumber: "Enter a number.",
  },

  stepper: {
    less: (what: string) => `Subtract one (${what})`,
    more: (what: string) => `Add one (${what})`,
    count: (what: string) => `Count (${what})`,
  },

  combobox: {
    searching: "Searching the library",
    empty: (query: string) => `No results for “${query}”. Check the spelling or try another name.`,
    failed: "Search failed. Try again.",
    results: (n: number) => (n === 1 ? "1 result" : `${n} results`),
    clear: "Clear search",
  },

  /** The browser refuses to store anything, because its storage is full or blocked. */
  unsaved: {
    text: "Your changes aren’t being saved. Browser storage is full or blocked.",
    keep: "Download your tank before you close this tab.",
    download: "Download tank",
  },

  /** A list and the sentence that narrows it. */
  filters: {
    label: "What the list shows",
    title: "Narrow the list",
    open: "Narrow the list",
    openOn: (n: number) => `Narrow the list (${n})`,
    clear: "Clear filters",
    change: (what: string, now: string) => `Change ${what.toLowerCase()}, now ${inSentence(now)}`,
  },

  dismiss: { close: "Close", toast: "Dismiss message" },
  undo: "Undo",
  undone: "Last change undone",

  verdict: { yes: "Yes", maybe: "Check first", no: "No", info: "Information" },

  issues: {
    severity: { stop: "Problem", warn: "Caution", note: "Note" },
    fix: "What to do",
    none: "No problems found.",
  },

  sources: {
    summary: (n: number) => (n === 1 ? "1 source" : `${n} sources`),
    confidence: {
      high: "Well documented.",
      medium: "Mostly well documented, but some details are uncertain.",
      low: "Evidence is limited. Check another source before you act.",
    },
    newTab: "opens in a new tab",
  },

  meter: { reading: (value: string, band: string) => `${value}, ${band}` },

  rangeBar: {
    shared: (range: string) => `${range} suits all listed species`,
    none: "No single value suits all listed species",
    now: (value: string) => `Your tank: ${value}`,
    row: (name: string, range: string) => `${name}: ${range}`,
  },

  chart: {
    table: "Show values in a table",
    keyboard: "Use the left and right arrow keys to move between points.",
    empty: "Add water test results or view a forecast to see changes over time.",
  },

  figure: {
    /** Below or beside a picture: whose it is when it is not the animal's or the plant's own. */
    note: (kind: "own" | "relative" | "engraving", shows: string | null) =>
      kind === "own" ? null : kind === "relative" ? `Picture: ${shows}` : ENGRAVING,
    engraving: ENGRAVING,
  },

  cutaway: {
    label: (name: string) => `${name}, drawn to scale`,
    size: (length: string, width: string, height: string) =>
      `The tank is ${length} long, ${width} from front to back and ${height} tall.`,
    water: (depth: string) => `The water is ${depth} deep.`,
    bare: "The bottom of the tank is bare.",
    substrate: (front: string, back: string) =>
      `The substrate is the material on the bottom of the tank. It is ${front === back ? `${front} deep` : `${front} deep at the front and ${back} at the back`}.`,
    animalsIntro: "Animals at adult size:",
    consideredIntro: "Not in the tank yet:",
    animal: (name: string, count: number, size: string, where: string) =>
      count === 1
        ? `${name}, ${size} long, ${where}.`
        : `${name}, ${count} in total, each ${size} long, ${where}.`,
    levels: names.zonesNow,
    pick: (name: string, count: number) => `${name}, ${count}`,
    considering: (name: string, count: number) => `${name}, ${count}, not added yet`,
    empty: "Add animals to see them here at adult size.",
    /** `count` above 1 goes with a plural name. "Common, comet and shubunkin goldfish" is several animals already. */
    tooSmall: (name: string, needs: string, count = 1) =>
      `${name} ${count > 1 || / and .*goldfish$/i.test(name) ? "need" : "needs"} ${needs}.`,
    tooSmallLead: "A red outline marks an animal that needs a larger tank.",
    needsVolume: (volume: string) => `at least ${volume}`,
    needsLength: (length: string) => `a tank at least ${length} long`,
    and: "and",
    capped: (shown: number, total: number) => `Showing ${shown} of ${total} animals.`,
  },
} as const;
