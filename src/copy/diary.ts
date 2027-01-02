import type { DiaryKind } from "../domain/types";

/** Words for the diary on the plan page. */
export const diaryCopy = {
  headline: "Tank diary",
  empty: "Start your tank diary",
  emptyDetail: "Add a note about a new arrival, a treatment, algae growth or an animal’s death.",
  /** Under the headline, once there is something to read. */
  detail:
    "Entries appear newest first. You’ll see every note and water test, but only the latest entry for each job.",
  /** Also said before the first note, because it decides what people write. */
  private: "Your notes are saved in this browser. Shared links don’t include them.",
  add: "Add a note",

  kinds: {
    note: "Note",
    death: "Death",
    arrival: "Arrival",
    treatment: "Treatment",
    algae: "Algae",
  } satisfies Record<DiaryKind, string>,
  test: "Water test",
  /** Folds away the months before the newest ones. */
  older: (n: number) => (n === 1 ? "Show 1 older entry" : `Show ${n} older entries`),
  edit: (kind: string, day: string) => `Edit entry (${kind.toLowerCase()}, ${day})`,
  remove: (kind: string, day: string) => `Delete entry (${kind.toLowerCase()}, ${day})`,

  form: {
    title: "Add a note",
    edit: "Edit note",
    kind: "Note type",
    date: "Date",
    text: "What happened?",
    placeholder: "For example, green spots appeared on the glass.",
    missing: "Your note is blank. Describe what you saw or did.",
    save: "Save note",
    cancel: "Cancel",
  },
  added: (day: string) => `Note added for ${day}`,
  saved: "Note saved",
  removed: "Note deleted",

  /** A finished job by its id in the schedule. Its title there asks for the work, and may name amounts of today. */
  jobs: {
    "urgent-change": "Water changed after test warning",
    "water-change": "Water changed",
    "test-water": "Nitrate, pH and hardness tested",
    "cycle-test": "Ammonia and nitrite tested",
    "cycle-dose": "Ammonia added for filter bacteria",
    /** After a bad test the same job is to leave the food out. */
    feed: "Feeding plan followed",
    check: "Daily tank check done",
    vacuum: "Tank bottom cleaned",
    glass: "Glass wiped",
    "top-up": "Evaporated water replaced",
    growth: "Plant growth checked",
    fertilise: "Fertiliser added",
    trim: "Plants trimmed",
    "root-tabs": "New root tabs added",
    "co2-check": "CO2 drop checker read",
    "co2-bottle": "CO2 checked and drop checker refreshed",
    "liquid-carbon": "Liquid carbon added",
    filter: "Filter material rinsed",
    equipment: "Equipment checked",
    minerals: "General hardness (GH) tested",
    soil: "Plan made to refresh soil",
    "setup-fill": "Tank set up and filled",
    "setup-run": "Equipment switched on",
    "setup-ammonia": "First ammonia dose added",
    "setup-light": "Light set to six hours",
    "setup-flush": "Large water change done",
  } as Readonly<Record<string, string>>,
  animalsAdded: (group: string) => `Animals added, group ${group}`,
  /** A job that a newer or older version of the app knows. */
  otherJob: "Job done",
};
