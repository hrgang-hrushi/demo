import { buildSparks, hash } from './sparks.js';
import { clean, loadLetters, rasterize } from './letters.js';
import { pack, unpack } from './link.js';
import { Loose, Renderer } from './render.js';
import { Sound } from './sound.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
// Inside someone else's frame the page has no address of its own to send.
const embedded = window.top !== window;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const PINK = [1.0, 0.33, 0.44];
const GOLD = [1.0, 0.72, 0.16];
const WARM = [1.0, 0.56, 0.38];
const SPOTS = {
  a: { yaw: 0, pitch: 0, tint: PINK },
  b: { yaw: Math.PI / 2, pitch: 0, tint: GOLD },
  top: { yaw: 0, pitch: Math.PI / 2, tint: PINK },
};

let renderer;
try {
  renderer = new Renderer($('sky'));
} catch (error) {
  console.error(error);
  $('broken').hidden = false;
  $('compose').hidden = true;
  $('mute').hidden = true;
  throw error;
}
const sound = new Sound();
const loose = new Loose();

const state = {
  stage: 'compose', // compose | gift | launch | frozen | released
  words: { a: '2026', b: '2027' },
  sent: false, // opened from someone else's link
  found: new Set(),
  at: null, // the spot we are standing on
  yaw: 0, pitch: 0, spinYaw: 0, spinPitch: 0,
  flight: null, // a scripted camera move
  drag: null,
  time: 1, flash: 0, gain: 1,
  began: 0, // when the current stage started
  view: null,
};

const setStage = (stage) => {
  state.stage = stage;
  state.began = now();
  document.body.dataset.stage = stage;
};
const now = () => performance.now() / 1000;
const say = (text) => { if ($('caption').textContent !== text) $('caption').textContent = text; };

// ---- Making a firework ----------------------------------------------------

function make(a, b) {
  const inkA = rasterize(a);
  const inkB = rasterize(b);
  if (!inkA || !inkB) return inkA ? 'keep' : 'leave';
  const seed = hash(`${a}\n${b}`);
  const sparks = buildSparks(inkA, inkB, { seed });
  renderer.load(sparks, seed);
  state.words = { a, b };
  return null;
}

// ---- Where the camera is --------------------------------------------------

