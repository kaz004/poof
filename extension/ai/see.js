/* Poof: finds the person in each frame, and learns the room behind them. */
import { ImageSegmenter } from './vendor/vision_bundle.mjs';
import { start, tick, blank } from './task.js';

const model = start(ImageSegmenter, './models/person.tflite', { outputConfidenceMasks: true, outputCategoryMask: false });
model.then(s => { findPerson(s, blank(512, 288)); postMessage({ type: 'ready' }); })
  .catch(e => postMessage({ type: 'failed', error: String(e?.message || e) }));

const queue = []; let running = false;
onmessage = async ({ data }) => {
  if (data.filled) return useFill(data);
  queue.push(data);
  if (running) return;
  running = true;
  while (queue.length) await frame(queue.shift());
  running = false;
};

async function frame({ id, small, big, reset }) {
  const reply = { type: 'person', id };
  try {
    const segmenter = await model;
    if (reset) room = null;
    const m = findPerson(segmenter, small);
    Object.assign(reply, { mask: m.data, w: m.w, h: m.h });
    postMessage(reply);
    if (big) { const seen = learnRoom(big, m); postMessage({ type: 'seen', seen, empty: room.empty }); }
  } catch (e) { postMessage({ ...reply, error: String(e?.message || e) }); }
  small.close(); big?.close();
}

/** Person mask, 0 to 255. Class 0 is background; hair, skin, clothes and things worn are the person. */
function findPerson(segmenter, bmp) {
  let out;
  segmenter.segmentForVideo(bmp, tick(), r => {
    const bg = r.confidenceMasks[0], f = bg.getAsFloat32Array(), data = new Uint8Array(f.length);
    for (let i = 0; i < f.length; i++) data[i] = 255 * (1 - f[i]);
    out = { data, w: bg.width, h: bg.height };
  });
  return out;
}

// ---- learn the room -------------------------------------------------------
const SURE = 3;   // times a spot must be seen without the person before it is trusted
const CELL = 4;   // the grown mask is kept in blocks of this many mask pixels
const S = 512;    // picture size of the fill model
const SW = 384;   // width of the room inside that picture
let room = null, drawing = false;

const newRoom = (w, h) => ({
  w, h, n: 0, skip: new Uint8Array(w * h), proof: new Uint8Array(w * h), odd: new Uint8Array(w * h), at: new Float32Array(w * h), tidied: 0, redo: 0, changed: 0, // skip: parts of a chair, see tidy(). proof: times seen with nobody in view.
  // odd: times in a row that a known spot looked different
  colour: new Float32Array(w * h * 3), count: new Uint8Array(w * h),
  gain: [1, 1, 1], lift: [0, 0, 0], empty: false, whole: false, // how the light changed since the hidden part was drawn
  fill: null, blend: null, smart: false, // the drawn part, and how much of it to use at each spot
 asked: null, askedAt: -1e9, hiddenThen: 1, sentAt: -1e9, sent: 0,
  view: new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }),
});

/** Blocks that hold the person or lie close to them: hair wisps, fingers and soft shadows are not learned as room. */
function nearPerson({ data, w, h }) {
  const W = Math.ceil(w / CELL), H = Math.ceil(h / CELL), a = new Uint8Array(W * H), r = Math.max(2, Math.round(W * 0.035));
  for (let y = 0; y < h; y++) for (let x = 0, o = (y / CELL | 0) * W; x < w; x++) if (data[y * w + x] > 38) a[o + (x / CELL | 0)] = 1;
  const grow = (from, r) => {
    const b = new Uint8Array(W * H), c = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (from[y * W + x]) b.fill(1, y * W + Math.max(0, x - r), y * W + Math.min(W, x + r + 1));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (b[y * W + x]) for (let k = Math.max(0, y - r), e = Math.min(H - 1, y + r); k <= e; k++) c[k * W + x] = 1;
    return c;
  };
  const c = grow(a, r), shade = grow(c, r * 2);
  return { c, shade, W, H, empty: a.reduce((n, v) => n + v, 0) < W * H * 0.004 };
}

