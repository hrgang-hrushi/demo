// WebGL2, no libraries. Sky and water, the sparks, their trails, a reflection,
// and a small pool of loose particles for the rocket and the finale.

import { DISTANCE, rng } from './sparks.js';

const MOTION = `
  // Where a spark is at burst time t. At t = 1 it is exactly at p.
  vec3 at(vec3 p, float t) {
    t = max(t, 0.0);
    float e = (1.0 - exp(-3.0 * t)) / (1.0 - exp(-3.0));
    float s = t - 1.0;
    float fall = t < 1.0 ? 0.10 * t * (1.0 - t) : -0.10 * s - 0.16 * s * s;
    return p * e + vec3(0.0, fall, 0.0);
  }
`;

const VIEW = `
  uniform vec3 uRight, uUp, uBack;
  uniform vec2 uZoom, uShift;
  uniform float uMirror, uHorizon, uClock;
  vec4 project(vec3 p) {
    float w = ${DISTANCE.toFixed(1)} - dot(p, uBack);
    vec2 c = vec2(dot(p, uRight), dot(p, uUp)) * uZoom + uShift * w;
    if (uMirror > 0.5) {
      float y = c.y / w;
      float depth = uHorizon - y;
      y = uHorizon + depth * 0.46;
      float x = c.x / w + sin(y * 130.0 + uClock * 2.0) * 0.012 * (1.0 + 2.0 * abs(depth));
      c = vec2(x, y) * w;
    }
    return vec4(c, 0.0, w);
  }
`;

const COLOR = `
  uniform vec3 uTint;
  uniform float uAlign, uOver, uTime;
  // Strontium red, sodium yellow, copper blue, barium green, magnesium white.
  vec3 metal(float s) {
    if (s < 0.30) return vec3(1.00, 0.30, 0.40);
    if (s < 0.58) return vec3(1.00, 0.72, 0.18);
    if (s < 0.74) return vec3(0.38, 0.72, 1.00);
    if (s < 0.86) return vec3(0.45, 1.00, 0.66);
    return vec3(1.00, 0.95, 0.86);
  }
  vec3 heat(float seed) {
    vec3 c = mix(metal(seed), uTint, uAlign);
    return mix(vec3(1.0, 0.97, 0.9), c, smoothstep(0.02, 0.55, uTime));
  }
  float life(float seed) {
    float s = max(uTime - 1.0, 0.0);
    return 1.0 - smoothstep(0.9 + seed * 1.1, 1.5 + seed * 1.6, s);
  }
`;

const SPARK_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aInfo; // seed, in heart, outer shell
  uniform float uSize, uGain;
  out vec3 vColor;
  ${MOTION} ${VIEW} ${COLOR}
  void main() {
    float seed = aInfo.x;
    gl_Position = project(at(aPos, uTime));
    float near = ${DISTANCE.toFixed(1)} / max(gl_Position.w, 0.5);
    float flick = 0.86 + 0.14 * sin(uClock * (3.0 + seed * 9.0) + seed * 90.0);
    float falling = smoothstep(1.05, 1.8, uTime);
    flick = mix(flick, step(0.35, fract(seed * 57.0 + uClock * (2.0 + seed * 5.0))) * 1.5, falling);
    float stray = mix(1.0, 0.12, uOver * (1.0 - aInfo.y));
    float shell = mix(1.0, mix(0.5, 0.05, uAlign), aInfo.z);
    float fresh = smoothstep(0.0, 0.03, uTime);
    float loud = mix(0.74, 1.0, max(uAlign, falling));
    vColor = heat(seed) * flick * stray * shell * fresh * life(seed) * loud * uGain;
    gl_PointSize = uSize * near * (0.8 + fract(seed * 13.7) * 0.55) * 5.0;
  }`;

const SPARK_FS = `#version 300 es
  precision mediump float;
  in vec3 vColor;
  out vec4 frag;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    float core = smoothstep(0.30, 0.12, r);
    float halo = pow(1.0 - r, 2.6) * 0.34;
    float power = clamp(max(vColor.r, max(vColor.g, vColor.b)), 0.0, 1.0);
    float pip = smoothstep(0.16, 0.0, r);
    // Alpha covers the blue of the sky, so gold stays gold.
    frag = vec4(vColor * (core + halo) + vec3(0.35) * pip * power, core * power);
  }`;

const TRAIL_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aInfo;
  uniform float uGain;
  out vec3 vColor;
  ${MOTION} ${VIEW} ${COLOR}
  void main() {
    float tail = float(gl_VertexID & 1);
    float seed = aInfo.x;
    float reach = (0.16 + 0.34 * fract(seed * 31.0)) * (1.0 + aInfo.z * 0.5);
    gl_Position = project(at(aPos, uTime - tail * reach));
    float shell = mix(1.0, 2.1, aInfo.z);
    vColor = heat(seed) * (1.0 - tail) * shell * life(seed) * uGain * (1.0 - uAlign * 0.97)
      * smoothstep(0.0, 0.1, uTime);
  }`;

