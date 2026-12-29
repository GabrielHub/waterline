import type { Kb } from "../../../data";
import { forecast } from "../../../domain/chemistry";
import type { ChemistryPoint } from "../../../domain/chemistry";
import type { Preferences, TankDesign } from "../../../domain/types";
import { unitLabel } from "../../../domain/units";
import { method } from "../../../copy/method";

type ParameterId = keyof typeof method.forecast.numbers;

/** Records the forecast reads its constants from. The test checks each of them against the model. */
export const FORECAST_PARAMETERS = Object.keys(method.forecast.numbers) as ParameterId[];

const percent = (fraction: number): number => fraction * 100;
/** The model multiplies by this factor for each degree Celsius. People read "9.8% faster" more easily than "1.098". */
const gain = (factor: number, prefs: Preferences): number =>
  percent(factor ** (prefs.temp === "F" ? 1 / 1.8 : 1) - 1);

/** How a stored number becomes the one shown, where the two differ. */
const SHOWN_AS: Partial<Record<ParameterId, (value: number, prefs: Preferences) => number>> = {
  "dry-feed-protein-fraction": percent,
  "aob-temperature-theta": gain,
  "nob-temperature-theta": gain,
};

export interface ForecastNumber {
  id: ParameterId;
  label: string;
  unit: string;
  value: number;
  low: number;
  high: number;
}

export const forecastNumbers = (kb: Kb, prefs: Preferences): ForecastNumber[] =>
  FORECAST_PARAMETERS.flatMap((id) => {
    const parameter = kb.parametersById.get(id);
    if (!parameter) return [];
    const { label, unit } = method.forecast.numbers[id];
    const shown = (value: number): number => SHOWN_AS[id]?.(value, prefs) ?? value;
    return {
      id,
      label,
      unit: typeof unit === "string" ? unit : unit(unitLabel("temp", prefs)),
      value: shown(parameter.value),
      low: shown(parameter.low),
      high: shown(parameter.high),
    };
  });

/** Eight weeks, the longest start the page speaks of. */
const START_DAYS = 56;

/** The user's tank as if its filter were started today, without earlier tests to correct the run. */
export const freshStart = (design: TankDesign, kb: Kb): ChemistryPoint[] =>
  forecast({ ...design, status: "planning", startedAt: null, tests: [] }, kb, {
    days: START_DAYS,
    method: "fishless",
  });
