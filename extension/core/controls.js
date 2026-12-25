/* Poof: the controls, used by the meeting panel and the studio. */
(() => {
  const Sound = globalThis.PoofSound;
  const DEFAULTS = { effect: 'teleport', look: '', delay: 0, after: 'stay', sound: true, calm: true, sign: 'Victory' };
  const SIGNS = [['', 'Off'], ['Victory', 'Peace sign'], ['Thumb_Up', 'Thumbs up'], ['Closed_Fist', 'Fist'], ['Open_Palm', 'Open palm'], ['Pointing_Up', 'Finger up'], ['ILoveYou', 'I love you sign']];
  const SEEN = { crt: 'Others see a black screen.', badnet: 'Others see a frozen, blocky picture of you.' };

  const CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0}
[hidden]{display:none!important}
.poof{--bg:#16191c;--raise:#22272b;--raise2:#2d3338;--line:#ffffff1a;--ink:#eef1f2;--dim:#a3adb3;--accent:#ffb52e;--on:#1d1504;
  color:var(--ink);font:400 13px/1.45 "Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif;color-scheme:dark;-webkit-font-smoothing:antialiased}
.poof ::selection{background:var(--accent);color:var(--on)}
button,select,input{font:inherit;color:inherit}
button{border:0;background:none;cursor:pointer;border-radius:8px;transition:transform .12s ease-out,background-color .15s ease}
button:active{transform:scale(.97)}
button:disabled{cursor:default;opacity:.5;transform:none}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.card{width:100%}
.floating .card{width:288px;background:var(--bg);border-radius:14px;box-shadow:0 0 0 1px var(--line),0 12px 32px -8px #000a;max-height:min(640px,calc(100vh - 88px));display:flex;flex-direction:column;overflow:hidden}
.floating[data-open=false] .card,.floating[data-open=true] .pill{display:none}
.pill{display:flex;align-items:center;gap:8px;height:36px;padding:0 14px 0 10px;border-radius:18px;background:var(--bg);box-shadow:0 0 0 1px var(--line),0 6px 16px -6px #0009;font-weight:600;touch-action:none}
.pill:hover{background:var(--raise)}
header{display:flex;align-items:center;gap:8px;padding:10px 8px 10px 14px;cursor:grab;touch-action:none;user-select:none}
header:active{cursor:grabbing}
.docked header{display:none}
.mark{width:18px;height:18px;flex:none}
.name{font-weight:600;font-size:14px;flex:1}
.icon{width:28px;height:28px;display:grid;place-items:center;color:var(--dim)}
.icon:hover{background:var(--raise);color:var(--ink)}
.body{display:grid;gap:14px;padding:2px 14px 14px;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--raise2) transparent}
.docked .body{padding:0;overflow:visible}
.foot{padding:12px 14px 14px;border-top:1px solid var(--line);display:grid;gap:8px}
.docked .foot{padding:16px 0 0}
.room{display:grid;gap:8px}
.room p,.note{color:var(--dim);text-wrap:pretty}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.plain{min-height:32px;padding:0 12px;background:var(--raise);font-weight:500}
.plain:hover{background:var(--raise2)}
.text{padding:4px 6px;margin:-4px 0;color:var(--dim);text-decoration:underline;text-underline-offset:3px;text-decoration-color:#ffffff40}
.text:hover{color:var(--ink)}
.fx{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.fx button{height:34px;padding:0 10px;text-align:left;background:var(--raise);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fx button:hover{background:var(--raise2)}
.fx button[aria-checked=true]{background:var(--ink);color:#14171a;font-weight:600}
.set{display:grid;gap:8px}
.set label{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:28px}
select{height:32px;width:150px;padding:0 8px;border:0;border-radius:8px;background:var(--raise)}
select:hover{background:var(--raise2)}
select option{background:var(--raise);color:var(--ink)}
select:disabled{opacity:.5}
input[type=checkbox]{width:18px;height:18px;accent-color:var(--accent)}
.go{height:42px;width:100%;border-radius:10px;background:var(--accent);color:var(--on);font-weight:650;font-size:14px;font-variant-numeric:tabular-nums}
.go:hover:not(:disabled){background:#ffc352}
.status{min-height:19px;color:var(--dim);text-wrap:pretty}
.status[data-tone=hidden]{color:var(--accent)}
.status[data-tone=bad]{color:#ff9b8f}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k in n && k !== 'role') n[k] = v; else n.setAttribute(k, v);
    }
    n.append(...kids);
    return n;
  };
  const svg = (box, d, cls) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', box); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', d); p.setAttribute('fill', 'currentColor'); s.append(p);
    return s;
  };
  // Half a person, half squares: same shape as the toolbar icon.
  const mark = () => { const m = svg('0 0 18 18', 'M9 2a3.6 3.6 0 0 0 0 7.2zM9 10.4c-4 0-6.5 2.4-6.5 5.6H9zM10.4 2.6h2v2h-2zM13.4 4.6h1.6v1.6h-1.6zM10.4 6.4h2v2h-2zM10.4 10.6h2.2v2.2h-2.2zM13.8 9h1.4v1.4h-1.4zM13.4 13.2h2v2h-2zM10.4 14h2v2h-2zM16.2 11.4h1.2v1.2h-1.2z', 'mark'); m.style.color = '#ffb52e'; return m; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const ago = t => {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 2) return 'just now';
    const f = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
    return m < 60 ? f.format(-m, 'minute') : m < 1440 ? f.format(-Math.round(m / 60), 'hour') : f.format(-Math.round(m / 1440), 'day');
  };

  function create(target, FX, { floating = false, hangup = null, onToggle = () => {} } = {}) {
    let conf = { ...DEFAULTS }, state = { mode: 'here', cams: 0, hasPlate: false }, last = conf.effect;
    let count = null, note = '', sentPlate = false, photoSaved = null, wasLeaving = false, ready = false, helper = false;

    const send = msg => document.dispatchEvent(new CustomEvent('poof:to-page', { detail: JSON.stringify(msg) }));
    const push = () => send({ cmd: 'settings', effect: conf.effect === 'random' ? last : conf.effect, look: conf.look, calm: conf.calm, sign: conf.sign });
    const save = patch => { conf = { ...conf, ...patch }; chrome.storage.local.set({ settings: conf }); push(); paint(); };

    // ---- build ----
    const fx = [...FX.effects.map(e => [e.id, e.name]), ['random', 'Surprise me']].map(([id, name]) =>
      el('button', { type: 'button', role: 'radio', title: name, onclick: () => save({ effect: id }) , 'data-id': id }, name));
    const group = el('div', { class: 'fx', role: 'radiogroup', 'aria-label': 'Exit effect', onkeydown: e => {
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
      if (!step) return;
      e.preventDefault();
      const i = fx.indexOf(e.target), next = fx[(i + step + fx.length) % fx.length];
      next.focus(); next.click();
    } }, ...fx);
    const pick = (label, key, options) => {
      const s = el('select', { onchange: () => save({ [key]: key === 'delay' ? +s.value : s.value }) }, ...options.map(([v, t]) => el('option', { value: v }, t)));
      return { s, row: el('label', {}, label, s) };
    };
    const look = pick('Look', 'look', [['', 'None'], ...FX.looks.map(l => [l.id, l.name])]);
    const sign = pick('Hand sign', 'sign', SIGNS);
    const delay = pick('Start after', 'delay', [[0, 'Right away'], [3, '3 seconds'], [10, '10 seconds'], [60, '1 minute']]);
    const after = pick('Afterwards', 'after', [['stay', 'Stay hidden'], ['leave', 'Leave the call']]);
    const check = (label, key) => { const c = el('input', { type: 'checkbox', onchange: () => save({ [key]: c.checked }) }); return { c, row: el('label', {}, label, c) }; };
    const sound = check('Sound (only you hear it)', 'sound'), calm = check('Softer flashes', 'calm');

    const roomText = el('p'), roomSave = el('button', { type: 'button', class: 'plain', onclick: () => saveRoom() });
    const roomClear = el('button', { type: 'button', class: 'text', onclick: () => { chrome.storage.local.remove('plate'); send({ cmd: 'clearPlate' }); save({ look: '' }); } }, 'Delete photo');
    const relearn = el('button', { type: 'button', class: 'text', onclick: () => send({ cmd: 'relearn' }) }, 'Learn again');
    const photo = el('div', { class: 'row' }, roomSave, roomClear);
    const room = el('div', { class: 'room' }, roomText, photo, el('div', { class: 'row' }, relearn));
    const go = el('button', { type: 'button', class: 'go', onclick: () => toggleVanish() });
    const status = el('p', { class: 'status', role: 'status' });
    const header = el('header', {}, mark(), el('span', { class: 'name' }, 'Poof'),
      el('button', { type: 'button', class: 'icon', title: 'Minimise', 'aria-label': 'Minimise Poof', onclick: () => onToggle(false) }, svg('0 0 16 16', 'M3 7.25h10v1.5H3z', '')));
    header.querySelector('.icon svg').setAttribute('width', 16);
    const pillText = el('span', {}, 'Poof');
    const pill = el('button', { type: 'button', class: 'pill', title: 'Open Poof', onclick: () => { if (!pill.dataset.moved) onToggle(true); } }, mark(), pillText);
    const root = el('div', { class: `poof ${floating ? 'floating' : 'docked'}` }, pill,
      el('section', { class: 'card', 'aria-label': 'Poof webcam effects' }, header,
        el('div', { class: 'body' }, room, group, el('div', { class: 'set' }, sign.row, look.row, delay.row, ...(hangup ? [after.row] : []), sound.row, calm.row)),
        el('div', { class: 'foot' }, go, status)));
    root.dataset.open = true;
    const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS);
    target.adoptedStyleSheets = [sheet];
    target.append(root);
    if (!floating) pill.remove();

    // ---- paint ----
    const paint = () => {
      const { mode, cams, hasPlate, saving, stale, inPhoto, ai, seen, quality, error, plateTime } = state;
      const live = cams > 0, here = mode === 'here', busy = !!count || saving;
      for (const b of fx) {
        const on = b.dataset.id === conf.effect;
        b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; b.disabled = !here || !!count;
      }
      const learning = ai === 'loading' || ai === 'learning', smart = learning || ai === 'ready';
      sign.s.value = smart ? conf.sign : ''; sign.s.disabled = !smart;
      look.s.value = hasPlate ? conf.look : ''; look.s.disabled = !hasPlate;
      delay.s.value = conf.delay; after.s.value = conf.after; sound.c.checked = conf.sound; calm.c.checked = conf.calm;

      photo.hidden = smart || !live; relearn.hidden = ai !== 'ready' || !here || !live; relearn.parentNode.hidden = relearn.hidden;
      if (smart || !live) roomText.textContent = !live ? 'Poof learns your room by itself once your camera is on.'
        : ai === 'loading' ? 'Starting the person detector…'
        : ai === 'learning' ? 'Learning your room. Sit as you normally do…'
        : quality === 'real' ? 'Your whole room is learned, so your exit will be clean.'
        : quality === 'rough' ? 'Ready. AI is still drawing the part behind you, which takes up to a minute, for a cleaner exit.'
        : `Ready. ${seen}% of your room is real and AI drew the rest. For a perfect exit, step out of view for 3 seconds once.`;
      else roomText.textContent = count?.kind === 'room' ? 'Step fully out of the picture now.'
        : !hasPlate ? 'First, save a photo of your room without you in it. Effects use it to fill the space you leave.'
        : stale ? 'Your room looks different from the saved photo. Take a new one.'
        : `Empty room saved ${ago(plateTime)}. If you move the camera, take a new photo.`;
      roomSave.textContent = count?.kind === 'room' ? `Photo in ${count.left}…` : saving ? 'Saving…' : hasPlate ? 'Retake photo' : 'Save empty room';
      roomSave.disabled = !live || !here || saving || count?.kind === 'vanish';
      roomClear.hidden = !hasPlate || busy;

      go.textContent = count?.kind === 'finish' ? 'Finishing your room… Vanish now' : count?.kind === 'vanish' ? `Vanishing in ${count.left}. Cancel` : { here: 'Vanish', leaving: 'Vanishing…', gone: 'Come back', arriving: 'Coming back…' }[mode];
      const wait4room = here && live && learning && !SEEN[conf.effect];
      if (wait4room && !count) go.textContent = 'Learning your room…';
      go.disabled = wait4room || !live && here || mode === 'leaving' || mode === 'arriving' || saving || count?.kind === 'room';
      pillText.textContent = here ? 'Poof' : 'Poof: hidden';

      const hidden = mode === 'gone', exposed = hidden && inPhoto && !SEEN[last];
      status.dataset.tone = error || exposed ? 'bad' : hidden ? 'hidden' : '';
      status.textContent = error ? `Something went wrong: ${error}`
        : exposed ? 'You may still be visible: the saved room photo looks like it has you in it. Come back, then retake it.'
        : hidden ? `${SEEN[last] || (hasPlate ? 'Others see your empty room.' : 'Others see a blurred background.')} ${note || 'Your mic is still on.'}`
        : !live ? 'Turn your camera on to start.' : count?.kind === 'finish' ? 'You will vanish by yourself when the part behind you is drawn. Press again to go now, but a soft patch may show.' : note || (smart && conf.sign ? `Hand sign: ${SIGNS.find(s => s[0] === conf.sign)[1].toLowerCase()}, held for a second. Shortcut: Alt + Shift + V.` : 'Shortcut: Alt + Shift + V');
    };

    // ---- actions ----
    const countdown = async (kind, secs) => {
      const c = count = { kind, left: secs };
      const end = Date.now() + secs * 1000; // by the clock: hidden tabs run timers late
      while (c.left > 0) {
        paint();
        if (conf.sound && c.left <= 5) Sound.play('tick');
        await wait(end - (c.left - 1) * 1000 - Date.now());
        if (count !== c) return false;
        c.left = Math.min(c.left - 1, Math.ceil((end - Date.now()) / 1000));
      }
      count = null; paint();
      return true;
    };
    async function saveRoom() {
      if (count) { count = null; return paint(); }
      note = '';
      if (await countdown('room', 5)) send({ cmd: 'savePlate' });
    }
    const unfinished = () => state.ai === 'ready' && state.quality === 'rough' && !state.noFill;
    async function toggleVanish() {
      note = '';
      if (count?.kind === 'finish') return count.go(true);
      if (count?.kind === 'vanish') { count = null; return paint(); }
      if (count || go.disabled && state.mode === 'here' || !state.cams && state.mode === 'here') return;
      if (state.mode === 'gone') { if (conf.sound) Sound.play(FX.effects.find(e => e.id === last)?.sound); return send({ cmd: 'back' }); }
      if (state.mode !== 'here') return;
      if (conf.delay && !(await countdown('vanish', conf.delay))) return;
      const pool = FX.effects.filter(e => e.id !== last);
      last = conf.effect === 'random' ? pool[Math.floor(Math.random() * pool.length)].id : conf.effect;
      if (unfinished() && !SEEN[last]) { // going now would leave a soft patch where you sat
        const go = await new Promise(r => { count = { kind: 'finish', go: r }; setTimeout(r, 60000, true); paint(); });
        count = null; paint();
        if (!go) return;
      }
      if (conf.sound) Sound.play(FX.effects.find(e => e.id === last).sound);
      send({ cmd: 'leave', effect: last });
    }

    const start = chrome.storage.local.get(['settings', 'plate']).then(({ settings, plate }) => {
      conf = { ...DEFAULTS, ...settings };
      if (conf.effect !== 'random') last = conf.effect;
      ready = true; paint();
      return plate;
    });

    /** The helper lives in the extension's own hidden frame; the camera hook gets a private line to it. */
    const startHelper = () => {
      const frame = el('iframe', { title: 'Poof helper', tabIndex: -1 });
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
      const line = new MessageChannel();
      frame.addEventListener('load', () => {
        frame.contentWindow.postMessage({ poof: 'ai-port' }, new URL(chrome.runtime.getURL('')).origin, [line.port1]);
        window.postMessage({ poof: 'ai-port' }, location.origin, [line.port2]);
      }, { once: true });
      frame.src = chrome.runtime.getURL('ai/index.html');
      document.documentElement.append(frame);
      setTimeout(() => send({ cmd: 'noHelper' }), 40000); // still loading by then: fall back to the room photo
    };

    function receive(msg) {
      if (msg.type === 'sign') return void toggleVanish();
      if (msg.type === 'plate') {
        if (typeof msg.url !== 'string' || !msg.url.startsWith('data:image/jpeg;base64,') || msg.url.length > 4e6) return;
        chrome.storage.local.set({ plate: { url: msg.url, time: msg.time } }).catch(() => {});
        if (conf.sound) Sound.play('done');
        return;
      }
      if (msg.type !== 'state') return;
      const first = state.cams === 0 && msg.cams > 0;
      state = msg;
      if (first) start.then(plate => { // the saved room is only handed over once a camera is live
        push();
        if (!helper) { helper = true; startHelper(); }
        photoSaved = plate;
      });
      if (msg.ai === 'failed' && photoSaved && !sentPlate) { // no detector on this computer: use the saved photo
        sentPlate = true;
        if (!msg.hasPlate) { send({ cmd: 'setPlate', url: photoSaved.url, time: photoSaved.time }); setTimeout(push, 300); }
      }
      if (msg.mode === 'gone' && wasLeaving && hangup && conf.after === 'leave') {
        if (hangup()) send({ cmd: 'left' });
        else note = 'I couldn’t find the Leave button, so press it yourself. Your mic is still on.';
      }
      wasLeaving = msg.mode === 'leaving';
      if (count?.kind === 'finish' && (!msg.cams || msg.ai !== 'learning' && !unfinished())) count.go(msg.cams > 0);
      if (ready) paint();
    }
    paint();
    return { root, header, pill, receive, toggleVanish };
  }

  globalThis.PoofControls = { create };
})();
