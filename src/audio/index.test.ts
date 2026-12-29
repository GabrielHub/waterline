import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createAmbience } from "./index";
import { createSynthNode } from "./node";
import { roomTone } from "./rooms";

vi.mock("./node", () => ({ createSynthNode: vi.fn() }));

class FakeParam {
  value = 0;
  cancelScheduledValues = vi.fn();
  setValueAtTime = vi.fn((v: number) => void (this.value = v));
  setTargetAtTime = vi.fn((v: number) => void (this.value = v));
}

class FakeSynth extends EventTarget {
  parameters = new Map(
    ["surface", "bubbles", "underwater", "pad"].map((name) => [name, new FakeParam()]),
  );
  port = { postMessage: vi.fn() };
  connect = vi.fn();
}

class FakeContext extends EventTarget {
  static all: FakeContext[] = [];
  state = "suspended";
  currentTime = 0;
  destination = {};
  gain = new FakeParam();
  /** Set to refuse resume(), as browsers do without permission. */
  refuse = false;

  constructor() {
    super();
    FakeContext.all.push(this);
  }
  createGain() {
    return { gain: this.gain, connect: vi.fn() };
  }
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
  resume = vi.fn(async () => {
    if (!this.refuse) this.become("running");
  });
  suspend = vi.fn(async () => this.become("suspended"));
  close = vi.fn(async () => this.become("closed"));
}

let page: EventTarget & { visibilityState: string };
let activation: { hasBeenActive: boolean };
let synths: FakeSynth[];

const gesture = (type = "pointerdown") => {
  activation.hasBeenActive = true;
  page.dispatchEvent(new Event(type));
};
const soon = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  FakeContext.all = [];
  synths = [];
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  activation = { hasBeenActive: true };
  vi.stubGlobal("document", page);
  vi.stubGlobal("navigator", { userActivation: activation });
  vi.stubGlobal("AudioContext", FakeContext);
  vi.mocked(createSynthNode).mockImplementation(async () => {
    const synth = new FakeSynth();
    synths.push(synth);
    return synth as unknown as AudioWorkletNode;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createAmbience", () => {
  it("touches no audio until a gesture has happened", async () => {
    activation.hasBeenActive = false;
    const ambience = createAmbience();
    const playing = ambience.start();
    await soon();
    expect(FakeContext.all).toHaveLength(0);
    gesture("keydown");
    expect(await playing).toBe(true);
    expect(FakeContext.all[0].gain.value).toBeCloseTo(0.49);
  });

  it("keeps trying on later gestures when the browser refuses", async () => {
    const ambience = createAmbience();
    const playing = ambience.start();
    const [ctx] = FakeContext.all;
    ctx.become("suspended");
    ctx.refuse = true;
    ctx.state = "suspended";
    await soon();
    ctx.refuse = false;
    gesture("touchend");
    expect(await playing).toBe(true);
  });

  it("fades out, sleeps, and wakes the same context", async () => {
    const ambience = createAmbience();
    await ambience.start();
    const [ctx] = FakeContext.all;
    ambience.stop();
    expect(ctx.gain.value).toBe(0);
    expect(ctx.suspend).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(ctx.state).toBe("suspended");
    expect(await ambience.start()).toBe(true);
    expect(FakeContext.all).toHaveLength(1);
    expect(ctx.gain.value).toBeGreaterThan(0);
  });

  it("does not sleep when it is started again during the fade", async () => {
    const ambience = createAmbience();
    await ambience.start();
    ambience.stop();
    await vi.advanceTimersByTimeAsync(500);
    await ambience.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(FakeContext.all[0].state).toBe("running");
  });

  it("resolves false when stopped before sound was possible", async () => {
    activation.hasBeenActive = false;
    const ambience = createAmbience();
    const playing = ambience.start();
    ambience.stop();
    expect(await playing).toBe(false);
    gesture();
    await soon();
    expect(FakeContext.all).toHaveLength(0);
  });

  it("comes back from silence after the system suspends the tab", async () => {
    const ambience = createAmbience();
    await ambience.start();
    const [ctx] = FakeContext.all;
    ctx.refuse = true;
    ctx.become("interrupted");
    await soon();
    expect(ctx.gain.value).toBe(0);
    ctx.refuse = false;
    page.dispatchEvent(new Event("visibilitychange"));
    await soon();
    expect(ctx.state).toBe("running");
    expect(ctx.gain.value).toBeCloseTo(0.49);
  });

  it("passes on levels, rooms and one-shots, including those set while loading", async () => {
    const ambience = createAmbience();
    ambience.setRoom("study", "evening");
    const playing = ambience.start();
    ambience.set({ surface: 0.9, bubbles: 7, underwater: Number.NaN });
    ambience.drop();
    await playing;
    const [synth] = synths;
    expect(synth.parameters.get("surface")?.value).toBe(0.9);
    expect(synth.parameters.get("bubbles")?.value).toBe(1);
    expect(synth.parameters.get("underwater")?.value).toBe(0);
    expect(synth.port.postMessage.mock.calls).toEqual([
      [{ type: "room", tone: roomTone("study", "evening") }],
    ]);

    ambience.setPad(true);
    ambience.feed();
    ambience.glassTap();
    expect(synth.parameters.get("pad")?.value).toBe(1);
    expect(synth.port.postMessage).toHaveBeenCalledWith({ type: "play", shot: "feed" });
    expect(synth.port.postMessage).toHaveBeenLastCalledWith({ type: "play", shot: "glassTap" });

    const blow = { size: 0.8, hard: 1, air: 0.2, pan: -0.3 };
    ambience.splash(blow);
    expect(synth.port.postMessage).toHaveBeenLastCalledWith({ type: "play", shot: "splash", blow });
    ambience.thud(blow);
    expect(synth.port.postMessage).toHaveBeenLastCalledWith({ type: "play", shot: "thud", blow });

    ambience.stop();
    ambience.splash(blow);
    expect(synth.port.postMessage).toHaveBeenLastCalledWith({ type: "play", shot: "thud", blow });
  });

  it("rebuilds after a crash on the audio thread, but not for ever", async () => {
    const ambience = createAmbience();
    await ambience.start();
    synths[0].dispatchEvent(new Event("processorerror"));
    await soon();
    expect(FakeContext.all).toHaveLength(2);
    expect(FakeContext.all[0].state).toBe("closed");
    expect(FakeContext.all[1].gain.value).toBeGreaterThan(0);
    synths[1].dispatchEvent(new Event("processorerror"));
    await soon();
    synths[2].dispatchEvent(new Event("processorerror"));
    await soon();
    expect(FakeContext.all).toHaveLength(3);
    expect(FakeContext.all[2].state).toBe("closed");
  });

  it("resolves false where sound is not supported", async () => {
    vi.stubGlobal("AudioContext", undefined);
    expect(await createAmbience().start()).toBe(false);
    vi.stubGlobal("AudioContext", FakeContext);
    vi.mocked(createSynthNode).mockRejectedValueOnce(new TypeError("no audioWorklet"));
    expect(await createAmbience().start()).toBe(false);
    expect(FakeContext.all[0].state).toBe("closed");
  });

  it("releases the device on dispose and can begin again", async () => {
    const ambience = createAmbience();
    await ambience.start();
    ambience.dispose();
    expect(FakeContext.all[0].state).toBe("closed");
    expect(await ambience.start()).toBe(true);
    expect(FakeContext.all).toHaveLength(2);
  });
});