const wrap = (angle) => ((((angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

/** Degrees between where you stand and a spot, as seen from the firework. */
function offBy(spot) {
  const s = SPOTS[spot];
  if (spot === 'top') return (Math.PI / 2 - state.pitch) / DEG;
  const dot = Math.cos(state.pitch) * Math.cos(state.yaw - s.yaw);
  return Math.acos(clamp(dot, -1, 1)) / DEG;
}

const closeness = (spot) => 1 - ease(clamp((offBy(spot) - 0.6) / 15, 0, 1));

function nearest() {
  let best = 'a';
  for (const s of ['b', 'top']) if (offBy(s) < offBy(best)) best = s;
  return best;
}

function flyTo(spot, seconds = 1.5) {
  const s = SPOTS[spot];
  state.spinYaw = state.spinPitch = 0;
  state.flight = {
    from: [state.yaw, state.pitch],
    to: [state.yaw + wrap(s.yaw - state.yaw), s.pitch],
    start: now(), seconds: calm.matches ? 0.01 : seconds,
  };
}

function moveCamera(dt) {
  if (state.stage === 'compose') {
    if (calm.matches) { state.yaw = 0.4; return; }
    // Hold one year, swing to the other, hold, swing back.
    const t = (now() - state.began) % 9;
    const k = t < 2 ? 0 : t < 4.5 ? ease((t - 2) / 2.5) : t < 6.5 ? 1 : 1 - ease((t - 6.5) / 2.5);
    state.yaw = k * Math.PI / 2;
    state.pitch = Math.sin(k * Math.PI) * 0.3;
    return;
  }
  if (state.flight) {
    const f = state.flight;
    const t = clamp((now() - f.start) / f.seconds, 0, 1);
    state.yaw = lerp(f.from[0], f.to[0], ease(t));
    state.pitch = lerp(f.from[1], f.to[1], ease(t));
    if (t === 1) state.flight = null;
    return;
  }
  if (state.drag) return;
  const slow = Math.exp(-3.2 * dt);
  state.spinYaw *= slow;
  state.spinPitch *= slow;
  state.yaw += state.spinYaw * dt;
  state.pitch = clamp(state.pitch + state.spinPitch * dt, -0.35, Math.PI / 2);
  // Your feet find the ground again, so walking round never carries you over a word.
  if (state.pitch < 0.65) state.pitch *= Math.exp(-1.6 * dt);
  // Once you have nearly stopped next to a spot, settle onto it.
  if (state.stage === 'frozen' && Math.hypot(state.spinYaw, state.spinPitch) < 0.5) {
    const spot = nearest();
    if (offBy(spot) < 11) { // overhead, this also turns the heart upright
      const pull = 1 - Math.exp(-7 * dt);
      const s = SPOTS[spot];
      state.yaw += wrap(s.yaw - state.yaw) * pull;
      state.pitch += (s.pitch - state.pitch) * pull;
    }
  }
}

function frameView(dt) {
  const w = innerWidth, h = innerHeight;
  const wide = w >= 900;
  const sideways = h <= 520 && w > h;
  const box = $('box').offsetHeight;
  let goal;
  if (state.stage === 'compose') {
    const roof = 90;
    const middle = (roof + (h - box - 16)) / 2;
    goal = wide ? { half: 1.5, shiftX: 0.36, shiftY: 0.08 }
      : sideways ? { half: 2.1, shiftX: -0.48, shiftY: 0 }
        : { half: 1.24, shiftX: 0, shiftY: 1 - (2 * middle) / h };
  } else if (state.stage === 'gift') {
    goal = wide ? { half: 1.3, shiftX: 0.34, shiftY: 0.05 } : { half: 1.14, shiftX: 0, shiftY: 0.36 };
  } else {
    goal = wide || sideways ? { half: sideways ? 1.25 : 1.34, shiftX: 0, shiftY: 0.22 } : { half: 1.12, shiftX: 0, shiftY: 0.22 };
  }
  if (!state.view) { state.view = goal; return; }
  const k = 1 - Math.exp(-4 * dt);
  for (const key of ['half', 'shiftX', 'shiftY']) state.view[key] = lerp(state.view[key], goal[key], k);
}

// ---- The story ------------------------------------------------------------

const ROCKET = 1.25;
const BURST = 1.9;

function launch() {
  setStage('launch');
  state.found.clear();
  state.at = null;
  state.time = 0;
  state.gain = 1;
  state.boomed = state.stopped = false;
  loose.clear();
  sound.stopHum();
  state.flight = null;
  state.yaw = state.sent ? 0.86 : -0.5;
  state.pitch = state.sent ? 0.34 : 0.12;
  $('gift').hidden = true;
  $('hud').hidden = false;
  $('tools').classList.add('off');
  $('release').hidden = $('send').hidden = $('again').hidden = true;
  document.activeElement?.blur();
  setTimeout(() => { $('compose').hidden = true; }, 520);
  say('');
  sound.rocket(ROCKET);
}

function runLaunch(dt) {
  const t = now() - state.began;
  const quick = calm.matches;
  const rocket = quick ? 0 : ROCKET;
  if (t < rocket) {
    const k = t / rocket;
    const y = lerp(-2.0, 0, 1 - (1 - k) ** 2);
    for (let i = 0; i < 5; i++) {
      loose.add({
        x: Math.sin(t * 20) * 0.008, y: y - Math.random() * 0.03, z: 0,
        vx: (Math.random() - 0.5) * 0.14, vy: -0.25 - Math.random() * 0.4, vz: (Math.random() - 0.5) * 0.14,
        drag: 1, pull: 0.4, age: 0, life: 0.3 + Math.random() * 0.55, size: 1.7, color: [1, 0.7, 0.3], glitter: 1,
      });
    }
    loose.add({ x: 0, y, z: 0, vx: 0, vy: 0, vz: 0, drag: 0, pull: 0, age: 0, life: 0.05, size: 4, color: [1, 0.95, 0.8] });
    setClock(-2.4 + t);
    return;
  }
  if (!state.boomed) {
    state.boomed = true;
    state.flash = quick ? 0.15 : 1;
    sound.boom();
    sound.crackle(18, 0.9);
    sound.stopTime();
    navigator.vibrate?.(60);
    if (!state.sent) flyTo('a', BURST * 0.95);
  }
  // Time itself slows down and stops.
  const s = clamp((t - rocket) / (quick ? 0.4 : BURST), 0, 1);
  state.time = 1 - (1 - s) ** 2.6;
  setClock(-1.15 + 1.14 * state.time);
  if (s === 1) freeze();
}

function freeze() {
  setStage('frozen');
  state.time = 1;
  $('wind').value = 1;
  setClock(-0.01);
  sound.startHum();
  $('tools').classList.remove('off');
  $('release').textContent = 'Let midnight happen';
  $('release').hidden = $('send').hidden = $('again').hidden = false;
  if (embedded) $('send').hidden = true;
  for (const el of document.querySelectorAll('.spot')) {
    const spot = el.dataset.spot;
    el.hidden = spot === 'top' ? !state.found.has('top') : state.sent && !state.found.has(spot);
  }
  nameSpots();
  state.at = null;
  if (state.sent) say('Time is stopped. Drag to walk around it, and listen.');
}

function nameSpots() {
  const names = { a: state.words.a, b: state.words.b, top: 'the heart' };
  for (const el of document.querySelectorAll('.spot')) {
    el.setAttribute('aria-label', `Stand where you can see ${names[el.dataset.spot]}`);
  }
}

/** You are standing exactly where something can be read. */
function arrive(spot) {
  const first = !state.found.has(spot);
  state.found.add(spot);
  document.querySelector(`[data-spot="${spot}"]`).hidden = false;
  navigator.vibrate?.(first ? [18, 40, 30] : 12);
  sound.chime(spot);
  const both = state.found.has('a') && state.found.has('b');
  const { a, b } = state.words;
  if (spot === 'top') say('And a heart, straight down. It was there the whole time.');
  else if (state.sent && !both) say(`“${spot === 'a' ? a : b}.” The other word is a quarter of the way round.`);
  else if (spot === 'a') say(both ? `“${a}” is what 2026 can keep.` : `This is what you are leaving. Time is stopped, so drag left and walk around it.`);
  else say(`“${b}.” Not one spark moved. You did.`);
}

function depart() {
  const both = state.found.has('a') && state.found.has('b');
  if (both && !state.found.has('top')) say('There is one more thing in here. Get directly above it.');
  else if (both) say('');
  else say(state.sent ? 'Keep walking. Listen for it to come into tune.' : 'From here, only sparks. Keep going.');
}

function runFrozen() {
  const spot = nearest();
  const here = offBy(spot) < 1.1 && state.time > 0.985;
  if (here && state.at !== spot) { state.at = spot; arrive(spot); }
  else if (state.at && offBy(state.at) > 12) { state.at = null; depart(); }
  for (const el of document.querySelectorAll('.spot')) el.toggleAttribute('data-here', el.dataset.spot === state.at);
  sound.tuneHum(spot, state.time > 0.9 ? closeness(spot) : 0);
}

function release() {
  setStage('released');
  $('tools').classList.add('off');
  $('release').hidden = $('send').hidden = $('again').hidden = true;
  say('');
  state.nextBurst = 0.9;
  state.bursts = 0;
  state.done = false;
  if (state.pitch > 0.4) {
    // Come down to the shore for the finale.
    state.flight = { from: [state.yaw, state.pitch], to: [state.yaw, 0.05], start: now(), seconds: calm.matches ? 0.01 : 2 };
  }
  sound.stopHum(0.3);
  sound.crackle(40, 2.4);
  for (let i = 0; i < 3; i++) sound.bell(0.5 + i * 2.3);
}

const COLORS = [[1, 0.3, 0.4], [1, 0.72, 0.18], [0.38, 0.72, 1], [0.45, 1, 0.66], [1, 0.95, 0.86]];

function runReleased(dt) {
  const t = now() - state.began;
  state.time = 1 + t * 0.62;
  setClock(Math.max(0, t - 0.5));
  if (t > state.nextBurst && state.bursts < 11) {
    state.bursts++;
    state.nextBurst = t + (calm.matches ? 1.4 : 0.3 + Math.random() * 0.55);
    const side = (Math.random() * 2 - 1) * 1.05, deep = -Math.random() * 1.8;
    const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    loose.burst(side * c + deep * s, -0.15 + Math.random() * 0.95, -side * s + deep * c,
      COLORS[Math.floor(Math.random() * COLORS.length)], 150, 0.7 + Math.random() * 0.5);
    state.flash = Math.max(state.flash, calm.matches ? 0.1 : 0.3);
    sound.boom(0.35);
    sound.crackle(5, 0.9);
  }
  if (t > 1.2 && !state.done) say('Happy New Year.');
  if (t > 6.5 && !state.done) {
    state.done = true;
    $('release').textContent = 'Stop time again';
    $('release').hidden = $('again').hidden = false;
    $('send').hidden = embedded;
  }
}

/** Pull every spark back up to where it hung. */
function rewind() {
  sound.wake();
  loose.clear();
  say('');
  setStage('rewind');
  state.rewindFrom = Math.min(state.time, 3.4);
  sound.tone({ length: 0.9, from: 60, to: 420, gain: 0.14, type: 'triangle' });
}
function runRewind() {
  const k = clamp((now() - state.began) / (calm.matches ? 0.01 : 1.1), 0, 1);
  state.time = lerp(state.rewindFrom, 1, ease(k));
  setClock(lerp(4, -0.01, ease(k)));
  if (k === 1) freeze();
}

// ---- The clock in the sky -------------------------------------------------

function setClock(s) {
  const hundredths = Math.round(s * 100);
  const t = ((hundredths % 4320000) + 4320000) % 4320000;
  const two = (n) => String(n).padStart(2, '0');
  const h = Math.floor(t / 360000) || 12;
  const text = `${h}:${two(Math.floor(t / 6000) % 60)}:${two(Math.floor(t / 100) % 60)}.${two(t % 100)}`;
  const label = hundredths < 0 ? `${text}, 31 December` : `${text}, 1 January`;
  if ($('clock').textContent !== label) $('clock').textContent = label;
}

// ---- Every frame ----------------------------------------------------------

let last = now();
function tick() {
  const t = now();
  const dt = Math.min(0.05, t - last);
  last = t;
  if (state.stage === 'launch') runLaunch(dt);
  else if (state.stage === 'released') runReleased(dt);
  else if (state.stage === 'rewind') runRewind();
  moveCamera(dt);
  if (state.stage === 'frozen') runFrozen();
  frameView(dt);
  loose.step(dt);
  state.flash *= Math.exp(-2.6 * dt);

  const spot = nearest();
  const close = closeness(spot);
  const tint = WARM.map((v, i) => lerp(v, SPOTS[spot].tint[i], clamp(close * 1.6, 0, 1)));
  const hide = state.stage === 'gift' ? 0 : 1;
  const you = $('you');
  const out = 36 * Math.cos(state.pitch);
  you.setAttribute('cx', (Math.sin(state.yaw) * out).toFixed(2));
  you.setAttribute('cy', (Math.cos(state.yaw) * out).toFixed(2));

  // Fewer pixels per letter on a small screen, so smaller sparks.
  const span = Math.min(innerWidth, innerHeight) / state.view.half;
  renderer.draw(state.view && { ...state.view, yaw: state.yaw, pitch: state.pitch }, {
    clock: t % 1000,
    time: hide ? state.time : 0,
    flash: state.flash + (state.time > 0 && state.stage !== 'gift' ? 0.12 : 0),
    align: close * clamp((state.time - 0.55) / 0.45, 0, 1) * clamp(1 - (state.time - 1) * 2, 0, 1),
    over: spot === 'top' ? close * clamp(1 - (state.time - 1) * 2, 0, 1) : 0,
    tint,
    gain: state.gain,
    size: clamp(span / 250, 1.15, 2.3),
  }, loose);
  requestAnimationFrame(tick);
}

// ---- Hands ----------------------------------------------------------------

const sky = $('sky');
sky.addEventListener('pointerdown', (e) => {
  if (!['frozen', 'released'].includes(state.stage)) return;
  sky.setPointerCapture(e.pointerId);
  state.flight = null;
  state.spinYaw = state.spinPitch = 0;
  state.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: now() };
});
sky.addEventListener('pointermove', (e) => {
  const d = state.drag;
  if (!d || e.pointerId !== d.id) return;
  const turn = 2.3 / Math.min(innerWidth, 560);
  const dy = -(e.clientX - d.x) * turn;
  const dp = (e.clientY - d.y) * turn;
  const dt = Math.max(0.004, now() - d.t);
  state.yaw += dy;
  state.pitch = clamp(state.pitch + dp, -0.35, Math.PI / 2);
  state.spinYaw = lerp(state.spinYaw, clamp(dy / dt, -5, 5), 0.4);
  state.spinPitch = lerp(state.spinPitch, clamp(dp / dt, -5, 5), 0.4);
  d.x = e.clientX; d.y = e.clientY; d.t = now();
});
const letGo = (e) => {
  if (!state.drag || e.pointerId !== state.drag.id) return;
  if (now() - state.drag.t > 0.09) state.spinYaw = state.spinPitch = 0;
  state.drag = null;
};
sky.addEventListener('pointerup', letGo);
sky.addEventListener('pointercancel', letGo);
sky.addEventListener('keydown', (e) => {
  const push = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (!push || state.stage !== 'frozen') return;
  e.preventDefault();
  state.flight = null;
  state.spinYaw = clamp(state.spinYaw + push[0] * 0.9, -2, 2);
  state.spinPitch = clamp(state.spinPitch + push[1] * 0.9, -2, 2);
});

for (const el of document.querySelectorAll('.spot')) el.addEventListener('click', () => flyTo(el.dataset.spot));
$('wind').addEventListener('input', (e) => {
  if (state.stage !== 'frozen') return;
  state.time = Number(e.target.value);
  setClock(-1.15 + 1.14 * state.time);
  sound.scratch(0.15);
});
$('release').addEventListener('click', () => (state.stage === 'released' ? rewind() : release()));
$('again').addEventListener('click', () => {
  history.replaceState(null, '', location.pathname + location.search);
  state.sent = false;
  sound.stopHum();
  loose.clear();
  $('hud').hidden = true;
  $('compose').hidden = false;
  make('2026', '2027');
  state.time = 1;
  state.flight = null;
  setStage('compose');
  $('leave').value = $('keep').value = '';
  $('strike').style.setProperty('--pull', 0);
});

$('send').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}#${pack(state.words.a, state.words.b)}`;
  const button = $('send');
  const done = (text) => {
    button.textContent = text;
    setTimeout(() => { button.textContent = 'Send it'; }, 2400);
  };
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: 'Same Sparks', text: 'I stopped a firework for you. There are two words in it.', url });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    done('Link copied');
  } catch {
    history.replaceState(null, '', url);
    say('Copy the address of this page to send it.');
  }
});

