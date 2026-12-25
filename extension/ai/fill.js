/* Poof: draws the part of the room that was never seen, with the LaMa model. */
import * as ort from './vendor/ort.wasm.bundle.min.mjs';
ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency >> 1)) : 1; // leave room for the call
const t0 = performance.now();
const session = ort.InferenceSession.create(new URL('./models/fill.onnx', import.meta.url).href, { executionProviders: ['wasm'], logSeverityLevel: 3, graphOptimizationLevel: 'disabled', /* the file is already optimised, so it loads fast */ enableCpuMemArena: false, enableMemPattern: false, extra: { session: { disable_prepacking: '1' } } });
session.catch(() => {}); // reported by the first job
const S = 512;

onmessage = async ({ data: { image, hole } }) => {
  try {
    const s = await session, t1 = performance.now();
    const out = await s.run({
      image: new ort.Tensor('float32', Float32Array.from(image, v => v / 255), [1, 3, S, S]),
      mask: new ort.Tensor('float32', Float32Array.from(hole), [1, 1, S, S]),
    });
    postMessage({ data: Uint8Array.from(out.output.data, v => Math.max(0, Math.min(255, v))), ms: [Math.round(t1 - t0), Math.round(performance.now() - t1)] });
  } catch (e) { postMessage({ error: String(e?.message || e) }); }
};