function learnRoom(bmp, m) {
  const w = bmp.width, h = bmp.height;
  if (!room || room.w !== w || room.h !== h) room = newRoom(w, h);
  let r = room;
  r.view.drawImage(bmp, 0, 0);
  const px = r.view.getImageData(0, 0, w, h).data, near = nearPerson(m);
  const col = Int32Array.from({ length: w }, (_, x) => Math.min(near.W - 1, x * m.w / w / CELL | 0));
  const row = Int32Array.from({ length: h }, (_, y) => Math.min(near.H - 1, y * m.h / h / CELL | 0) * near.W);

  // Cameras change brightness and colour by themselves. Find out how, from spots that are not near the person.
  const spots = [];
  for (let y = 0; y < h; y += 5) for (let x = y % 7; x < w; x += 7) if (r.count[y * w + x] >= SURE && !near.shade[row[y] + col[x]]) spots.push(y * w + x);
  const c = r.colour, n = r.count, gain = [1, 1, 1], lift = [0, 0, 0];
  let off = 0;
  if (spots.length > 300) {
    for (let p = 0; p < 3; p++) {
      // Fit new = gain * old + lift, then again without the spots that really changed.
      for (let round = 0; round < 3; round++) {
        let k = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
        for (const i of spots) {
          const x = c[i * 3 + p], y = px[i * 4 + p];
          if (y > 250 || x > 250 || round && Math.abs(y - gain[p] * x - lift[p]) > (round > 1 ? 14 : 30)) continue;
          k++; sx += x; sy += y; sxx += x * x; sxy += x * y;
        }
        if (k < 150) break;
        const v = sxx - sx * sx / k, g = v > k * 60 ? (sxy - sx * sy / k) / v : sy / Math.max(sx, 1);
        gain[p] = Math.min(1.6, Math.max(0.6, g)); lift[p] = (sy - gain[p] * sx) / k;
      }
      for (const i of spots) off += Math.abs(px[i * 4 + p] - gain[p] * c[i * 3 + p] - lift[p]);
    }
    off /= spots.length * 3;
    if (off > 22) { postMessage({ type: 'moved' }); room = Object.assign(newRoom(w, h), { view: r.view }); bmp = r.view.canvas; return learnRoom(bmp, m); }
    // The whole room follows the light together, seen or hidden. Otherwise the hidden part would show as a shape.
    for (let i = 0; i < c.length; i += 3) for (let p = 0; p < 3; p++) c[i + p] = c[i + p] * gain[p] + lift[p];
    for (let p = 0; p < 3; p++) { r.gain[p] *= gain[p]; r.lift[p] = r.lift[p] * gain[p] + lift[p]; }
  }

  let known = 0;
  const now = performance.now() / 1000;
  r.empty = near.empty;
  let inView = 0, differ = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0, o = row[y]; x < w; x++, i++) {
    const j = i * 3, q = i * 4, cell = o + col[x];
    // Beside the person their shadow falls on the wall, so keep an earlier, cleaner view if there is one.
    if (near.empty) r.skip[i] = 0;
    if (!near.c[cell] && !r.skip[i]) {
      const change = n[i] ? Math.abs(px[q] - c[j]) + Math.abs(px[q + 1] - c[j + 1]) + Math.abs(px[q + 2] - c[j + 2]) : 0;
      r.at[i] = now;
      // Seen with nobody in view: keep that one complete picture. Mixing in newer bits would leave cuts in things that moved.
      if (r.proof[i] >= SURE && !near.empty) { inView++; if (change > 90) differ++; known++; continue; }
      if (near.shade[cell] && n[i] >= SURE && change <= 60) { r.odd[i] = 0; known++; continue; }
      // A known spot that looks different: wait a little, it may be a passing hand. If it stays so, the room changed.
      if (change > (near.shade[cell] ? 60 : 90) && n[i] >= SURE) {
        if (++r.odd[i] < (r.proof[i] >= SURE ? 3 : 2)) { known++; continue; }
        n[i] = r.proof[i] = 0;
      } else if (change > 90) n[i] = 0;
      r.odd[i] = 0;
      if (near.empty && r.proof[i] < 9) r.proof[i]++;
      const t = 1 / Math.min(n[i] + 1, near.empty ? 3 : 6);
      c[j] += (px[q] - c[j]) * t; c[j + 1] += (px[q + 1] - c[j + 1]) * t; c[j + 2] += (px[q + 2] - c[j + 2]) * t;
      if (n[i] < 200) n[i]++;
    }
    if (n[i] >= SURE) known++;
  }
  r.n++;
  // Much of the room looks different for a while: it really changed, so learn it again.
  r.changed = differ > inView * 0.2 && inView > n.length * 0.1 ? r.changed + 1 : 0;
  if (r.changed > 4) { r.proof.fill(0); r.changed = 0; }
  if (r.n > SURE + 1 && !near.empty && now - r.tidied > 2) { r.tidied = now; known -= tidy(r, now); }
  const seen = known / n.length;
  if (r.n > SURE + 1 && seen > 0.08) publish(r, 1 - seen);
  return seen;
}