$('mute').addEventListener('click', () => {
  const on = !sound.muted;
  sound.mute(on);
  $('mute').setAttribute('aria-pressed', String(on));
});
document.addEventListener('visibilitychange', () => {
  if (!sound.ctx) return;
  if (document.hidden) sound.ctx.suspend(); else sound.ctx.resume();
});

// ---- The matchbox ---------------------------------------------------------

const strike = $('strike');
let pull = null;
let lighting = false;

function light() {
  if (lighting) return;
  const a = clean($('leave').value);
  const b = clean($('keep').value);
  const problem = (id, text) => {
    $('problem').textContent = text;
    for (const f of ['leave', 'keep']) $(f).toggleAttribute('aria-invalid', false);
    $(id).setAttribute('aria-invalid', 'true');
    $(id).focus();
    strike.style.setProperty('--pull', 0);
  };
  if (!a) return problem('leave', 'Write the word you are leaving behind.');
  if (!b) return problem('keep', 'Write the word you are keeping.');
  sound.wake();
  const blank = make(a, b);
  if (blank) return problem(blank, 'Nothing to light in that one. Try letters, numbers or emoji.');
  lighting = true;
  $('problem').textContent = '';
  state.sent = false;
  state.time = 0;
  strike.classList.add('pressed');
  strike.style.setProperty('--pull', 1);
  sound.ignite();
  setTimeout(() => {
    strike.classList.remove('pressed');
    lighting = false;
    launch();
  }, 420);
}

