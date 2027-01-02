import type { Issue } from "../../../domain/types";

/**
 * The problem that has to be named before the level: a tank can be half empty and still too small for the one fish in it.
 * Null when there is none, or when it is the level itself. The issues come worst first.
 */
export function stopAbove([worst]: readonly Issue[]): Issue | null {
  return worst?.severity === "stop" && worst.topic !== "bioload" ? worst : null;
}
