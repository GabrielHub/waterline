import { Synth } from "./dsp/synth";
import { PARAMS, PROCESSOR, type Param, type SynthMessage, type SynthSetup } from "./protocol";

// The audio thread has its own globals, which TypeScript's DOM library does not describe.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(
  name: string,
  processor: new (options: { processorOptions: SynthSetup }) => AudioWorkletProcessor,
): void;

class AmbienceProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return PARAMS.map((name) => ({
      name,
      defaultValue: 0,
      minValue: 0,
      maxValue: 1,
      automationRate: "k-rate",
    }));
  }

  private readonly synth: Synth;

  constructor({ processorOptions: { seed, room, levels } }: { processorOptions: SynthSetup }) {
    super();
    this.synth = new Synth(sampleRate, seed, room, levels);
    this.port.onmessage = ({ data }: MessageEvent<SynthMessage>) => {
      if (data.type === "play") this.synth.play(data.shot, data.blow);
      else this.synth.setRoom(data.tone);
    };
  }

  process(
    _inputs: Float32Array[][],
    [[left, right]]: Float32Array[][],
    p: Record<Param, Float32Array>,
  ): boolean {
    this.synth.setLevels(p.surface[0], p.bubbles[0], p.underwater[0], p.pad[0]);
    this.synth.render(left, right);
    return true;
  }
}

registerProcessor(PROCESSOR, AmbienceProcessor);
