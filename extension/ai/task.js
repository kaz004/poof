/* Poof: starts a MediaPipe model from the files in this folder. */
import ModuleFactory from './vendor/vision_wasm_module_internal.js';

export const start = async (Task, model, extra) => {
  const url = p => new URL(p, import.meta.url).href;
  const files = { wasmLoaderPath: '', wasmBinaryPath: url('./vendor/vision_wasm_module_internal.wasm') };
  const go = delegate => {
    globalThis.ModuleFactory = ModuleFactory; // the library uses it up each time
    return Task.createFromOptions(files, { baseOptions: { modelAssetPath: url(model), delegate }, runningMode: 'VIDEO', ...extra });
  };
  try { return await go('GPU'); } catch { return go('CPU'); }
};

let clock = 0;
/** Timestamps must always go up. */
export const tick = () => (clock = Math.max(clock + 1, Math.round(performance.now())));

/** An empty picture, to warm a model up before the first real frame. */
export const blank = (w, h) => { const c = new OffscreenCanvas(w, h); c.getContext('2d').fillRect(0, 0, w, h); return c.transferToImageBitmap(); };
