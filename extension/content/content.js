/* Poof: floating panel inside a meeting. Appears only once the camera is on. */
(() => {
  let host, controls, open = true;

  // Press the meeting's own Leave button. Works by icon or label; returns false if none is found.
  const hangup = () => {
    const icon = [...document.querySelectorAll('button i, button span')].find(n => n.textContent.trim() === 'call_end');
    const button = icon?.closest('button')
      || document.querySelector('#hangup-button, [data-tid="hangup-main-btn"], button[aria-label="Leave call"], button[aria-label="Leave"], [role="button"][aria-label="Leave the meeting"], button[aria-label="Disconnect"]');
    button?.click();
    return !!button;
  };

  const place = (x, y) => {
    const r = host.getBoundingClientRect();
    host.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
    host.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  };

  const drag = handle => handle.addEventListener('pointerdown', e => {
    if (e.button || e.composedPath().some(n => n.localName === 'button' && n !== handle)) return;
    const r = host.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    let moved = false;
    handle.setPointerCapture(e.pointerId);
    const move = ev => { if (moved || Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 4) { moved = true; place(ev.clientX - dx, ev.clientY - dy); } };
    const up = () => { handle.removeEventListener('pointermove', move); handle.dataset.moved = moved ? '1' : ''; };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up, { once: true });
  });

  const toggle = (want = !open) => {
    open = want;
    controls.root.dataset.open = open;
    place(parseFloat(host.style.left) || 16, parseFloat(host.style.top) || 72);
  };

  const mount = catalog => {
    host = document.createElement('poof-panel');
    host.style.cssText = 'all:initial;position:fixed;left:16px;top:72px;z-index:2147483646';
    const shadow = host.attachShadow({ mode: 'closed' });
    controls = PoofControls.create(shadow, catalog, { floating: true, hangup, onToggle: toggle });
    drag(controls.header); drag(controls.pill);
    controls.root.dataset.open = open;
    addEventListener('resize', () => { if (host.isConnected) place(host.offsetLeft, host.offsetTop); });
    return controls;
  };

  // Mount lazily: the first message from the camera hook tells us a camera is live.
  document.addEventListener('poof:to-panel', e => {
    let msg; try { msg = JSON.parse(e.detail); } catch { return; }
    if (msg.type === 'state' && msg.cams > 0 && !controls) mount(msg.catalog);
    if (!controls) return;
    if (msg.type === 'state') {
      const show = msg.cams > 0 || msg.mode === 'gone';
      if (show && !host.isConnected) document.documentElement.append(host);
      if (!show && host.isConnected) host.remove();
    }
    controls.receive(msg);
  });

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!controls || !host.isConnected) return;
    if (m.poof === 'panel') toggle();
    else if (m.poof === 'vanish') controls.toggleVanish();
    else return;
    reply(true);
  });
})();
