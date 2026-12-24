/* Poof studio: practise with your own camera, through the same code a meeting uses. */
const $ = id => document.getElementById(id);
const view = $('view'), problem = $('problem');
let stream = null;

let controls;
document.addEventListener('poof:to-panel', e => {
  const msg = JSON.parse(e.detail);
  controls ??= PoofControls.create($('controls').attachShadow({ mode: 'open' }), msg.catalog);
  controls.receive(msg);
});
document.dispatchEvent(new CustomEvent('poof:to-page', { detail: '{"cmd":"hello"}' })); // hook.js answers with the effect list
chrome.runtime.onMessage.addListener(m => { if (m.poof === 'vanish' && document.visibilityState === 'visible') controls.toggleVanish(); });

const REASONS = {
  NotAllowedError: 'Camera access is blocked. Click the camera icon in the address bar, allow it, then try again.',
  NotFoundError: 'No camera found. Plug one in, then try again.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
};

async function start(deviceId) {
  problem.textContent = '';
  $('start').disabled = true;
  try {
    stream?.getTracks().forEach(t => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...(deviceId && { deviceId: { exact: deviceId } }) },
    });
    const track = stream.getVideoTracks()[0], current = track.getSettings().deviceId;
    track.addEventListener('ended', () => stopped('The camera was disconnected.'));
    view.srcObject = stream;
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    $('cams').replaceChildren(...devices.map((d, i) => new Option(d.label || `Camera ${i + 1}`, d.deviceId, false, d.deviceId === current)));
    for (const id of ['cams', 'record', 'full']) $(id).disabled = false;
    $('empty').hidden = true;
  } catch (e) {
    stopped(REASONS[e.name] || `The camera didn’t start (${e.name}). Try again.`);
  }
  $('start').disabled = false;
}
function stopped(why) {
  view.srcObject = null; $('empty').hidden = false; problem.textContent = why;
  for (const id of ['cams', 'record', 'full']) $(id).disabled = true;
}
$('start').onclick = () => start();
$('cams').onchange = e => start(e.target.value);
$('mirror').onchange = e => view.classList.toggle('mirror', e.target.checked);
view.classList.add('mirror');
$('full').onclick = () => view.requestFullscreen();

// ---- record a clip to share ----
let rec = null;
$('record').onclick = () => {
  if (rec) return rec.stop();
  const tracks = [stream.getVideoTracks()[0].clone(), PoofSound.track()], chunks = [], began = Date.now(), button = $('record');
  const type = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  rec = new MediaRecorder(new MediaStream(tracks), { mimeType: type, videoBitsPerSecond: 6e6 });
  const label = () => { const s = Math.floor((Date.now() - began) / 1000); button.textContent = `Stop recording ${s}s`; if (s >= 30) rec?.stop(); };
  const timer = setInterval(label, 500);
  rec.ondataavailable = e => chunks.push(e.data);
  rec.onstop = () => {
    clearInterval(timer); rec = null; tracks.forEach(t => t.stop());
    button.textContent = 'Record a clip'; button.setAttribute('aria-pressed', 'false');
    const url = URL.createObjectURL(new Blob(chunks, { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `poof-exit.${type.includes('mp4') ? 'mp4' : 'webm'}` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  button.setAttribute('aria-pressed', 'true'); label(); rec.start(1000);
};
