// The person detector, room learning and hand signs, end to end. CAM must be a video of a real person who gives a thumbs up.
import { launch, sleep } from './cdp.mjs'; import fs from 'node:fs';
const T0 = Date.now(), b = await launch(), res = [], ok = (n, v, x = '') => { res.push(!!v); console.log(((Date.now() - T0) / 1000).toFixed(1) + 's', v ? 'PASS' : 'FAIL', n, x); };
try {
  const st = await b.open(`chrome-extension://${b.ext}/studio/index.html`); await sleep(500);
  await st.js(`chrome.storage.local.set({settings:{effect:'${process.env.FX || 'dust'}',sign:'Thumb_Up',sound:false}}).then(()=>1)`);
  const p = await b.open('https://meet.google.com/abc-defg-hij'); await sleep(700);
  await p.js(`window.ev=[];window.last={};document.addEventListener('poof:to-panel',e=>{const m=JSON.parse(e.detail);if(m.type=='state'){const k=m.ai+'/'+m.mode+'/'+m.quality;if(k!==window.k){ev.push([Math.round(performance.now()),k]);window.k=k}last=m}else ev.push([Math.round(performance.now()),m.type])}); join()`);
  const until = async (e, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.js(e)) return true; await sleep(100); } return false; };
  const grab = async f => fs.writeFileSync(import.meta.dirname + '/out/' + f, Buffer.from((await p.js(`(()=>{const c=document.createElement('canvas');c.width=me.videoWidth;c.height=me.videoHeight;c.getContext('2d').drawImage(me,0,0);return c.toDataURL('image/jpeg',.9)})()`)).split(',')[1], 'base64'));
  ok('detector starts', await until(`last.ai&&last.ai!=='loading'`, 25000), await p.js('last.ai'));
  if (await p.js(`last.ai==='failed'`)) throw new Error('detector failed');
  ok('room learned without a photo', await until(`last.ai==='ready'`, 20000), await p.js('last.seen+"% seen"')); await grab('s0-ready.jpg'); ok('AI draws the hidden part', await until(`last.quality==='drawn'||last.quality==='real'`, 60000), await p.js('last.quality')); await p.shot('s-panel.png');
  ok('thumbs up makes you vanish', await until(`last.mode==='leaving'`, 25000));
  for (const [i, ms] of [[1, 500], [2, 700], [3, 700]]) { await sleep(ms); await grab(`s${i}.jpg`); }
  ok('gone', await until(`last.mode==='gone'`, 6000)); await sleep(500); await grab('s4-gone.jpg'); await p.shot('s-gone.png');
  await sleep(2500); ok('other hand positions do not bring you back', await p.js(`last.mode==='gone'`)); await grab('s5-gone.jpg');
  ok('thumbs up brings you back', await until(`last.mode!=='gone'`, 20000)); ok('visible again', await until(`last.mode==='here'`, 6000));
  await p.js(`window.lag=async()=>{let w=0;for(let i=0;i<20;i++){const t=performance.now();await new Promise(r=>setTimeout(r,100));w=Math.max(w,performance.now()-t-100)}return Math.round(w)};0`); console.log('worst page delay', await p.js('lag()'), 'ms');
  console.log(await p.js('JSON.stringify(ev)'));
} catch (e) { console.log('ERR', e.stack); res.push(false); }
console.log(b.logs.join('\n') || 'no console errors'); console.log(res.filter(Boolean).length + '/' + res.length); await b.close();
