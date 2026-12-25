// Pressing Vanish while AI is still drawing: Poof waits, then vanishes by itself. CAM must show a real person all the time.
import { launch, sleep } from './cdp.mjs';
const b = await launch(), res = [], ok = (n, v, x = '') => { res.push(!!v); console.log(v ? 'PASS' : 'FAIL', n, x); };
try {
  const st = await b.open(`chrome-extension://${b.ext}/studio/index.html`); await sleep(500);
  await st.js(`chrome.storage.local.set({settings:{effect:'dust',sign:'',sound:false}}).then(()=>1)`);
  const p = await b.open('https://meet.google.com/abc-defg-hij'); await sleep(700);
  await p.js(`window.ev=[];window.last={};document.addEventListener('poof:to-panel',e=>{const m=JSON.parse(e.detail);if(m.type=='state'){last=m;const k=m.mode+'/'+m.quality;if(k!==window.k){ev.push([Math.round(performance.now()),k]);window.k=k}}}); join()`);
  const until = async (e, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.js(e)) return true; await sleep(60); } return false; };
  ok('room learned', await until(`last.ai==='ready'`, 35000)); ok('AI still drawing', await p.js(`last.quality==='rough'`));
  // the same message a hand sign or the shortcut leads to
  await p.js(`document.dispatchEvent(new CustomEvent('poof:to-panel',{detail:JSON.stringify({type:'sign'})}))`); await sleep(400);
  ok('waits', await p.js(`last.mode==='here'`)); await p.shot('finish.png');
  ok('vanishes by itself', await until(`last.mode==='leaving'`, 60000), await p.js('last.quality')); ok('only after the drawing is ready', await p.js(`last.quality!=='rough'`));
  console.log(await p.js('JSON.stringify(ev)'));
} catch (e) { console.log('ERR', e.stack); res.push(false); }
console.log(b.logs.join('\n') || 'no console errors'); console.log(res.filter(Boolean).length + '/' + res.length); await b.close();
