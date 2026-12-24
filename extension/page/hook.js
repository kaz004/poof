/* Poof: sits between the camera and the page. Runs in the page's own world, before its scripts.
   When no effect is on, camera frames pass through untouched. Nothing leaves the browser. */
(() => {
  const Engine = globalThis.PoofEngine, FX = globalThis.PoofFX, md = navigator.mediaDevices;
  delete globalThis.PoofEngine; delete globalThis.PoofFX;
  if (!md || !Engine) return;

  const cams = new Set();
  const conf = { effect: 'teleport', look: null, calm: true };
  let mode = 'here', plate = null, plateTime = 0, saving = false, left = false, error = '';

  // ---- talk to the panel -------------------------------------------------
  const post = msg => document.dispatchEvent(new CustomEvent('poof:to-panel', { detail: JSON.stringify(msg) }));
  // The panel lives in another script world, so it gets the effect names from here.
  const catalog = { effects: FX.effects.map(({ id, name, sound }) => ({ id, name, sound })), looks: FX.looks.map(({ id, name }) => ({ id, name })) };
  const report = () => {
    const live = [...cams];
    post({
      type: 'state', catalog, mode, saving, error, plateTime, cams: live.length,
      hasPlate: !!plate && live.every(c => !c.w || c.engine.plateFits(c.w, c.h)),
      // Almost nothing differed from the saved room: the photo probably has the person in it.
      inPhoto: mode === 'gone' && !!plate && live.some(c => c.engine.plateFits(c.w, c.h) && c.engine.seen < 0.05),
      stale: live.some(c => c.engine.coverage > 0.8),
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
    settings({ effect, look, calm }) {
      conf.effect = effect; conf.look = plate ? look || null : null; conf.calm = !!calm;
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
      plate = null; plateTime = 0; conf.look = null;
      for (const { engine } of cams) { engine.clearPlate(); engine.coverage = 0; }
    },
  };
  document.addEventListener('poof:to-page', async e => {
    let msg; try { msg = JSON.parse(e.detail); } catch { return; }
    if (!Object.hasOwn(commands, msg?.cmd)) return;
    try { await commands[msg.cmd](msg); } catch (err) { fail(err); }
    report();
  });
})();
