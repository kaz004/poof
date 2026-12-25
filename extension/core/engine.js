/* Poof: WebGL engine. Takes camera frames, draws effects. Never touches the network. */
(() => {
  const FX = globalThis.PoofFX;
  const QUAD_VS = `#version 300 es
uniform float uFlip; out vec2 uv;
void main(){
  vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2));
  uv = vec2(p.x, mix(p.y, 1.-p.y, uFlip));
  gl_Position = vec4(p*2.-1., 0., 1.);
}`;
  // Person mask: whatever differs from the saved empty background.
  const DIFF_FS = FX.HEAD + `uniform float uHas;
vec3 ycc(vec3 c){ float y=luma(c); return vec3(y,(c.b-y)*.56,(c.r-y)*.71); }
void main(){
  if (uHas < .5) { // no saved background: assume a head-and-shoulders shape
    vec2 d=(uv-vec2(.5,.42))*vec2(uRes.x/uRes.y,1.);
    float head=ss(.23,.17,length(d*vec2(1.15,1.))), body=ss(.52,.44,length((uv-vec2(.5,1.08))*vec2(uRes.x/uRes.y*.92,1.)));
    o=vec4(max(head,body)); return;
  }
  vec3 s=vec3(0.); vec2 e=1.5/uRes;
  for(int i=0;i<4;i++){ vec2 k=vec2(i%2==0?-1.:1., i<2?-1.:1.)*e; s+=ycc(F(uv+k))-ycc(P(uv+k)); }
  s*=.25;
  o=vec4(ss(.045,.13,length(s.yz)*2.3+abs(s.x)*.75));
}`;
  // Person mask from the detector: sharpen its soft 256px edges along the edges in the picture.
  const PERSON_FS = FX.HEAD + `uniform sampler2D uX;
void main(){
  vec3 c=F(uv); float s=0., w=0.; vec2 e=2.2/vec2(textureSize(uX,0));
  for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){
    vec2 k=vec2(x,y)*.5*e; vec3 d=F(uv+k)-c;
    float a=exp(-dot(d,d)*60.-float(x*x+y*y)*.12); s+=a*textureLod(uX,uv+k,0.).r; w+=a; }
  o=vec4(ss(.22,.62,s/w));
}`;
  const BLUR_FS = FX.HEAD + `uniform sampler2D uX; uniform vec2 uDir; uniform float uFinal;
void main(){
  float s=0., w=0.;
  for(int i=-4;i<=4;i++){ float k=exp(-float(i*i)/9.); s+=k*textureLod(uX,uv+uDir*float(i),0.).r; w+=k; }
  s/=w; o=vec4(uFinal>.5?ss(.3,.56,s):s);
}`;
  const COPY_FS = FX.HEAD + `uniform sampler2D uX; void main(){ o=textureLod(uX,uv,0.); }`;
  const MW = 512, MH = 288, BW = 32, BH = 18, GRID = 224 * 126;

  class PoofEngine {
    constructor(canvas) {
      this.canvas = canvas || new OffscreenCanvas(640, 360);
      this.state = 'here';           // here | leaving | gone | arriving
      this.effect = null;            // effect being played, or held while gone
      this.look = null;
      this.calm = true;
      this.anim = null;
      this.box = [0.5, 0.6, 0.25, 0.4];
      this.boxFresh = false;
      this.person = null;            // latest mask from the detector: { data, w, h }
      this.personDirty = false;
      this.plate = null;             // canvas with the empty background
      this.plateDirty = false;
      this.capture = null;
      this.gain = [1, 1, 1];
      this.coverage = 0;             // share of the frame that differs from the saved room
      this.seen = 0;                 // the most coverage seen during the last exit
      this.needCheck = false;
      this.t0 = performance.now();
      this.tick = 0;
      this.onlost = e => { e.preventDefault(); this.gl = null; };
      this.canvas.addEventListener('webglcontextlost', this.onlost);
    }

    init() {
      const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, desynchronized: false });
      if (!gl) throw new Error('WebGL2 is not available in this browser');
      if (gl.isContextLost()) throw new Error('Graphics context was lost');
      this.gl = gl;
      this.programs = {};
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      const tex = (w, h) => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
          [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        return t;
      };
      const target = (w, h) => {
        const t = tex(w, h), f = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { t, f, w, h };
      };
      this.tex = { F: tex(1, 1), P: tex(1, 1), S: tex(1, 1), X: tex(1, 1) };
      this.personDirty = !!this.person;
      this.mask = target(MW, MH);
      this.tmp = target(MW, MH);
      this.tiny = target(BW, BH);
      this.plateDirty = !!this.plate;
      this.fallback = new OffscreenCanvas(20, 12);
    }

    program(key, vs, fs) {
      if (this.programs[key]) return this.programs[key];
      const gl = this.gl, p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${key}: ${gl.getShaderInfoLog(s)}`);
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${key}: ${gl.getProgramInfoLog(p)}`);
      const loc = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const n = gl.getActiveUniform(p, i).name; loc[n] = gl.getUniformLocation(p, n);
      }
      return (this.programs[key] = { p, loc });
    }

    /** Compile an effect before it is needed, so its first frame does not stutter. */
    prepare(id) {
      if (!this.gl) this.init();
      const gl = this.gl;
      // Drawing once into a tiny target makes the graphics driver finish its own compile too.
      const warm = (p, points) => { this.use(p); this.draw(this.tiny); if (points) gl.drawArrays(gl.POINTS, 0, 64); };
      this.program('diff', QUAD_VS, DIFF_FS); this.program('person', QUAD_VS, PERSON_FS); this.program('blur', QUAD_VS, BLUR_FS); this.program('copy', QUAD_VS, COPY_FS);
      const e = FX.effects.find(x => x.id === id), l = FX.looks.find(x => x.id === id);
      if (l) warm(this.program('look:' + l.id, QUAD_VS, FX.source(l)));
      if (!e) return;
      warm(this.program(e.id, QUAD_VS, FX.source(e)));
      if (e.particles) warm(this.program(e.id + ':pts', FX.PARTICLE_VS(e.particles), e.particles === 'petals' ? FX.PETAL_FS : FX.DUST_FS), true);
    }

    dispose() {
      this.reset();
      this.canvas.removeEventListener('webglcontextlost', this.onlost);
      this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
      this.gl = null;
    }

    use({ p, loc }, u = {}, x = null) {
      const gl = this.gl;
      gl.useProgram(p);
      const bind = (unit, name, t) => { if (!(name in loc)) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc[name], unit); };
      bind(0, 'uF', this.tex.F); bind(1, 'uP', this.tex.P); bind(2, 'uM', this.mask.t); bind(3, 'uS', this.tex.S);
      if (x) bind(4, 'uX', x);
      for (const [k, v] of Object.entries(u)) {
        if (!(k in loc)) continue;
        if (typeof v === 'number') gl.uniform1f(loc[k], v); else gl[`uniform${v.length}fv`](loc[k], v);
      }
    }

    draw(target) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null);
      gl.viewport(0, 0, target ? target.w : this.canvas.width, target ? target.h : this.canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    upload(t, src) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    }

    plateFits(w, h) {
      return !!this.plate && Math.abs(this.plate.width / this.plate.height - w / h) < 0.03;
    }

    /** True when frames need work. When false, the camera frame can pass through untouched. */
    get busy() { return this.state !== 'here' || !!this.look; }

    /** Look at a raw frame (only used while saving the background). */
    observe(src, w, h) {
      const c = this.capture;
      if (!c) return;
      if (!c.canvas || c.canvas.width !== w || c.canvas.height !== h) {
        c.canvas = new OffscreenCanvas(w, h); c.ctx = c.canvas.getContext('2d'); c.n = 0;
      }
      c.ctx.globalAlpha = 1 / (c.n + 1);
      c.ctx.drawImage(src, 0, 0, w, h);
      if (++c.n >= c.want) {
        this.capture = null; this.setPlate(c.canvas);
        clearTimeout(c.timer); c.resolve(true);
      }
    }

    savePlate(want = 12) {
      if (this.capture) return this.capture.promise;
      const c = { want, n: 0 };
      c.promise = new Promise(r => { c.resolve = r; });
      c.timer = setTimeout(() => { if (this.capture === c) { this.capture = null; c.resolve(false); } }, 4000);
      this.capture = c;
      return c.promise;
    }

    setPlate(canvas, update = false) {
      this.plate = canvas; this.plateDirty = true;
      if (update && this.gain) return; // a better version of the same room
      this.boxFresh = false;
      this.gain = [1, 1, 1]; this.needCheck = true;
    }

    clearPlate() { this.plate = null; this.plateDirty = false; this.look = null; }

    play(id, dir = 'out') {
      const effect = FX.effects.find(e => e.id === id) || FX.effects[0];
      if (this.anim) this.finish();
      return new Promise(resolve => {
        const anim = { dir, dur: effect.ms, start: null, resolve, snap: false };
        // If the camera stops sending frames, do not hang.
        anim.timer = setTimeout(() => { if (this.anim === anim) this.finish(); }, effect.ms + 2500);
        this.effect = effect; this.anim = anim; this.seed = Math.random() * 50; this.boxFresh = false; this.seen = 0;
        this.state = dir === 'out' ? 'leaving' : 'arriving';
      });
    }

    finish() {
      const a = this.anim;
      if (!a) return;
      clearTimeout(a.timer);
      this.anim = null;
      this.state = a.dir === 'out' ? 'gone' : 'here';
      a.resolve();
    }

    reset() { if (this.anim) this.finish(); this.state = 'here'; this.look = null; }

    setPerson(mask) { this.person = mask; this.personDirty = true; }

    /** Shrink a texture to 32x18 and read it back. */
    sample(tex) {
      const gl = this.gl, px = new Uint8Array(BW * BH * 4);
      this.use(this.program('copy', QUAD_VS, COPY_FS), { uFlip: 0 }, tex);
      this.draw(this.tiny);
      gl.readPixels(0, 0, BW, BH, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    }

    /** Cameras change exposure when you step out. Compare the frame edges and correct for it. */
    findGain(first) {
      const a = this.sample(this.tex.F), b = this.sample(this.tex.P);
      this.gain = this.gain.map((old, ch) => {
        const r = [];
        for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
          if (x > 6 && x < BW - 7 && y > 2) continue;
          const i = (y * BW + x) * 4 + ch;
          if (b[i] > 20 && b[i] < 235 && a[i] < 245) r.push(a[i] / b[i]);
        }
        if (r.length < 20) return old;
        r.sort((m, n) => m - n);
        const v = Math.min(1.6, Math.max(0.6, r[r.length >> 1]));
        return first ? v : old * 0.8 + v * 0.2;
      });
    }

    findBox() {
      const px = this.sample(this.mask.t);
      const cols = new Array(BW).fill(0), rows = new Array(BH).fill(0);
      for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) if (px[(y * BW + x) * 4] > 110) { cols[x]++; rows[y]++; }
      this.coverage = cols.reduce((n, v) => n + v, 0) / (BW * BH);
      if (this.state === 'leaving') this.seen = Math.max(this.seen, this.coverage);
      const x0 = cols.findIndex(v => v > 1), y0 = rows.findIndex(v => v > 1);
      if (x0 < 0 || y0 < 0) return;
      const x1 = cols.findLastIndex(v => v > 1) + 1, y1 = rows.findLastIndex(v => v > 1) + 1;
      const next = [(x0 + x1) / 2 / BW, (y0 + y1) / 2 / BH, Math.max((x1 - x0) / 2 / BW, 0.06), Math.max((y1 - y0) / 2 / BH, 0.1)];
      this.box = this.boxFresh ? this.box.map((v, i) => v * 0.8 + next[i] * 0.2) : next;
      this.boxFresh = true;
    }

    /** Draw one frame. src is a VideoFrame, video or canvas. */
    render(src, w, h, now = performance.now()) {
      if (!this.gl) this.init();
      const gl = this.gl;
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
      gl.disable(gl.BLEND);
      this.upload(this.tex.F, src);

      // While hidden, use the room even if a restarted camera sends another shape: never a blurred live view.
      const has = this.plateFits(w, h) || !!this.plate && this.state === 'gone';
      if (has) {
        if (this.plateDirty || this.plateShown !== 'real') { this.upload(this.tex.P, this.plate); this.plateDirty = false; this.plateShown = 'real'; }
      } else if (this.state !== 'gone' || this.plateShown !== 'blur') {
        const c = this.fallback.getContext('2d');
        c.filter = 'brightness(.7)'; c.drawImage(src, 0, 0, 20, 12);
        this.upload(this.tex.P, this.fallback); this.plateShown = 'blur';
      }

      let t = 1;
      const a = this.anim;
      if (a) {
        if (a.start === null) a.start = now;
        const raw = Math.min(1, (now - a.start) / a.dur);
        t = a.dir === 'out' ? raw : 1 - raw;
        if (!a.snap) { if (a.dir === 'out' || !this.hasSnap) { this.upload(this.tex.S, src); this.hasSnap = true; } a.snap = true; }
      }
      if (!has) this.gain = [1, 1, 1];
      else if (this.state !== 'gone' && (!this.boxFresh || this.tick % 6 === 0)) this.findGain(!this.boxFresh);
      const u = { uFlip: 0, uGain: this.gain, uT: t, uTime: (now - this.t0) / 1000 % 1000, uSeed: this.seed || 1, uCalm: this.calm ? 1 : 0, uRes: [w, h], uBox: this.box, uHas: has ? 1 : 0 };

      // person mask
      if (this.person) {
        if (this.personDirty) {
          const { data, w: pw, h: ph } = this.person;
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.X); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, pw, ph, 0, gl.RED, gl.UNSIGNED_BYTE, data);
          this.personDirty = false;
        }
        this.use(this.program('person', QUAD_VS, PERSON_FS), u, this.tex.X);
      } else this.use(this.program('diff', QUAD_VS, DIFF_FS), u);
      this.draw(this.tmp);
      const blur = this.program('blur', QUAD_VS, BLUR_FS);
      this.use(blur, { uFlip: 0, uDir: [1.2 / MW, 0], uFinal: 0 }, this.tmp.t); this.draw(this.mask);
      this.use(this.program('copy', QUAD_VS, COPY_FS), { uFlip: 0 }, this.mask.t); this.draw(this.tmp);
      this.use(blur, { uFlip: 0, uDir: [0, 1.2 / MH], uFinal: 1 }, this.tmp.t); this.draw(this.mask);
      if (!this.boxFresh || this.tick % 6 === 0) { this.findBox(); u.uBox = this.box; }
      this.tick++;

      u.uFlip = 1;
      if (this.state === 'here') {
        const l = FX.looks.find(x => x.id === this.look);
        if (l) this.use(this.program('look:' + l.id, QUAD_VS, FX.source(l)), u);
        else this.use(this.program('copy', QUAD_VS, COPY_FS), u, this.tex.F);
        this.draw(null);
      } else {
        const e = this.effect;
        this.use(this.program(e.id, QUAD_VS, FX.source(e)), u);
        this.draw(null);
        if (e.particles && t > 0 && t < 1) {
          this.use(this.program(e.id + ':pts', FX.PARTICLE_VS(e.particles), e.particles === 'petals' ? FX.PETAL_FS : FX.DUST_FS), u);
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
          gl.drawArrays(gl.POINTS, 0, GRID);
          gl.disable(gl.BLEND);
        }
      }
      if (a && now - a.start >= a.dur) this.finish();
      return this.canvas;
    }
  }

  globalThis.PoofEngine = PoofEngine;
})();
