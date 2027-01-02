import { readKb } from "../data";
import type { Kb } from "../data";
import { defaultDesign } from "../domain/defaults";
import type { TankDesign } from "../domain/types";
import type { Preferences } from "../domain/types";
import { METRIC } from "../domain/units";
import { loadEar } from "./ear";
import type { Ear } from "./ear";
import { answerLocally } from "./engine";
import type { Answer, Turn } from "./types";

/** The day on which every test takes place. */
export const TODAY = new Date("2026-06-15T12:00:00Z");

/** A planted 90 x 45 x 45 cm community tank that has run for months. Fixed here, so that the sample tank is free to change. */
export function communityTank(patch: Partial<TankDesign> = {}): TankDesign {
  const base = defaultDesign();
  return {
    ...base,
    status: "running",
    startedAt: "2026-01-10T00:00:00.000Z",
    tank: { ...base.tank, lengthCm: 90, widthCm: 45, heightCm: 45, waterGapCm: 3, lid: false },
    water: {
      tempC: 25,
      ph: 6.8,
      gh: 6,
      kh: 4,
      tapNitrate: 5,
      tapTreatment: "chlorine",
      source: "estimated",
    },
    substrateId: "ada-aqua-soil-amazonia",
    equipment: {
      filterId: null,
      filterType: "canister",
      turnover: 6,
      filterStrength: "heavy",
      heater: true,
      airStone: false,
      co2: "none",
      lightLevel: "medium",
      lightHours: 8,
    },
    plantLevel: "heavy",
    livestock: [
      { speciesId: "cardinal-tetra", count: 18 },
      { speciesId: "harlequin-rasbora", count: 8 },
      { speciesId: "pearl-gourami", count: 2 },
      { speciesId: "sterbas-corydoras", count: 6 },
      { speciesId: "cherry-shrimp", count: 10 },
    ],
    plants: [
      { plantId: "vallisneria-spiralis", count: 6 },
      { plantId: "rotala-rotundifolia", count: 3 },
      { plantId: "cryptocoryne-wendtii-green", count: 6 },
      { plantId: "anubias-barteri", count: 4 },
      { plantId: "java-fern", count: 4 },
    ],
    goals: { ...base.goals, experience: "some", budgetUsd: 700, monthlyUsd: 25 },
    tests: [],
    tasksDone: {},
    stockingMethod: "bioload",
    ...patch,
  };
}

export interface Desk {
  kb: Kb;
  ask: (question: string, design?: TankDesign, history?: readonly Turn[]) => Answer;
  /** Asks one question after the other and returns the last answer. */
  talk: (questions: readonly string[], design?: TankDesign) => Answer;
}

/** The built-in engine over the real library. It hears questions through the model, or through a stand-in for it. */
export async function openDesk(options: { ear?: Ear; prefs?: Preferences } = {}): Promise<Desk> {
  const { prefs = METRIC } = options;
  const kb = await readKb();
  const ear = options.ear ?? (await loadEar());
  if (!ear) throw new Error("There is no model. Run node scripts/train-ear.ts");
  const ask: Desk["ask"] = (question, design = communityTank(), history = []) =>
    answerLocally(question, design, kb, history, { prefs, now: TODAY, ear });
  const talk: Desk["talk"] = (questions, design = communityTank()) => {
    const history: Turn[] = [];
    for (const question of questions)
      history.push({ question, answer: ask(question, design, history) });
    const last = history.at(-1);
    if (!last) throw new Error("Nothing was asked");
    return last.answer;
  };
  return { kb, ask, talk };
}
