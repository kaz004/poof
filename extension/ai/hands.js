/* Poof: reads hand signs. */
import { GestureRecognizer } from './vendor/vision_bundle.mjs';
import { start, tick, blank } from './task.js';

const model = start(GestureRecognizer, './models/hands.task', { numHands: 2 });
model.then(m => { m.recognizeForVideo(blank(640, 360), tick()); postMessage({ type: 'signs-ready' }); })
  .catch(e => postMessage({ type: 'signs-failed', error: String(e?.message || e) }));

onmessage = async ({ data: { id, bmp } }) => {
  let signs = [];
  try { signs = (await model).recognizeForVideo(bmp, tick()).gestures.map(g => g[0]).filter(g => g && g.score > 0.55).map(g => g.categoryName); } catch { /* reported above */ }
  bmp.close();
  postMessage({ type: 'signs', id, signs });
};
