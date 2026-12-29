import { method } from "../../../copy/method";
import { useApp, useDesign } from "../../../domain/store";

/** What the page calls the tank in its examples. The sample has a name too, but nobody chose it. */
export function useTankName(): string {
  const { name } = useDesign();
  return useApp((s) => s.hasOwnTank) ? name : method.sampleName;
}
