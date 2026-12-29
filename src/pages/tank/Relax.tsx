import clsx from "clsx";
import { Clapperboard, Lightbulb, Music, Timer, Volume2, VolumeX } from "lucide-react";
import { useEffect, useState } from "react";
import { tank as copy } from "../../copy/tank";
import { IconButton, Popover, Segmented, Slider, useUi } from "../../ui";
import { toggleDrift, toggleLamp, toggleSound } from "./actions";
import { Panel } from "./Panel";
import { startSleepTimer, useTank, useTankPrefs } from "./store";

/** Same rhythm as the "Show controls" button of the shell. */
const REVEAL_MS = 2600;
const MINUTE_MS = 60_000;
/** The light goes first, then the picture. */
const FADE_MS = 9000;
const TIMES = ["0", "15", "30", "60", "90"] as const;

const words = copy.relax;
const WAKING = ["pointermove", "pointerdown", "keydown"] as const;

/** True for a moment after every movement or key press. */
function useAwake(): boolean {
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    let timer = window.setTimeout(() => setAwake(false), REVEAL_MS);
    const wake = () => {
      setAwake(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setAwake(false), REVEAL_MS);
    };
    for (const name of WAKING) window.addEventListener(name, wake);
    return () => {
      window.clearTimeout(timer);
      for (const name of WAKING) window.removeEventListener(name, wake);
    };
  }, []);
  return awake;
}

/** Turns the light and the sound off, and stops drawing once the screen is dark. */
export function Asleep() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const { sim, lampOn } = useTank.getState();
    sim?.setLamp(false);
    const frame = requestAnimationFrame(() => setDark(true));
    const pause = window.setTimeout(() => sim?.setPaused(true), FADE_MS);
    const wake = () => useTank.setState({ asleep: false });
    // A mouse on a desk trembles, so the first moments do not count.
    const listen = window.setTimeout(() => {
      for (const name of WAKING) window.addEventListener(name, wake);
    }, 1500);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(pause);
      window.clearTimeout(listen);
      for (const name of WAKING) window.removeEventListener(name, wake);
      sim?.setPaused(false);
      sim?.setLamp(lampOn);
    };
  }, []);

  return (
    <div
      className={clsx(
        "fixed inset-0 z-50 cursor-none bg-[#020607] transition-opacity ease-in-out",
        dark ? "opacity-100" : "opacity-0",
      )}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      <p className="sr-only" role="status">
        {words.asleep}
      </p>
    </div>
  );
}

const minutesLeft = (end: number) => Math.max(0, Math.ceil((end - Date.now()) / MINUTE_MS));

function SleepTimer() {
  const timer = useTank((s) => s.sleepTimer);
  const [left, setLeft] = useState(() => (timer ? minutesLeft(timer.end) : 0));

  useEffect(() => {
    if (!timer) return;
    const tick = () => setLeft(minutesLeft(timer.end));
    tick();
    const clock = window.setInterval(tick, 5000);
    return () => window.clearInterval(clock);
  }, [timer]);

  const running = timer !== null;
  return (
    <>
      {running && <span className="px-2 text-sm font-medium">{words.left(left)}</span>}
      <Popover
        label={words.timer}
        placement="top-end"
        className="-translate-y-2.5 p-5"
        trigger={(props) => (
          <IconButton
            icon={Timer}
            label={words.timer}
            pressed={running}
            tooltip={false}
            title={words.timer}
            {...props}
          />
        )}
      >
        {() => (
          <>
            <Segmented
              label={words.timer}
              showLabel
              options={TIMES.map((value) => ({
                value,
                label: value === "0" ? words.timerOff : words.minutes(Number(value)),
              }))}
              value={TIMES.find((value) => Number(value) === timer?.minutes) ?? "0"}
              onChange={(value) => startSleepTimer(Number(value))}
              size="sm"
            />
            <p className="mt-3 text-sm text-silt">{words.timerNote}</p>
          </>
        )}
      </Popover>
    </>
  );
}

/** What is left while every control is hidden: a small bar that comes back when the pointer moves. */
export function Relax() {
  const awake = useAwake();
  const [busy, setBusy] = useState(false);
  const asleep = useTank((s) => s.asleep);
  const drifting = useTank((s) => s.camera === "drift");
  const lampOn = useTank((s) => s.lampOn);
  const { sound, volume, setVolume } = useUi();
  const music = useTankPrefs((s) => s.music);
  const shown = awake || busy;

  return (
    <>
      <div
        onPointerEnter={() => setBusy(true)}
        onPointerLeave={() => setBusy(false)}
        onFocus={(event) => setBusy(event.target.matches(":focus-visible"))}
        onBlur={() => setBusy(false)}
        className={clsx(
          "absolute inset-x-0 bottom-0 z-10 flex justify-center p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] transition-opacity duration-500",
          shown ? "opacity-100" : "opacity-0",
        )}
      >
        <Panel
          role="toolbar"
          aria-label={words.label}
          className={clsx(
            "flex max-w-full items-center gap-1 p-1.5 transition-[pointer-events] duration-500 transition-discrete scheme-dark",
            // The tap that brings the bar back must not press a button too, so it reacts halfway through the fade.
            !shown && "pointer-events-none!",
          )}
        >
          <IconButton
            icon={sound ? Volume2 : VolumeX}
            label={words.sound}
            tooltip="top-start"
            pressed={sound}
            onClick={toggleSound}
          />
          {sound && (
            <>
              <Slider
                label={words.volume}
                hideLabel
                value={volume}
                min={0}
                max={1}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={setVolume}
                className="w-28 px-2"
              />
              <IconButton
                icon={Music}
                label={words.music}
                tooltip="top-start"
                pressed={music}
                onClick={() => useTankPrefs.setState({ music: !music })}
              />
            </>
          )}
          <IconButton
            icon={Clapperboard}
            label={words.drift}
            tooltip="top-start"
            pressed={drifting}
            onClick={toggleDrift}
          />
          <IconButton
            icon={Lightbulb}
            label={words.lamp}
            tooltip="top-start"
            pressed={lampOn}
            onClick={toggleLamp}
          />
          <SleepTimer />
        </Panel>
      </div>
      {!shown && !asleep && (
        // Only hides the pointer: everything else goes through to the tank.
        <style>{"canvas { cursor: none !important; }"}</style>
      )}
    </>
  );
}
