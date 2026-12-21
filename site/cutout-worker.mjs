import * as ort from 'onnxruntime-web/wasm';
import wasm from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import weights from './u2netp.onnx?url';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
const area = 320 * 320;
const mean = [0.485, 0.456, 0.406], deviation = [0.229, 0.224, 0.225];

self.onmessage = async ({ data }) => {
  try {
    const session = await ort.InferenceSession.create(new URL(weights, self.location.href).href, { executionProviders: ['wasm'] });
    const input = new Float32Array(area * 3);
    let peak = 1;
    for (let i = 0; i < area; i++) peak = Math.max(peak, data[4*i], data[4*i+1], data[4*i+2]);
    for (let channel = 0; channel < 3; channel++) for (let i = 0; i < area; i++) {
      input[channel * area + i] = (data[i * 4 + channel] / peak - mean[channel]) / deviation[channel];
    }
    const output = session.outputNames[0];
    const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, 320, 320]) }, [output]);
    const scores = result[output].data;
    let low = Infinity, high = -Infinity;
    for (const score of scores) { low = Math.min(low, score); high = Math.max(high, score); }
    if (!(high - low > 0.05)) throw new Error('Unclear subject');
    const alpha = Uint8ClampedArray.from(scores, score => (score - low) * 255 / (high - low));
    self.postMessage(alpha, [alpha.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