/** The chair you sit on sticks out beside you. Only that part can be seen, so it would stay behind as a cut-off piece.
    Find such pieces and forget them: they leave together with you. Returns how many spots were forgotten. */
function tidy(r, now) {
  const { w, h, colour: c, count: n } = r, f = Math.max(1, Math.round(w / 320)), W = Math.floor(w / f), H = Math.floor(h / f), M = W * H;
  const kind = new Uint8Array(M), proven = new Uint8Array(M), col = new Float32Array(M * 3), list = [[], [], []]; // kind: 0 hidden, 1 in view, 2 seen before but hidden now
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const i = (y * f + (f >> 1)) * w + x * f + (f >> 1);
    if (n[i] < SURE) continue;
    kind[o] = now - r.at[i] > 1.5 ? 2 : 1; proven[o] = r.proof[i] >= SURE;
    for (let p = 0; p < 3; p++) { col[o * 3 + p] = c[i * 3 + p]; list[p].push(c[i * 3 + p]); }
  }
  if (list[0].length < M * 0.08) return 0;
  const wall = list.map(v => v.sort((a, b) => a - b)[v.length >> 1]);
  const far = (o, a, b, d) => Math.abs(col[o * 3] - a) + Math.abs(col[o * 3 + 1] - b) + Math.abs(col[o * 3 + 2] - d);
  const gone = new Uint8Array(M);
  let big = false;
  for (const old of [false, true]) { // first pieces that touch the hidden part, then old pieces the view has moved on from
    const done = new Uint8Array(M);
    for (let s = 0; s < M; s++) {
      if (done[s] || !kind[s] || gone[s] || old && kind[s] !== 2) continue;
      done[s] = 1;
      if (far(s, ...wall) < 90) continue;
      const part = [s], sum = [col[s * 3], col[s * 3 + 1], col[s * 3 + 2]];
      let cut = 0, rim = 0;
      for (let k = 0; k < part.length; k++) {
        const o = part[k], x = o % W, m = k + 1;
        for (const [q, inside] of [[o - 1, x > 0], [o + 1, x < W - 1], [o - W, o >= W], [o + W, o < M - W]]) {
          if (!inside) continue;
          const same = kind[q] && !(old && kind[q] !== 2) && far(q, col[o * 3], col[o * 3 + 1], col[o * 3 + 2]) < 36 && far(q, sum[0] / part.length, sum[1] / part.length, sum[2] / part.length) < 75;
          if (same) { if (!done[q]) { done[q] = 1; part.push(q); for (let p = 0; p < 3; p++) sum[p] += col[q * 3 + p]; } continue; }
          if (old) { if (kind[q] === 1) { rim++; if (far(q, col[o * 3], col[o * 3 + 1], col[o * 3 + 2]) > 90) cut++; } }
          else { rim++; if (!kind[q] || gone[q]) cut++; }
        }
      }
      const size = part.length, sure = part.reduce((k, o) => k + proven[o], 0) > size / 2;
      if (size > M * 0.2) continue;
      if (sure) continue;
      if (old) { if (size < 12 || cut < 8 || cut < rim * 0.7) continue; }
      else if (size < 40) { if (cut < 2 || cut < rim * 0.4) continue; }
      else {
        if (cut < 8 || cut < rim * 0.3) continue;
        // A chair goes on downwards behind the person. A shelf or a picture has wall below it.
        const low = new Int32Array(W).fill(-1); let columns = 0, down = 0;
        for (const o of part) low[o % W] = Math.max(low[o % W], o / W | 0);
        for (let x = 0; x < W; x++) if (low[x] >= 0) { columns++; let y = low[x] + 1; while (y < H && (!kind[y * W + x] || gone[y * W + x] || far(y * W + x, ...wall) >= 90)) y++; if (y >= H) down++; }
        if (down < columns * 0.6) continue;
      }
      if (size >= 40) big = true;
      for (const o of part) gone[o] = 1;
    }
  }
  // Forget them, with a small margin for soft edges.
  let count = 0; const shown = [];
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    if (!gone[o]) continue;
    for (let Y = Math.max(0, y - 3) * f, e = Math.min(h, (y + 4) * f); Y < e; Y++) for (let X = Math.max(0, x - 3) * f, z = Math.min(w, (x + 4) * f); X < z; X++) {
      const i = Y * w + X;
      if (r.skip[i] && n[i] < SURE) continue;
      if (n[i] >= SURE) { count++; if (r.blend && r.blend[i] < 255) shown.push(i); }
      n[i] = r.proof[i] = 0; r.skip[i] = 1;
    }
  }
  if (!shown.length) return count;
  if (big && r.redo < 5) { r.redo++; r.fill = null; r.asked = null; r.smart = false; r.sent = 0; r.sentAt = -1e9; r.id = Math.random(); } // draw it again without them
  else { // a small bit: paint it over with the colours around it
    const at = smooth(r);
    for (const i of shown) { r.blend[i] = 255; for (let p = 0; p < 3; p++) r.fill[i * 4 + p] = (at(i % w, i / w | 0, p) - r.lift[p]) / r.gain[p]; }
    r.sentAt = Math.min(r.sentAt, performance.now() - 4000);
  }
  return count;
}

