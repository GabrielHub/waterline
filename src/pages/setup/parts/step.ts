import type { Kb } from "../../../data";
import type { Preferences, TankDesign } from "../../../domain/types";
import type { SetupForm } from "../form";

/** What every question gets. The question itself floats in the surface: see `ASKED` in ../index.tsx. */
export interface StepProps {
  form: SetupForm;
  patch: (patch: Partial<SetupForm>) => void;
  /** The tank as described so far, the one in the drawing. */
  design: TankDesign;
  /** Null while the library loads. Questions work without it, with fewer pictures and figures. */
  kb: Kb | null;
  prefs: Preferences;
}
