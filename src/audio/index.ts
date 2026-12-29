import type { SceneSpec } from "../domain/types";
import { clamp01 } from "./dsp/math";
import { createSynthNode } from "./node";
import type { AmbienceLevels, Blow, OneShot, Param, SynthMessage } from "./protocol";
import { roomTone } from "./rooms";

export type { AmbienceLevels, Blow } from "./protocol";

export interface Ambience {
  /**
   * Fades the sound in. Browsers only allow sound after a click, tap or key press, so an earlier call
   * waits for one. Resolves true once sound is playing, or false if it was stopped first or cannot play here.
   */
  start(): Promise<boolean>;
  /** Fades out, then puts the audio thread to sleep. */
  stop(): void;
  /** Accepts the simulator's "ambience" event as it is. Changes glide, so it may be called every frame. */
  set(levels: Partial<AmbienceLevels>): void;
  /** 0 silent .. 1 full. Follows the ear: 0.5 sounds about half as loud. */
  setVolume(volume: number): void;
  /** Changes the room around the tank. The old room melts into the new one. */
  setRoom(roomId: string, time?: SceneSpec["time"]): void;
  /** Slow, quiet music for relax mode. */
  setPad(on: boolean): void;
  /** A drop falls into the water. One-shots are ignored while the sound is off. */
  drop(): void;
  /** Food lands and the fish come up for it. */
  feed(): void;
  /** A fingertip taps the glass. */
  glassTap(): void;
  /** Something goes into the water, from a shrimp to a boulder. */
  splash(blow: Blow): void;
  /** Something lands on the bed. */
  thud(blow: Blow): void;
  /** Stops at once and releases the audio device. A later start() begins afresh. */
  dispose(): void;
}

interface Engine {
  ctx: AudioContext;
  master: GainNode;
  /** Null until the worklet has loaded. */
  synth: AudioWorkletNode | null;
}

/** Fixed, so the cost and the sound do not depend on the sound card. */
const SAMPLE_RATE = 48000;
const FADE_IN = 2.6;
const FADE_OUT = 1.2;
const VOLUME_GLIDE = 0.25;
const DEFAULT_VOLUME = 0.7;
const MAX_CRASHES = 3;
/** Different browsers count different events as permission to play sound. */
const GESTURES = ["pointerdown", "pointerup", "touchend", "keydown"] as const;
const TANK_LEVELS = ["surface", "bubbles", "underwater"] as const;

