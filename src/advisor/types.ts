import type { KbKind, Source, Species } from "../data/schema";
import type { StockingBand } from "../domain/stocking";
import type { TestValues } from "../domain/readings";
import type { EquipmentSpec, Livestock, Preferences, Severity } from "../domain/types";

export type LibraryKind = Exclude<KbKind, "parameters">;
export type AnswerVerdict = "yes" | "maybe" | "no" | "info";

/** One change to the design. `applyAction` turns it into a patch for the store. */
export type DesignChange =
  | { type: "add-species"; speciesId: string; count: number; variety?: string }
  /** Takes this many away. The row goes when none are left. */
  | { type: "remove-species"; speciesId: string; count: number }
  /** Takes all of `from` out and puts `count` of `to` in. */
  | { type: "swap-species"; from: string; to: string; count: number }
  | { type: "add-plant"; plantId: string; count: number }
  | { type: "remove-plant"; plantId: string; count: number }
  | { type: "set-temperature"; tempC: number }
  /** `asset` is the floor of the 3D view that looks most like the material. */
  | { type: "set-substrate"; materialId: string; asset: string }
  | { type: "set-equipment"; patch: Partial<EquipmentSpec> }
  | { type: "set-lid"; lid: boolean }
  | { type: "record-test"; test: TestValues }
  /** What the tap water brings in, which water changes cannot get below. */
  | { type: "set-tap-nitrate"; ppm: number };

/** Things to do or look at that do not change the design. */
export type Suggestion =
  /** A job for the keeper. The plan page shows it in the schedule. */
  | { type: "water-change"; percent: number; litres: number }
  | { type: "open"; kind: LibraryKind; id: string }
  | {
      type: "open-page";
      page: "setup" | "stock" | "plan" | "tools" | "library";
      /** The section to go to on it. */ hash?: string;
    };

/** The label names what happens when the button is pressed. */
export type AdvisorAction = { label: string } & (DesignChange | Suggestion);

export type { TestValues };

export interface Reason {
  /** The point itself, enough for someone who only skims. */
  text: string;
  /** How or why, set in quieter type after it. */
  detail?: string;
  /** Set on problems. Plain facts and good news have none. */
  severity?: Severity;
}

/** Part of an answer under a heading of its own. */
export interface Section {
  title: string;
  points: Reason[];
  /** The points are steps to take in this order. */
  numbered?: boolean;
}

export interface Fact {
  label: string;
  value: string;
}

/** A knowledge base record the answer rests on, with the references behind it. */
export interface AnswerSource {
  kind: LibraryKind;
  id: string;
  title: string;
  confidence?: Species["confidence"];
  links: Source[];
}

/** One of the likely readings of a question that could mean several things. */
export interface Choice {
  label: string;
  /** Ask this to choose it. */
  question: string;
}

/** What an answer was about, kept so that "what about 4 instead" can refer back to it. */
export interface Topic {
  intent: Intent;
  animals: { id: string; count: number | null }[];
  plants: { id: string; count: number | null }[];
  materials: string[];
  problems: string[];
  /** Things with a brand, for "is it safe with shrimp". */
  products?: string[];
  /** A plain question that asks the same thing again, for subjects that are not in the lists above. */
  question: string;
  /** What the question meant, as an id in meanings.ts. Answers from before there was an ear have none. */
  meaning?: string;
}

export interface Answer {
  verdict: AnswerVerdict;
  /** How urgent it is, for answers that report a problem and are neither a yes nor a no. */
  severity?: Severity;
  /** The answer in one sentence. */
  headline: string;
  /** What to do, in order, straight under the headline. */
  steps?: Reason[];
  /** Why, most important first. */
  reasons: Reason[];
  /** What can wait until after the steps, the reasons and the buttons: likely causes, when to see a vet. */
  sections?: Section[];
  actions: AdvisorAction[];
  facts: Fact[];
  sources: AnswerSource[];
  /** Questions that make sense next. */
  followUps: string[];
  /** Stocking level in percent, when the answer changes it or is about it. */
  stocking?: { before: number; after: number; band: StockingBand };
  /** Animals under discussion, for the outline in the cutaway. */
  preview?: Livestock;
  /** Set when the question could mean several things. */
  choices?: Choice[];
  topic: Topic;
  /** Who wrote it. Both work from the same numbers and the same library. */
  by: "local" | "claude";
}

/** An earlier exchange, oldest first. */
export interface Turn {
  question: string;
  answer: Answer;
}

export interface AskOptions {
  /** Units for the amounts in the text. Defaults to the saved preferences. */
  prefs?: Preferences;
  /** Called with a growing answer while Claude writes. Never called by the local engine. */
  onProgress?: (partial: Answer) => void;
  signal?: AbortSignal;
  /** The tank is the example the app starts with, so there is no work to do on it. */
  sample?: boolean;
  /** Use only the built-in engine, whatever is configured. */
  localOnly?: boolean;
}

export type Intent =
  | "help"
  | "add"
  | "how-many"
  | "together"
  | "suggest"
  | "suggest-plants"
  | "remove"
  | "swap"
  | "plant"
  | "material"
  | "substrate"
  | "light"
  | "co2"
  | "filter"
  | "heater"
  | "lid"
  | "temperature"
  | "reading"
  | "parameter"
  | "health"
  | "algae"
  | "cycle"
  | "water-change"
  | "cost"
  | "feeding"
  | "care"
  | "compare"
  | "define"
  | "status"
  | "tasks"
  | "tank"
  | "marine"
  | "medicine"
  | "legal"
  | "air"
  | "why"
  | "product"
  | "general";