strike.addEventListener('pointerdown', (e) => {
  pull = { id: e.pointerId, x: e.clientX, last: e.clientX };
  strike.setPointerCapture(e.pointerId);
  strike.classList.remove('pressed');
  sound.wake();
});
strike.addEventListener('pointermove', (e) => {
  if (!pull || e.pointerId !== pull.id) return;
  const p = clamp((e.clientX - pull.x) / (strike.clientWidth * 0.55), 0, 1);
  const speed = clamp(Math.abs(e.clientX - pull.last) / 24, 0, 1);
  pull.last = e.clientX;
  strike.style.setProperty('--pull', p);
  if (speed > 0.05) sound.scratch(speed);
  if (p === 1) { pull = null; light(); }
});
const dropMatch = () => { pull = null; if (!lighting) strike.style.setProperty('--pull', 0); };
strike.addEventListener('pointerup', dropMatch);
strike.addEventListener('pointercancel', dropMatch);
$('box').addEventListener('submit', (e) => { e.preventDefault(); light(); });
$('leave').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !$('keep').value) { e.preventDefault(); $('keep').focus(); }
});
for (const id of ['leave', 'keep']) {
  $(id).addEventListener('input', () => { $(id).removeAttribute('aria-invalid'); $('problem').textContent = ''; });
}

// ---- Opening --------------------------------------------------------------

function open() {
  const gift = unpack(location.hash.slice(1));
  if (gift && make(gift.a, gift.b) === null) {
    state.sent = true;
    state.time = 0;
    sound.stopHum();
    $('compose').hidden = true;
    $('hud').hidden = true;
    $('gift').hidden = false;
    setStage('gift');
  } else if (state.stage === 'compose') {
    make('2026', '2027');
  }
}
$('open').addEventListener('click', () => { sound.wake(); launch(); });
addEventListener('hashchange', open);
addEventListener('resize', () => renderer.resize());

renderer.resize();
await loadLetters();
open();
requestAnimationFrame(tick);