export function createAmbience(): Ambience {
  const levels: Record<Param, number> = { surface: 0.4, bubbles: 0, underwater: 0, pad: 0 };
  let tone = roomTone("", "day");
  let volume = DEFAULT_VOLUME;
  let wanted = false;
  let engine: Engine | null = null;
  let crashes = 0;
  let sleep: ReturnType<typeof setTimeout> | undefined;
  let gestures: AbortController | null = null;
  let waiting: ((playing: boolean) => void)[] = [];

  const onVisible = () => {
    if (document.visibilityState === "visible" && engine?.ctx.state !== "running") wake();
  };

  const settle = (playing: boolean) => {
    for (const resolve of waiting) resolve(playing);
    waiting = [];
  };

  const ramp = ({ ctx, master }: Engine, to: number, seconds: number) => {
    master.gain.cancelScheduledValues(ctx.currentTime);
    // Reaches 98 percent of the way in the given time.
    master.gain.setTargetAtTime(to, ctx.currentTime, seconds / 4);
  };

  const stopWaitingForGesture = () => {
    gestures?.abort();
    gestures = null;
  };

  const waitForGesture = () => {
    if (gestures) return;
    gestures = new AbortController();
    for (const type of GESTURES)
      document.addEventListener(type, wake, {
        signal: gestures.signal,
        capture: true,
        passive: true,
      });
  };

  const close = () => {
    const closing = engine;
    engine = null;
    if (closing && closing.ctx.state !== "closed") void closing.ctx.close();
  };

  const halt = () => {
    wanted = false;
    clearTimeout(sleep);
    stopWaitingForGesture();
    document.removeEventListener("visibilitychange", onVisible);
    settle(false);
  };

  const giveUp = () => {
    halt();
    close();
  };

  const send = (message: SynthMessage) => engine?.synth?.port.postMessage(message);

  const open = (): Engine => {
    const ctx = new AudioContext({ latencyHint: "balanced", sampleRate: SAMPLE_RATE });
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const opened: Engine = { ctx, master, synth: null };

    ctx.addEventListener("statechange", () => {
      if (engine !== opened || !wanted) return;
      if (ctx.state !== "running") {
        // Sleep, a phone call or a frozen tab took the device away. Come back from silence, not mid-sound.
        master.gain.cancelScheduledValues(0);
        master.gain.setValueAtTime(0, ctx.currentTime);
      }
      wake();
    });

    const setup = { seed: Math.floor(Math.random() * 2 ** 31), room: tone, levels: { ...levels } };
    createSynthNode(ctx, setup).then(
      (synth) => {
        if (engine !== opened) return;
        synth.addEventListener("processorerror", () => {
          if (engine !== opened) return;
          crashes += 1;
          if (crashes >= MAX_CRASHES) return giveUp();
          close();
          wake();
        });
        synth.connect(master);
        opened.synth = synth;
        // Anything may have changed while the worklet was loading.
        for (const name of Object.keys(levels) as Param[]) push(name);
        send({ type: "room", tone });
        wake();
      },
      () => {
        if (engine === opened) giveUp();
      },
    );
    return opened;
  };

  /** Gets as close to playing as the browser allows right now. Called again whenever that may have changed. */
  function wake(): void {
    if (!wanted) return;
    if (typeof AudioContext === "undefined") return giveUp();
    if (navigator.userActivation?.hasBeenActive === false) return waitForGesture();
    engine ??= open();
    if (engine.ctx.state !== "running") {
      // Safari may want a fresh gesture after an interruption, so keep listening until sound really runs.
      waitForGesture();
      engine.ctx.resume().catch(() => undefined);
      return;
    }
    stopWaitingForGesture();
    if (!engine.synth) return;
    ramp(engine, volume ** 2, FADE_IN);
    settle(true);
  }

  const push = (name: Param) => {
    const param = engine?.synth?.parameters.get(name);
    if (param) param.value = levels[name];
  };

  const setLevel = (name: Param, value: number) => {
    if (levels[name] === value) return;
    levels[name] = value;
    push(name);
  };

  const play = (shot: OneShot, blow?: Blow) => {
    if (wanted && engine?.ctx.state === "running")
      send({ type: "play", shot, ...(blow && { blow }) });
  };

  return {
    start() {
      wanted = true;
      clearTimeout(sleep);
      document.addEventListener("visibilitychange", onVisible);
      const playing = new Promise<boolean>((resolve) => waiting.push(resolve));
      wake();
      return playing;
    },
    stop() {
      halt();
      const stopping = engine;
      if (!stopping) return;
      ramp(stopping, 0, FADE_OUT);
      sleep = setTimeout(() => {
        if (engine === stopping) void stopping.ctx.suspend();
      }, FADE_OUT * 1500);
    },
    set(next) {
      for (const name of TANK_LEVELS) {
        const value = next[name];
        if (value !== undefined && Number.isFinite(value)) setLevel(name, clamp01(value));
      }
    },
    setVolume(next) {
      if (!Number.isFinite(next)) return;
      volume = clamp01(next);
      if (wanted && engine?.synth && engine.ctx.state === "running")
        ramp(engine, volume ** 2, VOLUME_GLIDE);
    },
    setRoom(roomId, time = "day") {
      tone = roomTone(roomId, time);
      send({ type: "room", tone });
    },
    setPad: (on) => setLevel("pad", on ? 1 : 0),
    drop: () => play("drop"),
    feed: () => play("feed"),
    glassTap: () => play("glassTap"),
    splash: (blow) => play("splash", blow),
    thud: (blow) => play("thud", blow),
    dispose: giveUp,
  };
}