/** Send the room without the person. Spots never seen come from the fill. */
function publish(r, hidden) {
  const t = performance.now(), whole = hidden < 0.002;
  if (!whole && (!r.fill || !r.asked && t - r.askedAt > 25000 && hidden < r.hiddenThen * 0.9)) askFill(r, hidden);
  if (whole !== r.whole) { r.whole = whole; r.sent = 0; }
  if (t - r.sentAt < (r.empty ? 700 : r.sent < 8 ? 1500 : 5000)) return;
  r.sentAt = t; r.sent++;
  // Newly seen spots wait for the next drawing, so real and drawn parts always fit together.
  const img = new ImageData(r.w, r.h), d = img.data, c = r.colour, f = r.fill, mix = r.blend, { gain, lift } = r, grain = whole ? 0 : roughness(r);
  for (let i = 0, j = 0, q = 0; i < r.count.length; i++, j += 3, q += 4) {
    const m = whole ? 0 : mix[i] / 255, k = 1 - m, z = m && grain ? (Math.random() + Math.random() + Math.random() - 1.5) * 2 * grain * m : 0;
    for (let p = 0; p < 3; p++) d[q + p] = m ? c[j + p] * k + (f[q + p] * gain[p] + lift[p]) * m + z : c[j + p];
    d[q + 3] = 255;
  }
  const quality = whole ? 'real' : r.smart ? 'drawn' : 'rough';
  createImageBitmap(img).then(plate => postMessage({ type: 'plate', plate, quality }, [plate]));
}

/** How grainy the real part of the picture is, so the drawn part can match and not look like a smooth patch. */
function roughness({ w, h, colour: c, count: n }) {
  const list = [];
  for (let y = 3; y < h; y += 9) for (let x = 2; x < w - 2; x += 11) {
    const i = y * w + x;
    if (n[i - 1] >= SURE && n[i] >= SURE && n[i + 1] >= SURE) list.push(Math.abs(c[i * 3 + 1] - (c[i * 3 - 2] + c[i * 3 + 4]) / 2));
  }
  return list.length > 200 ? Math.min(6, list.sort((a, b) => a - b)[list.length >> 1] * 1.21) : 0;
}

