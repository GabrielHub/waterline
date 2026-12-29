import { useEffect, useState } from "react";
import { arriving } from "../../data/settled";

export type Advisor = typeof import("../../advisor");

let here: Advisor | null = null;

export async function loadAdvisor(): Promise<Advisor> {
  here ??= await import("../../advisor");
  return here;
}

/** What answers the questions, or null until it is here. It is most of the code of this page, and the box can do without. */
export function useAdvisor(): Advisor | null {
  const [advisor, setAdvisor] = useState(here);
  useEffect(() => {
    if (advisor) return;
    arriving(loadAdvisor()).then(setAdvisor, (error: unknown) =>
      // A page without its code is an error of the page, whichever part of the code it is.
      setAdvisor(() => {
        throw error;
      }),
    );
  }, [advisor]);
  return advisor;
}
