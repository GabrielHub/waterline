import { PROCESSOR, type SynthSetup } from "./protocol";
import workletUrl from "./worklet.ts?worker&url";

/** Loads the synthesiser onto the audio thread of a live or offline context. */
export async function createSynthNode(
  ctx: BaseAudioContext,
  setup: SynthSetup,
): Promise<AudioWorkletNode> {
  await ctx.audioWorklet.addModule(workletUrl);
  const { surface, bubbles, underwater } = setup.levels;
  return new AudioWorkletNode(ctx, PROCESSOR, {
    numberOfInputs: 0,
    outputChannelCount: [2],
    processorOptions: setup,
    parameterData: { surface, bubbles, underwater, pad: 0 },
  });
}
