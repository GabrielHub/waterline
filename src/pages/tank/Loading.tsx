import clsx from "clsx";
import { useLayoutEffect, useRef, useState } from "react";
import { tank as copy } from "../../copy/tank";
import { useEvening, useLatest } from "../../ui/hooks";
import { everyFrame, isCalm, pull, SPRING } from "../../ui/motion";
import type { Moving } from "../../ui/motion";
import { FloatingTitle } from "../../ui/surface/FloatingTitle";
import { lastLevel, reportLevel } from "../../ui/surface/level";
import { getSea } from "../../ui/surface/sea";
import { disturb, isStirred, resizeSurface, sway } from "../../ui/surface/surface";
import type { LoadingState } from "./progress";
import { useTank } from "./store";

/** The level that covers the window, waves included, px from its top. */
const COVERED = -56;
/** A tank that is ready sooner than this after the page before is under water needs no words. */
const WORDS_MS = 450;
const CLEAR_S = 0.42;
/** Light under a still surface changes slowly. The graphics card has a tank to build meanwhile. */
const AMBIENT_S = 1 / 30;
const DETAIL = 0.75;
/** The clock of the light, as on the other pages, so that it goes on where it was. */
const EPOCH = 40;
/** How near the pointer has to pass to stir the water, in px. */
const TOUCH = 22;

const between = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));

interface FillingProps extends Pick<LoadingState, "share" | "stage"> {
  ready: boolean;
  onClear: () => void;
}

/**
 * The room with the one water surface. On the first page of a visit the water rises as the files arrive, with the share
 * afloat on it. Coming from another page it goes on rising from where it stood until it covers the window, and what is
 * left to wait for is said under water. In the end the water clears, and what is behind it is the tank. With reduced
 * motion the surface stays where it is, and the share floats on it.
 */
