// How long the room fill takes, and whether it answers.
import { execFile } from 'node:child_process';
import { launch, sleep } from './cdp.mjs';
const b = await launch(), t0 = Date.now(), el = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
let peak = 0, first = 0, n = 0; const watch = setInterval(() => execFile('tasklist', ['/FI', 'IMAGENAME eq chrome.exe', '/FO', 'CSV', '/NH'], (e, o) => {
  const v = Math.round(o.split('\n').reduce((t, l) => t + (+(l.split('","')[4] || '').replace(/\D/g, '') || 0), 0) / 1024); first ||= v; n++; peak = Math.max(peak, v); }), 1000);
try {
  const p = await b.open(`chrome-extension://${b.ext}/studio/index.html`); await sleep(500);
  console.log(el(), 'page', await p.js(`chrome.runtime.sendMessage({poof:'fill-page'})`));
  for (let i = 0; i < 1; i++) console.log(el(), await p.js(`(async()=>{const S=512,im=new Uint8Array(S*S*3).fill(120),h=new Uint8Array(S*S);for(let y=100;y<S;y++)h.fill(1,y*S+150,y*S+350);const k=a=>{let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s)};const r=await Promise.race([chrome.runtime.sendMessage({poof:'fill',image:k(im),hole:k(h)}),new Promise(r=>setTimeout(r,45000,{error:'timeout'}))]);return r?.data?'ok, load and draw in ms: '+r.ms:JSON.stringify(r)})()`));
} catch (e) { console.log('ERR', e.message); }
console.log(el(), b.logs.join('\n')); await b.close(); clearInterval(watch); console.log('peak memory of the whole test browser', peak, 'MB; before', first, 'MB; readings', n);
