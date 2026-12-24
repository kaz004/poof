/* Poof: small synthesised sounds. No audio files. */
(() => {
  let ctx, out, tap;
  const ready = () => {
    if (!ctx) {
      ctx = new AudioContext();
      out = ctx.createGain(); out.gain.value = 0.5;
      const lim = ctx.createDynamicsCompressor();
      out.connect(lim).connect(ctx.destination);
      tap = ctx.createMediaStreamDestination(); lim.connect(tap);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };
  const env = (g, at, dur, peak, attack = 0.01) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + Math.min(attack, dur / 2));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  };
  const tone = (at, dur, f0, f1, peak = 0.3, type = 'sine', attack) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, dur, peak, attack); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
  };
  let noiseBuf;
  const noise = (at, dur, f0, f1, peak = 0.3, type = 'bandpass', q = 1, attack) => {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + at;
    s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, dur, peak, attack); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + dur + 0.05);
  };
  const sounds = {
    zap() { tone(0, 0.6, 180, 1900, 0.16, 'sawtooth', 0.4); noise(0.55, 0.5, 5000, 400, 0.5); tone(0.6, 0.35, 1400, 90, 0.3); },
    dust() { noise(0, 2.9, 900, 4200, 0.35, 'bandpass', 0.7, 0.7); tone(0, 1.4, 90, 45, 0.25); },
    portal() { noise(0, 2.3, 1800, 700, 0.4, 'bandpass', 3, 0.3); tone(0, 2.3, 110, 220, 0.14, 'sawtooth', 0.5); },
    glitch() { for (let i = 0; i < 16; i++) tone(i * 0.09 + Math.random() * 0.03, 0.06, 120 + Math.random() * 2200, 90 + Math.random() * 900, 0.13, 'square'); },
    beam() { [523, 659, 784, 1047].forEach((f, i) => tone(i * 0.12, 2.2 - i * 0.12, f, f * 1.5, 0.09, 'sine', 0.6)); noise(0, 2.4, 6000, 9000, 0.08, 'highpass', 1, 1); },
    suck() { tone(0, 2.5, 260, 32, 0.4, 'sine', 0.8); noise(0, 2.4, 300, 3000, 0.3, 'bandpass', 2, 2); },
    puff() { noise(0, 0.8, 1600, 200, 0.8, 'lowpass', 1, 0.01); tone(0, 0.25, 160, 50, 0.5); },
    bits() { for (let i = 0; i < 14; i++) { const f = 1200 * 0.86 ** i; tone(0.3 + i * 0.11, 0.09, f, f, 0.12, 'square'); } },
    tvoff() { tone(0, 0.4, 9000, 200, 0.12); noise(0, 0.15, 3000, 500, 0.4); tone(0.35, 0.5, 90, 40, 0.3); },
    dropout() { tone(0.2, 0.18, 480, 480, 0.2); tone(0.45, 0.3, 320, 320, 0.2); },
    rocket() { noise(0.6, 1.1, 700, 5200, 0.35, 'bandpass', 4, 0.2); [1.8, 2.1, 2.35].forEach(t => { noise(t, 0.9, 1200, 120, 0.8, 'lowpass', 1, 0.005); noise(t + 0.12, 0.7, 6000, 7000, 0.12, 'highpass', 1); }); },
    chime() { [784, 988, 1175, 1568, 1319].forEach((f, i) => tone(i * 0.28, 1.4, f, f, 0.12)); },
    scribble() { for (let i = 0; i < 16; i++) noise(i * 0.19, 0.16, i % 2 ? 2600 : 3400, i % 2 ? 3400 : 2600, 0.22, 'bandpass', 2, 0.05); },
    tick() { tone(0, 0.08, 880, 880, 0.15); },
    done() { tone(0, 0.12, 660, 660, 0.15); tone(0.13, 0.2, 990, 990, 0.15); },
  };
  globalThis.PoofSound = {
    play(name) { try { ready(); sounds[name]?.(); } catch { /* sound is optional */ } },
    /** An audio track with everything we play, for recordings. */
    track() { ready(); return tap.stream.getAudioTracks()[0].clone(); },
  };
})();
