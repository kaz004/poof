/* Poof: sits between the camera and the page. Runs in the page's own world, before its scripts.
   When no effect is on, camera frames pass through untouched. Nothing leaves the browser. */
(() => {
  const Engine = globalThis.PoofEngine, FX = globalThis.PoofFX, md = navigator.mediaDevices;
  delete globalThis.PoofEngine; delete globalThis.PoofFX;
  if (!md || !Engine) return;

  const cams = new Set();
  const conf = { effect: 'teleport', look: null, calm: true, sign: '' };
  let mode = 'here', plate = null, plateTime = 0, saving = false, left = false, error = '';

  // ---- the helper that finds the person, learns the room and reads hand signs
  let port = null, ai = 'loading', seen = 0, quality = '', wantReset = false, lastLearn = 0, lastSigns = 0, nobody = false, noFill = false, frameId = 0, waiting = null;
  const lane = { see: { id: 0, at: 0 }, hand: { id: 0, at: 0 } }; // one frame at a time each
  const sign = { since: 0, last: 0, hits: 0, armed: true };
  addEventListener('message', e => {
    if (e.source !== window || e.data?.poof !== 'ai-port' || !e.ports[0]) return;
    e.stopImmediatePropagation();
    port?.close(); port = e.ports[0]; ai = 'loading';
    port.onmessage = ({ data }) => fromHelper[data.type]?.(data);
    report();
  });

  const showRoom = m => {
    if (mode === 'leaving' || mode === 'arriving' || saving) { waiting?.plate.close(); waiting = m; return; } // not in the middle of an effect
    const before = plate;
    plate = m.plate; plateTime = Date.now(); quality = m.quality; ai = 'ready'; if (quality !== 'rough') noFill = false;
    for (const { engine } of cams) { engine.setPlate(plate, true); engine.needCheck = false; }
    before?.close?.();
    if (conf.wantLook && !conf.look) { conf.look = conf.wantLook; for (const { engine } of cams) engine.look = conf.look; }
    report();
  };
  const fromHelper = {
    ready() { ai = 'learning'; report(); },
    failed(m) { ai = 'failed'; console.warn('[Poof] person detector:', m.error); report(); },
    'signs-failed': m => console.warn('[Poof] hand signs:', m.error),
    'fill-failed'(m) { noFill = true; console.warn('[Poof] room fill:', m.error); report(); },
    plate: showRoom,
    moved() { if (mode === 'here') { ai = 'learning'; seen = 0; report(); } },
    person(m) {
      if (m.id === lane.see.id) lane.see.id = 0;
      if (m.error) return console.warn('[Poof] helper:', m.error);
      for (const { engine } of cams) engine.setPerson({ data: m.mask, w: m.w, h: m.h });
    },
    seen(m) { nobody = m.empty; const s = Math.round(m.seen * 100); if (s !== seen) { seen = s; report(); } },
    signs(m) { if (m.id === lane.hand.id) lane.hand.id = 0; watchSigns(m.signs); },
  };

  /** A sign counts only when it is held for a moment, then released before the next one. */
  function watchSigns(names) {
    const now = performance.now(), on = conf.sign && names.includes(conf.sign);
    if (on) {
      sign.last = now;
      if (!sign.armed || (mode !== 'here' && mode !== 'gone')) return;
      if (!sign.hits++) sign.since = now;
      if (sign.hits >= 3 && now - sign.since > 600) { sign.armed = false; sign.hits = 0; post({ type: 'sign' }); }
    } else if (now - sign.last > 450) { sign.hits = 0; sign.armed = true; }
  }

  /** Send the helper only what it needs right now. */
  function feed(cam, frame, w, h) {
    if (!port || ai === 'failed' || ai === 'loading' || cam !== [...cams].at(-1)) return;
    const now = performance.now(), { state, look } = cam.engine;
    const free = l => !l.id || now - l.at > 5000;
    const shrink = width => { const c = frame.clone(), W = Math.min(w, width); return createImageBitmap(c, { resizeWidth: W, resizeHeight: Math.round(W * h / w) }).finally(() => c.close()); };
    const send = (l, pictures) => {
      const id = l.id = ++frameId; l.at = now;
      Promise.all(Object.values(pictures)).then(list => {
        const msg = { id }; Object.keys(pictures).forEach((k, i) => { msg[k] = list[i]; });
        if (msg.small && wantReset) { msg.reset = true; wantReset = false; }
        port.postMessage(msg, list);
      }).catch(() => { if (l.id === id) l.id = 0; });
    };
    const learn = state === 'here' && now - lastLearn > (ai === 'learning' ? 180 : nobody ? 300 : quality === 'rough' ? 600 : 1500);
    if ((learn || state === 'leaving' || state === 'arriving' || state === 'here' && look) && free(lane.see)) {
      if (learn) lastLearn = now;
      send(lane.see, learn ? { small: shrink(512), big: shrink(1280) } : { small: shrink(512) });
    }
    if (conf.sign && state !== 'leaving' && ai === 'ready' && now - lastSigns > (sign.hits || !sign.armed ? 120 : 300) && free(lane.hand)) { lastSigns = now; send(lane.hand, { hand: shrink(640) }); }
  }

  // ---- talk to the panel -------------------------------------------------
  const post = msg => document.dispatchEvent(new CustomEvent('poof:to-panel', { detail: JSON.stringify(msg) }));
  // The panel lives in another script world, so it gets the effect names from here.
  const catalog = { effects: FX.effects.map(({ id, name, sound }) => ({ id, name, sound })), looks: FX.looks.map(({ id, name }) => ({ id, name })) };
  const report = () => {
    const live = [...cams];
    post({
      type: 'state', catalog, ai, seen, quality, noFill, mode, saving, error, plateTime, cams: live.length,
      hasPlate: !!plate && live.every(c => !c.w || c.engine.plateFits(c.w, c.h)),
      // Almost nothing differed from the saved room: the photo probably has the person in it.
      inPhoto: ai === 'failed' && mode === 'gone' && !!plate && live.some(c => c.engine.plateFits(c.w, c.h) && c.engine.seen < 0.05),
      stale: ai === 'failed' && live.some(c => c.engine.coverage > 0.8),
    });
  };
  const fail = e => { const m = String(e?.message || e).slice(0, 200); if (m !== error) { error = m; console.warn('[Poof]', e); report(); } };

  // ---- one camera --------------------------------------------------------
  function addCamera(source) {
    const engine = new Engine();
    const reader = new MediaStreamTrackProcessor({ track: source, maxBufferSize: 2 }).readable.getReader();
    const generator = new MediaStreamTrackGenerator({ kind: 'video' });
    const writer = generator.writable.getWriter();
    const cam = { engine, w: 0, h: 0 }, outs = new Set();
    let open = true;

    if (plate) engine.setPlate(plate);
    engine.look = conf.look; engine.calm = conf.calm;
    engine.state = mode === 'gone' || mode === 'leaving' ? 'gone' : 'here'; // stay hidden if the camera restarts
    if (engine.state === 'gone') engine.play(conf.effect, 'out').catch(fail), engine.finish();

    const close = () => {
      if (!open) return;
      open = false; cams.delete(cam);
      source.stop(); reader.cancel().catch(() => {}); writer.close().catch(() => {});
      engine.dispose();
      if (!cams.size) { // stay hidden across a camera restart, but start fresh after leaving the call
        if (left || mode === 'arriving') mode = 'here';
        left = false;
      }
      report();
    };

    // The page must see a normal camera track, with the real label and settings.
    const dress = track => {
      const stop = track.stop, clone = track.clone;
      outs.add(track);
      const props = {
        stop() { stop.call(track); outs.delete(track); if (!outs.size) close(); },
        clone() { return dress(clone.call(track)); },
        getSettings: () => source.getSettings(),
        getCapabilities: () => source.getCapabilities(),
        getConstraints: () => source.getConstraints(),
        applyConstraints: c => source.applyConstraints(c),
      };
      for (const [k, value] of Object.entries(props)) Object.defineProperty(track, k, { value, configurable: true });
      for (const k of ['label', 'muted']) Object.defineProperty(track, k, { get: () => source[k], configurable: true });
      ours.add(track);
      return track;
    };
    for (const type of ['mute', 'unmute']) source.addEventListener(type, () => outs.forEach(t => t.dispatchEvent(new Event(type))));
    source.addEventListener('ended', () => { // camera unplugged or blocked
      const list = [...outs];
      list.forEach(t => t.stop());
      list.forEach(t => t.dispatchEvent(new Event('ended')));
    });

    const black = new OffscreenCanvas(16, 9);
    black.getContext('2d').fillRect(0, 0, 16, 9);

    const draw = frame => {
      const w = frame.displayWidth, h = frame.displayHeight, sized = cam.w !== w || cam.h !== h;
      cam.w = w; cam.h = h;
      engine.observe(frame, w, h);
      if (sized) report();
      feed(cam, frame, w, h);
      if (engine.needCheck && engine.state === 'here') { // compare a new room photo with the live view
        engine.needCheck = false;
        try { engine.render(frame, w, h); } catch (e) { fail(e); }
        report();
      }
      if (!engine.busy) return frame;
      const init = { timestamp: frame.timestamp, alpha: 'discard' };
      if (frame.duration) init.duration = frame.duration;
      try {
        return new VideoFrame(engine.render(frame, w, h), init);
      } catch (e) {
        fail(e);
        // Never show someone who believes they are hidden.
        return engine.state === 'here' ? frame : new VideoFrame(black, init);
      }
    };

    (async () => {
      try {
        while (open) {
          const { value: frame, done } = await reader.read();
          if (done) break;
          const out = draw(frame);
          if (out !== frame) frame.close();
          await writer.write(out);
        }
      } catch (e) { if (open) fail(e); }
      close();
    })();

    cams.add(cam);
    setTimeout(() => { if (open) try { engine.prepare(conf.effect); } catch (e) { fail(e); } }, 600);
    return dress(generator);
  }

  // ---- take over the camera ----------------------------------------------
  const ours = new WeakSet();
  const wrap = stream => {
    for (const t of stream.getVideoTracks()) {
      if (t.getSettings().displaySurface) continue; // screen share
      const mine = addCamera(t);
      stream.removeTrack(t); stream.addTrack(mine);
    }
    report();
    return stream;
  };
  const getUserMedia = MediaDevices.prototype.getUserMedia;
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    configurable: true, enumerable: true, writable: true,
    value: async function (constraints) {
      const stream = await getUserMedia.call(this, constraints);
      try { return wrap(stream); } catch (e) { fail(e); return stream; }
    },
  });
  const cloneStream = MediaStream.prototype.clone;
  MediaStream.prototype.clone = function () {
    return this.getTracks().some(t => ours.has(t)) ? new MediaStream(this.getTracks().map(t => t.clone())) : cloneStream.call(this);
  };

  // ---- commands ----------------------------------------------------------
  const each = fn => Promise.all([...cams].map(fn));
  const setPlate = c => { plate = c; for (const { engine } of cams) engine.setPlate(c); };

  const commands = {
    hello() {},
    noHelper() { if (ai === 'loading') ai = 'failed'; },
    relearn() { wantReset = true; lastLearn = 0; seen = 0; if (ai === 'ready') ai = 'learning'; },
    settings({ effect, look, calm, sign: name }) {
      if (name !== conf.sign) { conf.sign = name || ''; sign.hits = 0; }
      conf.effect = effect; conf.look = plate ? look || null : null; conf.wantLook = look || null; conf.calm = !!calm;
      for (const { engine } of cams) {
        engine.look = conf.look; engine.calm = conf.calm;
        try { engine.prepare(effect); if (conf.look) engine.prepare(conf.look); } catch (e) { fail(e); }
      }
    },
    async leave({ effect }) {
      if (mode !== 'here' || !cams.size) return;
      conf.effect = effect; mode = 'leaving'; report();
      await each(c => c.engine.play(effect, 'out'));
      if (mode === 'leaving') mode = 'gone';
    },
    left() { left = cams.size > 0; if (!cams.size) mode = 'here'; },
    async back() {
      if (mode !== 'gone') return;
      left = false;
      mode = 'arriving'; report();
      await each(c => c.engine.play(conf.effect, 'in'));
      if (mode === 'arriving') mode = 'here';
    },
    async savePlate() {
      const cam = [...cams].at(-1);
      if (!cam || saving || mode !== 'here') return;
      saving = true; report();
      const ok = await cam.engine.savePlate();
      saving = false;
      if (!ok) return fail('The camera sent no frames. Turn it on and try again.');
      error = ''; setPlate(cam.engine.plate); plateTime = Date.now();
      const blob = await plate.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
      const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
      post({ type: 'plate', url, time: plateTime });
    },
    async setPlate({ url, time }) {
      const bin = atob(url.split(',')[1]);
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(bin, c => c.charCodeAt(0))], { type: 'image/jpeg' }));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      c.getContext('2d').drawImage(bmp, 0, 0); bmp.close();
      setPlate(c); plateTime = time;
    },
    clearPlate() {
      plate = null; plateTime = 0; conf.look = conf.wantLook = null;
      for (const { engine } of cams) { engine.clearPlate(); engine.coverage = 0; }
    },
  };
  document.addEventListener('poof:to-page', async e => {
    let msg; try { msg = JSON.parse(e.detail); } catch { return; }
    if (!Object.hasOwn(commands, msg?.cmd)) return;
    try { await commands[msg.cmd](msg); } catch (err) { fail(err); }
    if (waiting && (mode === 'here' || mode === 'gone')) { const m = waiting; waiting = null; showRoom(m); }
    report();
  });
})();
