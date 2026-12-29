import type { TankDesign } from "../../domain/types";
import { meaningOf } from "../meanings";

export interface Around {
  status?: TankDesign["status"];
  /** The last test shows ammonia or nitrite. */
  toxic?: boolean;
  /** The meaning of the question before this one. */
  after?: string;
}

/** What is known besides the words of the question, as features of the model. */
export function aroundIn({ status, toxic, after }: Around): string[] {
  const before = after === undefined ? undefined : meaningOf(after);
  return [
    ...(status ? [`state:${status}`] : []),
    ...(toxic ? ["state:toxic"] : []),
    ...(before ? [`after:${before.id}`, `after-group:${before.group}`] : []),
  ];
}