const FLAT_FS = `#version 300 es
  precision mediump float;
  in vec3 vColor;
  out vec4 frag;
  void main() { frag = vec4(vColor, 0.0); }`;

const LOOSE_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec4 aColor; // rgb, size
  out vec3 vColor;
  ${VIEW}
  void main() {
    gl_Position = project(aPos);
    gl_PointSize = aColor.a * ${DISTANCE.toFixed(1)} / max(gl_Position.w, 0.5) * 5.0;
    vColor = aColor.rgb * (uMirror > 0.5 ? 0.35 : 1.0);
  }`;

const SKY_VS = `#version 300 es
  out vec2 vPos;
  void main() {
    vPos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
    gl_Position = vec4(vPos, 0.0, 1.0);
  }`;

const SKY_FS = `#version 300 es
  precision highp float;
  in vec2 vPos;
  out vec4 frag;
  uniform vec2 uZoom, uShift, uPixels;
  uniform float uYaw, uHorizon, uClock, uFlash, uAbove;
  uniform vec3 uGlow;

  float h1(float n) { return fract(sin(n) * 43758.5453); }
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // Smooth noise that repeats every turns steps, so the shore has no seam.
  float n1(float x, float turns) {
    float i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(h1(mod(i, turns)), h1(mod(i + 1.0, turns)), f);
  }
  float n2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
  }

  void main() {
    // Angle round the horizon and height above it, in radians-ish units.
    float turn = uYaw - atan((vPos.x - uShift.x) / uZoom.x * 1.0);
    float up = (vPos.y - uHorizon) / uZoom.y * 1.0;
    float around = mod(turn, 6.2831853);

    vec3 zenith = vec3(0.030, 0.055, 0.300);
    vec3 low = vec3(0.085, 0.165, 0.640);
    vec3 c = mix(low, zenith, smoothstep(0.0, 0.42, up));
    c += vec3(0.42, 0.10, 0.26) * exp(-max(up, 0.0) * 17.0) * 0.55;

    // Stars, pinned to the sky so they slide past as you walk.
    vec2 g = vec2(around * 46.0, up * 46.0);
    vec2 id = floor(g);
    float s = h2(id);
    vec2 o = fract(g) - vec2(0.2 + 0.6 * h2(id + 7.0), 0.2 + 0.6 * h2(id + 13.0));
    float star = step(0.90, s) * smoothstep(0.085, 0.0, length(o)) * smoothstep(0.03, 0.2, up);
    c += star * (0.35 + 0.65 * h2(id + 3.0));

    float d = length((vPos - uShift) * vec2(uZoom.y / uZoom.x, 1.0) / uZoom.y * 6.0);
    c += uGlow * exp(-d * 1.15) * (0.10 + uFlash * 0.85);

    // Far shore.
    float lap = around / 6.2831853;
    float hill = 0.012 + 0.030 * n1(lap * 41.0, 41.0) + 0.012 * n1(lap * 173.0, 173.0);
    float land = smoothstep(0.0015, -0.0015, up - hill) * step(0.0, up);
    c = mix(c, vec3(0.020, 0.030, 0.155) + uGlow * uFlash * 0.05, land);
    vec2 w = vec2(around * 120.0, up * 190.0);
    vec2 wi = floor(w);
    float lit = step(0.80, h2(wi + 50.0)) * smoothstep(0.42, 0.10, length(fract(w) - 0.5));
    lit *= step(up, hill * 0.62) * step(0.0, up);
    c += lit * mix(vec3(1.0, 0.70, 0.25), vec3(1.0, 0.42, 0.45), h2(wi + 9.0)) * 0.85;

    // Water.
    if (up < 0.0) {
      float depth = -up;
      vec3 water = mix(vec3(0.060, 0.110, 0.470), vec3(0.022, 0.040, 0.210), smoothstep(0.0, 0.30, depth));
      // Ripples lie flat and get closer together towards the shore.
      float far = 1.0 / (depth + 0.035);
      vec2 lie = vec2((turn - uYaw) * 143.0 / (1.0 + depth * 16.0) + uYaw * 30.0, far * 7.0 + uClock * 0.35);
      float ripple = n2(lie) * 0.65 + n2(lie * vec2(2.3, 1.9) + uClock * 0.2) * 0.35;
      water += vec3(0.05, 0.08, 0.22) * smoothstep(0.60, 0.86, ripple) * smoothstep(0.0, 0.03, depth);
      float side = (vPos.x - uShift.x) / uZoom.x * 6.0;
      water += uGlow * exp(-abs(side) * 1.3 - depth * 5.0) * (0.10 + uFlash * 0.55) * (0.75 + 0.25 * ripple);
      float col = step(0.72, h1(floor(around * 120.0) + 4.0));
      water += vec3(1.0, 0.55, 0.3) * col * 0.16 * exp(-depth * 26.0) * (0.6 + 0.4 * ripple);
      c = water;
    }

    // From overhead there is only open water below.
    vec2 q = (vPos - uShift) / uZoom * 6.0;
    float swell = n2(q * vec2(7.0, 16.0) + uClock * 0.25) * 0.6 + n2(q * vec2(15.0, 34.0) - uClock * 0.2) * 0.4;
    vec3 under = vec3(0.022, 0.042, 0.225) + vec3(0.018, 0.026, 0.07) * smoothstep(0.55, 0.85, swell)
      + uGlow * exp(-length(q) * 1.3) * (0.10 + uFlash * 0.5);
    c = mix(c, under, uAbove);

    c += (h2(gl_FragCoord.xy + fract(uClock)) - 0.5) / 180.0;
    frag = vec4(c, 1.0);
  }`;

const POOL = 2600;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.canvas = canvas;
    this.sky = this.program(SKY_VS, SKY_FS);
    this.spark = this.program(SPARK_VS, SPARK_FS);
    this.trail = this.program(TRAIL_VS, FLAT_FS);
    this.loose = this.program(LOOSE_VS, SPARK_FS);
    this.empty = gl.createVertexArray();

    this.sparkBuf = gl.createBuffer();
    this.trailBuf = gl.createBuffer();
    this.sparkVao = this.layout(this.sparkBuf, [3, 3]);
    this.trailVao = this.layout(this.trailBuf, [3, 3]);
    this.count = 0;

    this.pool = new Float32Array(POOL * 7);
    this.poolBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.poolBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.pool.byteLength, gl.DYNAMIC_DRAW);
    this.poolVao = this.layout(this.poolBuf, [3, 4]);
    this.resize();
  }

  program(vs, fs) {
    const { gl } = this;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(s));
      }
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < n; i++) {
      const { name } = gl.getActiveUniform(p, i);
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  layout(buffer, sizes) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = sizes.reduce((a, b) => a + b) * 4;
    let offset = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
      offset += size * 4;
    });
    gl.bindVertexArray(null);
    return vao;
  }

  load({ positions, heart }, seed) {
    const { gl } = this;
    const rand = rng(seed ^ 0x9e3779b9);
    const words = heart.length;
    const shell = 760;
    const out = new Float32Array((words + shell) * 6);
    for (let i = 0; i < words; i++) {
      out.set([positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2], rand(), heart[i], 0], i * 6);
    }
    // Loose outer sparks make it a firework from every other angle. They fade
    // near a word and are never part of one.
    for (let i = 0; i < shell; i++) {
      const y = rand() * 2 - 1;
      const t = rand() * Math.PI * 2;
      const r = 1.12 + rand() * 0.38;
      const k = Math.sqrt(1 - y * y) * r;
      out.set([Math.cos(t) * k, y * r * 0.94, Math.sin(t) * k, rand(), 0, 1], (words + i) * 6);
    }
    this.count = words + shell;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuf);
    gl.bufferData(gl.ARRAY_BUFFER, out, gl.STATIC_DRAW);
    const lines = new Float32Array(out.length * 2);
    for (let i = 0; i < this.count; i++) {
      const row = out.subarray(i * 6, i * 6 + 6);
      lines.set(row, i * 12);
      lines.set(row, i * 12 + 6);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailBuf);
    gl.bufferData(gl.ARRAY_BUFFER, lines, gl.STATIC_DRAW);
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ratio = ratio;
  }

  /**
   * view: { yaw, pitch, zoom, shiftX, shiftY } with zoom = the half width of
   * world space that should fill half the shorter usable side.
   */
  draw(view, look, loose) {
    const { gl, canvas } = this;
    const aspect = canvas.width / canvas.height;
    const fx = (DISTANCE / view.half) * Math.min(1, 1 / aspect);
    const zoom = [fx, fx * aspect];
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const back = [sy * cp, sp, cy * cp];
    const right = [cy, 0, -sy];
    const up = [-sy * sp, cp, -cy * sp];
    const shift = [view.shiftX, view.shiftY];
    const above = Math.min(1, Math.max(0, (view.pitch - 0.45) / 0.55));
    const horizon = view.shiftY - Math.min(1.15 * zoom[1] / DISTANCE, 0.66)
      + Math.tan(Math.min(view.pitch, 1.2)) * zoom[1] * 0.5;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    const S = this.sky;
    gl.useProgram(S.p);
    gl.bindVertexArray(this.empty);
    gl.uniform2fv(S.u.uZoom, zoom);
    gl.uniform2fv(S.u.uShift, shift);
    gl.uniform1f(S.u.uYaw, view.yaw);
    gl.uniform1f(S.u.uHorizon, horizon);
    gl.uniform1f(S.u.uClock, look.clock);
    gl.uniform1f(S.u.uFlash, look.flash);
    gl.uniform1f(S.u.uAbove, above);
    gl.uniform3fv(S.u.uGlow, look.tint);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const size = look.size * this.ratio;

    const pass = (prog, mirror) => {
      gl.useProgram(prog.p);
      const u = prog.u;
      gl.uniform3fv(u.uRight, right);
      gl.uniform3fv(u.uUp, up);
      gl.uniform3fv(u.uBack, back);
      gl.uniform2fv(u.uZoom, zoom);
      gl.uniform2fv(u.uShift, shift);
      gl.uniform1f(u.uMirror, mirror);
      gl.uniform1f(u.uHorizon, horizon);
      gl.uniform1f(u.uClock, look.clock);
      gl.uniform3fv(u.uTint ?? null, look.tint);
      gl.uniform1f(u.uAlign ?? null, look.align);
      gl.uniform1f(u.uOver ?? null, look.over);
      gl.uniform1f(u.uTime ?? null, look.time);
      gl.uniform1f(u.uSize ?? null, size);
      return u;
    };

    const n = loose.fill(this.pool, this.ratio);
    if (n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.poolBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pool, 0, n * 7);
    }
    const showBurst = this.count && look.time > 0 && look.time < 4.4;
    const wet = 1 - above;
    for (const mirror of wet > 0.01 ? [1, 0] : [0]) {
      const gain = look.gain * (mirror ? 0.13 * wet : 1);
      if (showBurst) {
        gl.uniform1f(pass(this.trail, mirror).uGain, gain * 0.42);
        gl.bindVertexArray(this.trailVao);
        gl.drawArrays(gl.LINES, 0, this.count * 2);
        gl.uniform1f(pass(this.spark, mirror).uGain, gain);
        gl.bindVertexArray(this.sparkVao);
        gl.drawArrays(gl.POINTS, 0, this.count);
      }
      if (n) {
        pass(this.loose, mirror);
        gl.bindVertexArray(this.poolVao);
        gl.drawArrays(gl.POINTS, 0, n);
      }
    }
    gl.bindVertexArray(null);
  }
}

/** Short-lived particles: the rocket on its way up and the finale. */
export class Loose {
  constructor() { this.list = []; }
  add(p) { if (this.list.length < POOL) this.list.push(p); }
  clear() { this.list.length = 0; }
  burst(x, y, z, color, n = 130, speed = 0.9) {
    for (let i = 0; i < n; i++) {
      const c = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - c * c), v = speed * (0.82 + Math.random() * 0.25);
      this.add({
        x, y, z, vx: Math.cos(t) * s * v, vy: c * v, vz: Math.sin(t) * s * v,
        drag: 1.5, pull: 0.26, age: 0, life: 1.3 + Math.random() * 1.1, size: 1.5, color, glitter: 1,
      });
    }
  }
  step(dt) {
    const keep = [];
    for (const p of this.list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k - p.pull * dt; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      keep.push(p);
    }
    this.list = keep;
  }
  fill(out, ratio) {
    let i = 0;
    for (const p of this.list) {
      const t = p.age / p.life;
      let b = (1 - t) * (1 - t * 0.3);
      if (p.glitter && t > 0.5) b *= Math.random() * 1.6;
      out[i++] = p.x; out[i++] = p.y; out[i++] = p.z;
      out[i++] = p.color[0] * b; out[i++] = p.color[1] * b; out[i++] = p.color[2] * b;
      out[i++] = p.size * ratio;
    }
    return this.list.length;
  }
}
