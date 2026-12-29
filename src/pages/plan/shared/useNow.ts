import { useEffect, useState } from "react";
import { dayNumber, untilTomorrow } from "../../../domain/days";

/** The moment that jobs and tests are counted from. It moves on with the calendar day, since a plan can stay open for days. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const check = () => {
      const next = new Date();
      if (dayNumber(next) !== dayNumber(now)) setNow(next);
    };
    // A second into the new day. A computer that slept through midnight catches up when the page is seen again.
    const timer = window.setTimeout(check, untilTomorrow(now) + 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [now]);
  return now;
}