/** First a smooth guess at once, then ask the fill model for a proper one. */
function askFill(r, hidden) {
  const { w, h, colour: c, count: n } = r, full = new ImageData(w, h), d = full.data;
  const at = smooth(r);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const q = i * 4;
    if (n[i] >= SURE) { d[q] = c[i * 3]; d[q + 1] = c[i * 3 + 1]; d[q + 2] = c[i * 3 + 2]; }
    else { d[q] = at(x, y, 0); d[q + 1] = at(x, y, 1); d[q + 2] = at(x, y, 2); }
    d[q + 3] = 255;
  }
  const unseen = Uint8Array.from(n, v => v < SURE ? 255 : 0);
  if (!r.fill) { r.fill = d; r.blend = unseen; r.gain = [1, 1, 1]; r.lift = [0, 0, 0]; }

  // LaMa loses the colours when the hidden part is large in pixels, so show it a small picture and mirror the rest.
  const H = Math.min(S, Math.round(SW * h / w)), g = new OffscreenCanvas(SW, H).getContext('2d', { willReadFrequently: true });
  const whole = new OffscreenCanvas(w, h); whole.getContext('2d').putImageData(full, 0, 0);
  g.imageSmoothingQuality = 'high'; g.drawImage(whole, 0, 0, SW, H);
  const px = g.getImageData(0, 0, SW, H).data, hid = new Uint8Array(SW * H), image = new Uint8Array(S * S * 3), hole = new Uint8Array(S * S);
  for (let y = 0; y < h; y++) for (let x = 0, Y = Math.min(H - 1, y * H / h | 0); x < w; x++) if (n[y * w + x] < SURE) hid[Y * SW + Math.min(SW - 1, x * SW / w | 0)] = 1;
  const mirror = (v, size) => { v %= 2 * size; return v < size ? v : 2 * size - 1 - v; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = mirror(x, SW), Y = mirror(y, H), o = Y * SW + X, i = y * S + x;
    for (let k = 0; k < 3; k++) image[i + k * S * S] = px[o * 4 + k];
    hole[i] = hid[o] || hid[o - (X > 0)] || hid[o + (X < SW - 1)] || hid[o - SW * (Y > 0)] || hid[o + SW * (Y < H - 1)];
  }
  if (drawing) return; // useFill() asks again when the running one is back
  drawing = true;
  r.asked = { H, hid, unseen, gain: [...r.gain], lift: [...r.lift] }; r.askedAt = performance.now(); r.hiddenThen = hidden;
  postMessage({ type: 'fill', room: r.id ??= Math.random(), image, hole }, [image.buffer, hole.buffer]);
}

function useFill({ room: id, filled }) {
  const r = room;
  drawing = false;
  if (!r) return;
  if (r.id !== id || !r.asked) { // the camera or the chair moved since: draw the new view
    if (r.fill && !r.smart) { r.fill = null; askFill(r, r.hiddenThen); }
    return;
  }
  const { H, hid, unseen, gain, lift } = r.asked;
  r.asked = null;
  if (!(filled instanceof Uint8Array)) return;
  const img = new ImageData(S, S);
  for (let i = 0; i < S * S; i++) { for (let k = 0; k < 3; k++) img.data[i * 4 + k] = filled[i + k * S * S]; img.data[i * 4 + 3] = 255; }
  const small = new OffscreenCanvas(S, S); small.getContext('2d').putImageData(img, 0, 0);
  const g = new OffscreenCanvas(r.w, r.h).getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, SW, H, 0, 0, r.w, r.h);
  r.fill = keepTint(r, g.getImageData(0, 0, r.w, r.h).data);
  // Fade the drawn part into the real room over a few pixels.
  const edge = new ImageData(SW, H);
  for (let i = 0; i < SW * H; i++) edge.data[i * 4 + 3] = hid[i] * 255;
  const e = new OffscreenCanvas(SW, H); e.getContext('2d').putImageData(edge, 0, 0);
  g.clearRect(0, 0, r.w, r.h); g.filter = `blur(${Math.round(r.w / 200)}px)`; g.drawImage(e, 0, 0, r.w, r.h);
  const soft = g.getImageData(0, 0, r.w, r.h).data;
  r.blend = unseen.map((v, i) => v || Math.min(255, soft[i * 4 + 3] * 2));
  // Only keep the change of light since the picture was sent.
  for (let p = 0; p < 3; p++) { r.gain[p] /= gain[p]; r.lift[p] -= lift[p] * r.gain[p]; }
  r.smart = true; r.sentAt = -1e9; r.sent = 0;
  let known = 0; for (let i = 0; i < r.count.length; i++) if (r.count[i] >= SURE) known++;
  publish(r, 1 - known / r.count.length); // also reaches someone who is already hidden
}