function Filling({ ready, share, stage, onClear }: FillingProps) {
  const room = useRef<HTMLDivElement>(null);
  const sea = useRef<HTMLDivElement>(null);
  const plain = useRef<HTMLDivElement>(null);
  const raft = useRef<HTMLDivElement>(null);
  const now = useLatest({ ready, share, evening: useEvening(), onClear });
  /** Where the water of the page before stood, if there was one. */
  const [before] = useState(lastLevel);
  const arriving = before !== null && !isCalm();
  const percent = Math.round(share * 100);
  /** Nothing has arrived while the simulator itself is on its way, and a long "0%" looks broken. */
  const counting = percent > 0;
  const words = (
    <>
      <p className="title text-3xl max-md:text-2xl">{copy.loading.title}</p>
      <p className="mt-2 text-lg">{copy.loading.now[stage]}</p>
    </>
  );

  useLayoutEffect(() => {
    const box = room.current;
    const float = raft.current;
    const plate = plain.current;
    if (!box || !float || !plate) return;
    const calm = isCalm();
    const water = getSea();
    if (water) {
      water.canvas.className = "absolute inset-0 block size-full";
      sea.current?.append(water.canvas);
    }
    let height = box.clientHeight;
    // The figure stays clear of the bars at the top, also while the water swings.
    const highest = () => Math.max(height * 0.33, 270);
    const still = () => between(highest(), before ?? height * 0.5, height * 0.62);
    const from = before === null ? height * 1.08 : between(COVERED, before, height * 1.08);
    const level: Moving = { value: calm ? still() : from, speed: 0 };
    let rising = before !== null && !calm;
    let clear = 0;
    let waited = 1;

    const goal = (): number => {
      if (rising) return COVERED;
      if (calm) return still();
      const low = height * (window.innerWidth < 768 ? 0.62 : 0.78);
      return low + (Math.min(low, highest()) - low) * now.current.share;
    };
    const place = () => {
      float.style.transform = `translateY(${level.value.toFixed(2)}px)`;
      plate.style.transform = `translateY(${Math.max(0, level.value).toFixed(2)}px)`;
    };
    const paint = (time: number) => {
      plate.hidden =
        water?.draw(
          {
            top: -level.value,
            windowWidth: document.documentElement.clientWidth,
            time: EPOCH + (calm ? 0 : time / 1000),
            evening: now.current.evening,
            clear,
          },
          DETAIL,
        ) ?? false;
    };
    const measure = () => {
      height = box.clientHeight;
      resizeSurface(document.documentElement.clientWidth);
      if (calm) level.value = still();
      place();
      paint(performance.now());
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(box);

    let last: PointerEvent | null = null;
    const stir = (event: PointerEvent) => {
      if (last && Math.abs(event.clientY - level.value) < TOUCH) {
        const push = (event.clientY - last.clientY) * 5 + Math.abs(event.clientX - last.clientX);
        disturb(event.clientX, between(-70, push * 0.7, 70), 16);
      }
      last = event;
    };
    window.addEventListener("pointermove", stir, { passive: true });

    if (rising) sway(90);
    let done = false;
    const stop = everyFrame((seconds, time) => {
      if (now.current.ready && !done) {
        done = true;
        // The water goes over what floats on it.
        float.animate({ opacity: [1, 0] }, { duration: calm ? 1 : 200, fill: "forwards" });
        if (calm) {
          box.animate({ opacity: [1, 0] }, { duration: 400, fill: "forwards" }).onfinish = () =>
            now.current.onClear();
          return false;
        }
        if (!rising) sway(90);
        rising = true;
      }
      const to = goal();
      const moving = Math.abs(to - level.value) > 0.3 || Math.abs(level.speed) > 4;
      if (moving) {
        pull(level, to, rising ? SPRING.settle : SPRING.float, seconds);
        reportLevel(level.value);
        place();
      }
      if (done && level.value <= 2) {
        // From here on only the water hides the tank.
        box.style.background = "none";
        plate.style.opacity = String(1 - clear);
        clear = Math.min(1, clear + seconds / CLEAR_S);
      }
      waited += seconds;
      if (moving || clear > 0 || isStirred() || waited >= AMBIENT_S) {
        waited = 0;
        paint(time);
      }
      if (clear < 1) return true;
      reportLevel(null);
      now.current.onClear();
      return false;
    });
    return () => {
      stop();
      sizes.disconnect();
      window.removeEventListener("pointermove", stir);
    };
  }, [now, before]);

  return (
    <div
      ref={room}
      // Above the controls, so that they appear together with the tank.
      className={clsx("air absolute inset-0 z-20 overflow-clip", ready && "pointer-events-none")}
    >
      {/* Only seen where the browser cannot draw the water. */}
      <div ref={plain} className="deep absolute inset-0" aria-hidden />
      <div ref={sea} className="absolute inset-0" aria-hidden />
      <div ref={raft} className="absolute inset-x-0 top-0 h-0">
        <div className="gutter absolute inset-x-0 bottom-0">
          {counting && !ready && !arriving && (
            <FloatingTitle max={236} like={copy.loading.share(100)} spoken={copy.loading.title}>
              {copy.loading.share(percent)}
            </FloatingTitle>
          )}
        </div>
        {!arriving && (
          <div className="deep gutter absolute inset-x-0 top-[80px] bg-transparent! bg-none! max-md:top-[64px]">
            {words}
          </div>
        )}
      </div>
      {arriving && (
        <div
          className={clsx(
            "wl-late deep gutter absolute inset-x-0 top-[26%] bg-transparent! bg-none! transition-opacity duration-200 max-md:top-[22%]",
            ready && "opacity-0",
          )}
          style={{ animationDelay: `${WORDS_MS}ms`, animationDuration: "240ms" }}
        >
          <p
            className={clsx(
              "title mb-4 text-[min(10.5rem,34vw)] leading-none tabular-nums transition-opacity duration-300",
              !counting && "opacity-0",
            )}
          >
            {copy.loading.share(percent)}
          </p>
          {words}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={copy.loading.title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="sr-only"
      />
    </div>
  );
}

/** Stands in front of the tank until its first picture is there. */
export function Loading() {
  const ready = useTank((s) => s.phase === "ready");
  const { share, stage } = useTank((s) => s.loading);
  const [done, setDone] = useState(ready);
  if (done) return null;
  return <Filling ready={ready} share={share} stage={stage} onClear={() => setDone(true)} />;
}
