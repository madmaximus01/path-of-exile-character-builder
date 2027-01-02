// Small WebGL2 sprite renderer for the passive tree.
// Everything is drawn as textured triangles in tree units; the camera is two uniforms,
// so panning and zooming never rebuild geometry.

const VS = `#version 300 es
in vec2 aPos; in vec2 aUV; in vec4 aCol; in vec2 aLocal;
uniform vec2 uCam; uniform vec2 uView; uniform float uScale;
out vec2 vUV; out vec4 vCol; out vec2 vLocal;
void main() {
  vec2 p = (aPos - uCam) * uScale / (uView * 0.5);
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vUV = aUV; vCol = aCol; vLocal = aLocal;
}`;
const FS = `#version 300 es
precision mediump float;
in vec2 vUV; in vec4 vCol; in vec2 vLocal;
uniform sampler2D uTex; uniform float uClip; uniform float uAlpha; uniform float uGrey;
out vec4 o;
void main() {
  vec4 c = texture(uTex, vUV);
  if (uGrey > 0.0) { float g = dot(c.rgb, vec3(0.299, 0.587, 0.114)); c.rgb = mix(c.rgb, vec3(g), uGrey); }
  c *= vCol;
  if (uClip > 0.5) { float d = length(vLocal); c *= 1.0 - smoothstep(0.94, 1.0, d); }
  o = c * uAlpha;
}`;

const STRIDE = 10; // x y u v r g b a lx ly

export class Batch {
  constructor(r) {
    this.r = r; this.data = new Float32Array(STRIDE * 6 * 256); this.n = 0;
    this.make();
  }
  make() {
    const r = this.r;
    this.buf = r.gl.createBuffer(); this.vao = r.gl.createVertexArray(); this.dirty = true;
    const gl = r.gl;
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const B = 4 * STRIDE;
    [['aPos', 2, 0], ['aUV', 2, 8], ['aCol', 4, 16], ['aLocal', 2, 32]].forEach(([name, size, off]) => {
      const loc = gl.getAttribLocation(r.prog, name);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, B, off);
    });
    gl.bindVertexArray(null);
  }
  clear() { this.n = 0; this.dirty = true; }
  _room(verts) {
    const need = (this.n + verts) * STRIDE;
    if (need > this.data.length) { const d = new Float32Array(Math.max(need, this.data.length * 2)); d.set(this.data); this.data = d; }
  }
  vert(x, y, u, v, c, lx = 0, ly = 0) {
    const d = this.data, i = this.n++ * STRIDE;
    d[i] = x; d[i + 1] = y; d[i + 2] = u; d[i + 3] = v;
    d[i + 4] = c[0] * c[3]; d[i + 5] = c[1] * c[3]; d[i + 6] = c[2] * c[3]; d[i + 7] = c[3];
    d[i + 8] = lx; d[i + 9] = ly;
  }
  // a sprite centred on (cx, cy), w x h tree units, uv = [u0, v0, u1, v1], optional rotation (radians)
  quad(cx, cy, w, h, uv, col = WHITE, rot = 0) {
    this._room(6);
    const hw = w / 2, hh = h / 2, c = Math.cos(rot), s = Math.sin(rot);
    const P = [[-hw, -hh, uv[0], uv[1], -1, -1], [hw, -hh, uv[2], uv[1], 1, -1], [hw, hh, uv[2], uv[3], 1, 1], [-hw, hh, uv[0], uv[3], -1, 1]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const p = P[i];
      this.vert(cx + p[0] * c - p[1] * s, cy + p[0] * s + p[1] * c, p[2], p[3], col, p[4], p[5]);
    }
    this.dirty = true;
  }
  // four corners given directly: a, b, c, d = [x, y, u, v]
  quadRaw(a, b, c, d, col = WHITE) {
    this._room(6);
    for (const p of [a, b, c, a, c, d]) this.vert(p[0], p[1], p[2], p[3], col);
    this.dirty = true;
  }
  draw(tex, opt = {}) {
    if (!this.n || !tex) return;
    const r = this.r, gl = r.gl;
    gl.bindVertexArray(this.vao);
    if (this.dirty) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * STRIDE), gl.DYNAMIC_DRAW);
      this.dirty = false;
    }
    gl.blendFunc(gl.ONE, opt.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(r.u.uClip, opt.clip ? 1 : 0);
    gl.uniform1f(r.u.uAlpha, opt.alpha ?? 1);
    gl.uniform1f(r.u.uGrey, opt.grey ?? 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.t);
    gl.drawArrays(gl.TRIANGLES, 0, this.n);
  }
}

export const WHITE = [1, 1, 1, 1];

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser has no WebGL2, which the tree needs.');
    this.gl = gl; this.canvas = canvas; this.batches = []; this.textures = []; this.lost = false;
    // the graphics driver restarting (an update, a crash, the PC waking) empties the graphics card: everything is made
    // again from what the page still has. Without this the tree stayed black until the program was restarted
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', async () => {
      try {
        this.setup();
        for (const b of this.batches) b.make();
        await Promise.all(this.textures.map(async (x) => Object.assign(x.tex, await this.upload(x.url, x.opt))));
        this.lost = false;
      } catch (e) { console.error(e); location.reload(); }
    });
    this.setup();
  }
  setup() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.prog = p; gl.useProgram(p);
    this.u = {};
    for (const n of ['uCam', 'uView', 'uScale', 'uTex', 'uClip', 'uAlpha', 'uGrey']) this.u[n] = gl.getUniformLocation(p, n);
    gl.uniform1i(this.u.uTex, 0);
    gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  }
  async texture(url, opt = {}) { const tex = await this.upload(url, opt); this.textures.push({ tex, url, opt }); return tex; }
  drop(tex) { this.gl.deleteTexture(tex.t); this.textures = this.textures.filter((x) => x.tex !== tex); }
  async upload(url, opt = {}) {
    const gl = this.gl;
    // fetch + createImageBitmap also works while the page is in the background (Image.decode can wait forever there)
    const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    const blob = await r.blob();
    const img = await createImageBitmap(blob, { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' });
    let src = img;
    if (Math.max(img.width, img.height) > this.maxTex) {       // shrink to what this GPU can hold
      const k = this.maxTex / Math.max(img.width, img.height);
      const c = document.createElement('canvas'); c.width = Math.floor(img.width * k); c.height = Math.floor(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); src = c;
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = opt.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    const size = { w: img.width, h: img.height };
    img.close();      // (the picture as read, up to 58 MB, stayed in memory beside its copy on the graphics card until the browser came to tidy up; 27 Dec 2026)
    return { t, ...size };
  }
  batch() { const b = new Batch(this); this.batches.push(b); return b; }
  resize() {
    const dpr = window.devicePixelRatio || 1, c = this.canvas;
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.gl.viewport(0, 0, c.width, c.height);
    this.dpr = dpr;
  }
  begin(cam, bg) {
    const gl = this.gl;
    this.resize();
    gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.uniform2f(this.u.uCam, cam.x, cam.y);
    gl.uniform2f(this.u.uView, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.u.uScale, cam.scale * this.dpr);
  }
}
