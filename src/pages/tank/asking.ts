import { ask } from "../../advisor";
import type { Kb } from "../../data";
import type { TankDesign } from "../../domain/types";
import { askAbout } from "../ask/history";
import { useTank } from "./store";

/** Asks without leaving the tank. The answer opens in the sheet and is filed on the Ask page as well. */
export function askHere(design: TankDesign, question: string, kb: Kb): void {
  useTank.setState({ asked: askAbout(design, question, kb, ask), panel: "ask", picked: null });
}
