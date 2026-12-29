import { useEffect } from "react";
import { hideAll } from "./actions";
import { sleepStep, useTank } from "./store";

/** Runs while the controls are shown too, and puts the tank to sleep. */
export function useSleepTimer(): void {
  const timer = useTank((s) => s.sleepTimer);
  useEffect(() => {
    if (!timer) return;
    const tick = () => {
      const step = sleepStep(timer.end, Date.now(), useTank.getState().decorating);
      if (step === "wait") return;
      useTank.setState({ sleepTimer: null });
      if (step === "over") return;
      hideAll();
      useTank.setState({ asleep: true });
    };
    tick();
    const clock = window.setInterval(tick, 5000);
    return () => window.clearInterval(clock);
  }, [timer]);
}