/** The model sometimes adds a faint tint, such as green on a grey wall. Allow only tints that the real room has. */
function keepTint({ w, h, colour: c, count: n }, d) {
  const red = [], blue = [];
  for (let i = 0; i < n.length; i += 37) if (n[i] >= SURE) { red.push(c[i * 3] - c[i * 3 + 1]); blue.push(c[i * 3 + 2] - c[i * 3 + 1]); }
  if (red.length < 200) return d;
  const range = v => { v.sort((a, b) => a - b); return [v[v.length * 0.02 | 0], v[v.length * 0.98 | 0]]; };
  const [r0, r1] = range(red), [b0, b1] = range(blue);
  for (let q = 0; q < d.length; q += 4) {
    const R = d[q], G = d[q + 1], B = d[q + 2], u = Math.min(r1, Math.max(r0, R - G)), v = Math.min(b1, Math.max(b0, B - G));
    if (u === R - G && v === B - G) continue;
    const g = 0.299 * R + 0.587 * G + 0.114 * B - 0.299 * u - 0.114 * v; // same brightness, new tint
    d[q] = g + u; d[q + 1] = g; d[q + 2] = g + v;
  }
  return d;
}

/** A smooth surface stretched over the hidden part, from coarse to fine. */
function smooth({ w, h, colour, count }) {
  let last = null;
  for (const [f, steps] of [[40, 300], [20, 150], [10, 80], [5, 40]]) {
    const W = Math.floor(w / f), H = Math.floor(h / f), M = W * H, col = new Float32Array(M * 3), known = new Uint8Array(M);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let k = 0, r = 0, g = 0, b = 0;
      for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const q = (y * f + j) * w + x * f + i; if (count[q] >= SURE) { k++; r += colour[q * 3]; g += colour[q * 3 + 1]; b += colour[q * 3 + 2]; } }
      const o = y * W + x;
      if (k > f * f / 2) { known[o] = 1; col[o] = r / k; col[o + M] = g / k; col[o + 2 * M] = b / k; }
    }
    for (let p = 0; p < 3; p++) {
      let mean = 0, n = 0;
      if (!last) for (let i = 0; i < M; i++) if (known[i]) { mean += col[p * M + i]; n++; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!known[y * W + x]) col[p * M + y * W + x] = last ? last((x + 0.5) * f - 0.5, (y + 0.5) * f - 0.5, p) : mean / Math.max(n, 1);
      for (let s = 0; s < steps; s++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (known[y * W + x]) continue;
        const o = p * M + y * W + x;
        col[o] = (col[x ? o - 1 : o] + col[x < W - 1 ? o + 1 : o] + col[y ? o - W : o] + col[y < H - 1 ? o + W : o]) / 4;
      }
    }
    last = (x, y, p) => {
      const u = Math.min(W - 1, Math.max(0, (x + 0.5) / f - 0.5)), v = Math.min(H - 1, Math.max(0, (y + 0.5) / f - 0.5));
      const i = Math.min(W - 2, u | 0), j = Math.min(H - 2, v | 0), s = u - i, t = v - j, o = p * M + j * W + i;
      return (col[o] * (1 - s) + col[o + 1] * s) * (1 - t) + (col[o + W] * (1 - s) + col[o + W + 1] * s) * t;
    };
  }
  return last;
}
