/* Poof helper: a hidden frame of the extension inside the meeting page. It passes frames from the camera hook
   to workers and sends back what they found. Frames never leave this computer. */
const worker = file => new Worker(new URL(file, import.meta.url), { type: 'module' });
let port = null, see = null, hands = null;
const say = (msg, move = []) => port.postMessage(msg, move);

addEventListener('message', e => {
  if (port || e.source !== parent || e.data?.poof !== 'ai-port' || !e.ports[0]) return;
  port = e.ports[0];
  see = worker('./see.js');
  see.onerror = e => say({ type: 'failed', error: e.message || 'the detector stopped' });
  see.onmessage = ({ data }) => {
    if (data.type === 'fill') return void fill(data);
    say(data, data.plate ? [data.plate] : data.mask ? [data.mask.buffer] : []);
  };
  port.onmessage = ({ data }) => {
    if (data.hand) {
      if (!hands) {
        hands = worker('./hands.js');
        hands.onmessage = ({ data }) => say(data);
        hands.onerror = e => say({ type: 'signs-failed', error: e.message || 'the hand model stopped' });
      }
      return hands.postMessage({ id: data.id, bmp: data.hand }, [data.hand]);
    }
    see.postMessage(data, [data.small, data.big].filter(Boolean));
  };
});

// The fill model runs in one shared page of the extension, so several calls do not load it twice.
const pack = a => { let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
const unpack = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
async function fill({ room, image, hole }) {
  let filled = 'failed';
  try {
    await chrome.runtime.sendMessage({ poof: 'fill-page' });
    const r = await chrome.runtime.sendMessage({ poof: 'fill', image: pack(image), hole: pack(hole) });
    if (!r?.data) throw new Error(r?.error || 'no answer');
    filled = unpack(r.data);
  } catch (e) { say({ type: 'fill-failed', error: String(e?.message || e) }); }
  see.postMessage({ room, filled });
}
