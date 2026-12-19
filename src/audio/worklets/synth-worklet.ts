/**
 * @file src/audio/worklets/synth-worklet.ts
 * @role AudioWorkletProcessor definition and Blob-URL loader for custom low-aliasing PolyBLEP DSP voice synthesis.
 * @publicAPI registerSynthWorklet, WORKLET_PROCESSOR_NAME
 */

export const WORKLET_PROCESSOR_NAME = 'minifl-polyblep-osc';

/**
 * Self-contained AudioWorkletProcessor source string loaded via Blob URL so it
 * compiles identically in Vite dev and production builds across modern browsers.
 */
const WORKLET_CODE = `
class MiniFLPolyBlepOsc extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'frequency', defaultValue: 220, minValue: 20, maxValue: 18000, automationRate: 'a-rate' },
      { name: 'gain', defaultValue: 0.25, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'drive', defaultValue: 0.1, minValue: 0, maxValue: 1, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.phase = 0;
  }

  polyBlep(t, dt) {
    if (t < dt) {
      t /= dt;
      return t + t - t * t - 1.0;
    } else if (t > 1.0 - dt) {
      t = (t - 1.0) / dt;
      return t * t + t + t + 1.0;
    }
    return 0.0;
  }

  process(inputs, outputs, parameters) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const freqArr = parameters.frequency;
    const gain = parameters.gain[0];
    const drive = 1.0 + parameters.drive[0] * 4.0;
    const sr = sampleRate;
    const len = output[0].length;

    for (let i = 0; i < len; i++) {
      const f = freqArr.length > 1 ? freqArr[i] : freqArr[0];
      const dt = f / sr;
      let sample = 2.0 * this.phase - 1.0;
      sample -= this.polyBlep(this.phase, dt);
      sample = Math.tanh(sample * drive) * gain;

      this.phase += dt;
      if (this.phase >= 1.0) this.phase -= 1.0;

      for (let ch = 0; ch < output.length; ch++) {
        output[ch][i] = sample;
      }
    }
    return true;
  }
}

registerProcessor('${WORKLET_PROCESSOR_NAME}', MiniFLPolyBlepOsc);
`;

const registeredContexts = new WeakSet<BaseAudioContext>();

export async function registerSynthWorklet(ctx: AudioContext): Promise<boolean> {
  if (registeredContexts.has(ctx)) return true;
  if (!('audioWorklet' in ctx) || !ctx.audioWorklet) return false;
  try {
    const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    registeredContexts.add(ctx);
    return true;
  } catch {
    return false;
  }
}
