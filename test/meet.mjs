import { launch, sleep } from './cdp.mjs'; import fs from 'node:fs';
const T0 = Date.now(), b = await launch(), res = [], ok = (n, v, x = '') => { res.push(!!v); console.log(((Date.now()-T0)/1000).toFixed(1)+'s', v ? 'PASS' : 'FAIL', n, x); };
try {
  const p = await b.open('https://meet.google.com/abc-defg-hij'); await sleep(1200);
  ok('camera hook is in place', await p.js(`!navigator.mediaDevices.getUserMedia.toString().includes('native')`));
  ok('no panel before the camera is on', await p.js(`!document.querySelector('poof-panel')`));
  ok('test page is in front', await p.js('document.visibilityState') === 'visible');
  await p.js('join()');
  // centre pixel tells person (skin) from wall
  await p.js(`window.pc=new OffscreenCanvas(64,36).getContext('2d',{willReadFrequently:true}); window.px=(v,x=.5,y=.52)=>{const g=pc;g.drawImage(v,0,0,64,36);return [...g.getImageData(64*x|0,36*y|0,1,1).data].slice(0,3)}; window.lag=async()=>{let w=0;for(let i=0;i<10;i++){const t=performance.now();await new Promise(r=>setTimeout(r,100));w=Math.max(w,performance.now()-t-100)}return Math.round(w)}; window.spots=v=>[[.45,.8],[.5,.5],[.42,.9]].map(([x,y])=>px(v,x,y)); window.person=v=>spots(v).filter((c,i)=>Math.abs(c[0]-base[i][0])+Math.abs(c[1]-base[i][1])+Math.abs(c[2]-base[i][2])>75).length>1; 0`);
  await p.js(`new Promise(r=>{const t=setInterval(()=>{if(me.videoWidth){clearInterval(t);r()}},50)}).then(()=>new Promise(r=>setTimeout(r,400))).then(()=>{window.base=spots(me)})`); // the video starts with an empty room
  const until = async (e, ms = 17000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.js(e)) return true; await sleep(150); } return false; };
  // drive the panel through its closed shadow root
  const { root } = await p.s('DOM.getDocument', { depth: -1, pierce: true });
  const flat = n => [n, ...[...(n.children || []), ...(n.shadowRoots || [])].flatMap(flat)];
  const at = (n, k) => { const i = (n.attributes || []).indexOf(k); return i < 0 ? null : n.attributes[i + 1]; };
  const nodes = flat(root), byClass = c => nodes.find(n => (at(n, 'class') || '').split(' ').includes(c));
  ok('panel appears with the camera', byClass('go'));
  const obj = async n => (await p.s('DOM.resolveNode', { nodeId: n.nodeId })).object.objectId;
  const on = async (n, f) => { const r = await p.s('Runtime.callFunctionOn', { objectId: await obj(n), functionDeclaration: f, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
  const click = n => on(n, 'function(){this.click()}'), text = n => on(n, 'function(){return this.textContent}');
  const go = byClass('go'), status = byClass('status'), room = byClass('room'), saveBtn = nodes.find(n => (at(n, 'class') || '') === 'plain');
  ok('person visible to others', await until('person(them)', 14000), await p.js('a.iceConnectionState+" "+them.videoWidth'));
  const s = await p.js(`(()=>{const t=s.getVideoTracks()[0];return JSON.stringify({w:t.getSettings().width,d:!!t.getSettings().deviceId,m:t.muted,r:t.readyState,a:s.getAudioTracks().length,i:t instanceof MediaStreamTrack})})()`); ok('track looks like a normal camera', s.includes('"w":1280') && s.includes('"d":true') && s.includes('"m":false'), s);
  if (process.env.NO_AI) { // no detector on this computer: the room photo is used instead
    await until('person(me)'); await until('!person(me)'); await click(saveBtn); await sleep(300); await p.shot('meet-countdown.png'); await sleep(5600);
    const t = await text(room); ok('room photo saved', /saved/.test(t), t);
  } else {
    let t = ''; for (let i = 0; i < 200 && !/whole room/.test(t = await text(room)); i++) await sleep(100);
    ok('learned the empty room by itself', /whole room/.test(t), t);
  }
  await until('person(them)'); await sleep(600); await p.shot('meet-ready.png');
  console.log('worst timer lag, no effect:', await p.js('lag()'), 'ms');
  await click(go); await sleep(700); await p.shot('meet-mid.png'); await sleep(1500);
  ok('others no longer see the person', await p.js('!person(them)'), await p.js('JSON.stringify([px(them),px(them,.5,.2),px(them,.5,.9)])')); ok('status', /empty room/.test(await text(status)), await text(status)); await p.shot('meet-gone.png');
  console.log('worst timer lag, hidden:', await p.js('lag()'), 'ms');
  // camera off and on again while hidden: must stay hidden
  await p.js(`(async()=>{s.getVideoTracks()[0].stop(); await new Promise(r=>setTimeout(r,300)); const n=await navigator.mediaDevices.getUserMedia({video:{width:1280,height:720}}); me.srcObject=n; window.n=n; const snd=a.getSenders().find(x=>x.track?.kind=='video'); await snd.replaceTrack(n.getVideoTracks()[0]);})()`);
  let leaked = false; for (let i = 0; i < 12; i++) { await sleep(100); const f = await p.js(`(()=>{if(!me.videoWidth||!person(me))return null;const c=document.createElement('canvas');c.width=me.videoWidth;c.height=me.videoHeight;c.getContext('2d').drawImage(me,0,0);return JSON.stringify([${i},me.readyState,c.width,c.height,spots(me),base])+'|'+c.toDataURL('image/jpeg')})()`); if (f && !leaked) { leaked = f.split('|')[0]; fs.writeFileSync(import.meta.dirname + `/out/leak-${process.pid}.jpg`, Buffer.from(f.split(',').pop(), 'base64')); } } ok('stays hidden when the camera restarts', !leaked, leaked || '');
  await click(go); await sleep(2200); ok('comes back', await until('person(me)', 12000), await text(status));
  ok('clone + stop keeps the clone alive', await p.js(`(async()=>{const c=n.clone(); n.getVideoTracks()[0].stop(); const v=document.createElement('video'); v.muted=true; v.srcObject=c; await v.play(); const t=v.currentTime; await new Promise(r=>setTimeout(r,600)); const live=v.currentTime>t&&c.getVideoTracks()[0].readyState=='live'; c.getTracks().forEach(t=>t.stop()); return live})()`));
  await sleep(300); ok('panel goes away with the camera', await p.js(`!document.querySelector('poof-panel')`));
} catch (e) { console.log('ERR', e.stack); res.push(false); }
console.log(b.logs.join('\n') || 'no console errors'); console.log(res.filter(Boolean).length + '/' + res.length); await b.close();
