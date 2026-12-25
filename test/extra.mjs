import { launch, sleep } from './cdp.mjs'; import fs from 'node:fs';
const which = process.argv[2], b = await launch(), res = [], ok = (n, v, x = '') => { res.push(!!v); console.log(v ? 'PASS' : 'FAIL', n, x); };
const flat = n => [n, ...[...(n.children || []), ...(n.shadowRoots || [])].flatMap(flat)];
const seed = conf => async p => p.js(`chrome.storage.local.set({settings:${JSON.stringify(conf)},plate:{url:${JSON.stringify('data:image/jpeg;base64,' + fs.readFileSync(import.meta.dirname + '/f1.jpg', 'base64'))},time:Date.now()-7.2e6}}).then(()=>1)`);
try {
  const st = await b.open(`chrome-extension://${b.ext}/studio/index.html`); await sleep(600);
  if (which === 'studio') {
    await seed({ effect: 'dust', look: 'clones', delay: 0, sound: true, calm: true })(st); await st.js('location.reload()'); await sleep(1000);
    const q = s => `document.getElementById('controls').shadowRoot.querySelector('${s}')`;
    await st.js(`document.getElementById('start').click()`); await sleep(3000);
    ok('saved room and settings come back', await st.js(q('.room p') + '.textContent') .then(t => /2 hours ago/.test(t)), await st.js(q('[aria-checked=true]') + '.textContent')); await st.shot('studio-clones.png');
    await st.js(`window.dl=null; const oc=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){window.dl={name:this.download,p:fetch(this.href).then(r=>r.blob()).then(b=>dl.size=b.size)}}; document.getElementById('record').click()`);
    await sleep(700); await st.js(q('.go') + '.click()'); await sleep(1300); await st.shot('studio-dust.png'); await sleep(2800);
    ok('vanished in studio', await st.js(q('.go') + '.textContent') === 'Come back'); await st.js(`document.getElementById('record').click()`); await sleep(900);
    ok('recording saved', await st.js('dl&&dl.size>50000'), await st.js('JSON.stringify(dl)'));
    await st.js(q('.go') + '.click()'); await sleep(3600); ok('back again', await st.js(q('.go') + '.textContent') === 'Vanish');
    await st.js(q('[data-id=random]') + '.click()'); await st.js(q('.go') + '.click()'); await sleep(4200); ok('surprise me works', await st.js(q('.go') + '.textContent') === 'Come back', await st.js(q('.status') + '.textContent'));
    await st.s('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(400);
    ok('no sideways scroll at 420px', await st.js('document.documentElement.scrollWidth<=420')); await st.shot('studio-narrow.png');
  } else if (which === 'ai') { // with the detector: learns, shows a look, vanishes by itself
    await st.js(`chrome.storage.local.set({settings:{effect:'petals',look:'clones',sign:'Victory',sound:false}}).then(()=>1)`); await st.js('location.reload()'); await sleep(900);
    const q = s => `document.getElementById('controls').shadowRoot.querySelector('${s}')`, wait = async (e, ms) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await st.js(e)) return true; return false; };
    await st.js(`document.getElementById('start').click()`);
    ok('cannot vanish before the room is learned', await wait(q('.go') + '.disabled', 4000), await st.js(q('.go') + '.textContent')); await st.shot('ai-learning.png');
    ok('ready without a photo', await wait(`!${q('.go')}.disabled`, 25000), await st.js(q('.room p') + '.textContent')); await sleep(9000); await st.shot('ai-clones.png');
    await st.js(q('.go') + '.click()'); await sleep(1300); await st.shot('ai-petals.png');
    ok('vanished', await wait(q('.go') + `.textContent==='Come back'`, 6000)); await sleep(300); await st.shot('ai-gone.png');
    ok('photo buttons are hidden', await st.js(`[...document.getElementById('controls').shadowRoot.querySelectorAll('.room button')].filter(b=>b.offsetParent).map(b=>b.textContent).join()`).then(t => !/photo/i.test(t)));
  } else if (which === 'inphoto') {
    await st.js(`chrome.storage.local.set({settings:{effect:'teleport',sound:false},plate:{url:${JSON.stringify('data:image/jpeg;base64,' + fs.readFileSync(import.meta.dirname + '/f2.jpg', 'base64'))},time:Date.now()}}).then(()=>location.reload())`).catch(() => {}); await sleep(1000);
    const q = s => `document.getElementById('controls').shadowRoot.querySelector('${s}')`;
    await st.js(`document.getElementById('start').click()`); await sleep(1500);
    await st.js(`window.pc=new OffscreenCanvas(64,36).getContext('2d',{willReadFrequently:true}); window.person=()=>{pc.drawImage(view,0,0,64,36);const d=pc.getImageData(32,18,1,1).data;return d[0]-d[2]>45}`);
    for (let i = 0; i < 80 && !(await st.js('person()')); i++) await sleep(150);
    await st.js(q('.go') + '.click()'); await sleep(2000);
    ok('warns when the room photo has you in it', /may still be visible/.test(await st.js(q('.status') + '.textContent')), await st.js(q('.status') + '.textContent')); await st.shot('studio-inphoto.png');
  } else {
    await seed({ effect: 'crt', look: '', delay: 3, after: 'leave', sound: false, calm: true })(st);
    const p = await b.open('https://meet.google.com/abc-defg-hij'); await sleep(900); await p.js('join()'); await sleep(2500);
    const sw = (await b.send('Target.getTargets')).targetInfos.find(t => t.type === 'service_worker');
    const w = await b.attach(sw.targetId).catch(() => null) || { js: null };
    ok('background worker is running', !!sw);
    const tell = m => st.js(`chrome.tabs.query({}).then(async ts=>{for(const t of ts){try{if(await chrome.tabs.sendMessage(t.id,{poof:'${m}'})===true)return true}catch{}}return false})`);
    ok('shortcut message reaches the meeting', await tell('vanish')); await sleep(1500);
    const go = async () => { const { root } = await p.s('DOM.getDocument', { depth: -1, pierce: true }); const n = flat(root).find(n => (n.attributes || []).includes('go')); return (await p.s('DOM.getOuterHTML', { nodeId: n.nodeId })).outerHTML; };
    ok('countdown shows', /Vanishing in/.test(await go())); ok('has not left early', !(await p.js('!!window.left'))); await sleep(4200);
    ok('leaves the call after the effect', await p.js('window.left===true')); ok('hidden state', /Come back/.test(await go()));
    await p.js(`window.s.getTracks().forEach(t=>t.stop())`); await sleep(400); await p.js('join()'); await sleep(2500);
    ok('visible again after rejoining', /Vanish</.test(await go()) && await p.js(`(()=>{const c=new OffscreenCanvas(64,36),g=c.getContext('2d');g.drawImage(me,0,0,64,36);return g.getImageData(4,30,1,1).data[0]>20})()`));
    ok('panel shortcut', await tell('panel')); await sleep(300); await p.shot('meet-pill.png');
  }
} catch (e) { console.log('ERR', e.stack); res.push(false); }
console.log(b.logs.join('\n') || 'no console errors'); console.log(res.filter(Boolean).length + '/' + res.length); await b.close();
