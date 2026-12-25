/* Poof: runs the fill worker for every open call, one job at a time. */
const unpack = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const pack = a => { let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
let last = Promise.resolve();

let worker = null;
const job = m => new Promise(done => {
  worker = new Worker(new URL('./fill.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => done(data.data ? { data: pack(data.data), ms: data.ms } : { error: data.error });
  worker.onerror = e => done({ error: e.message || 'the fill worker stopped' });
  worker.postMessage({ image: unpack(m.image), hole: unpack(m.hole) });
  setTimeout(done, 180000, { error: 'took too long' });
}).finally(() => worker?.terminate()); // the model needs a lot of memory: give it back at once

chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m.poof !== 'fill') return;
  last = last.then(() => job(m)).then(reply);
  return true;
});
