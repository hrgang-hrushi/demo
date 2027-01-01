import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSparks, rng, seenFromA, seenFromB, solve } from '../src/sparks.js';
import { pack, unpack } from '../src/link.js';

// Tiny block letters, scaled up, so the test needs no browser.
const GLYPHS = {
  L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'],
  O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  S: ['.XXXX', 'X....', 'X....', '.XXX.', '....X', '....X', 'XXXX.'],
  T: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'],
  W: ['X...X', 'X...X', 'X...X', 'X.X.X', 'X.X.X', 'XX.XX', 'X...X'],
  I: ['XXX', '.X.', '.X.', '.X.', '.X.', '.X.', 'XXX'],
  N: ['X...X', 'XX..X', 'XX..X', 'X.X.X', 'X..XX', 'X..XX', 'X...X'],
};
function mask(word, scale = 14) {
  const rows = Array.from({ length: 7 }, (_, r) => [...word].map((c) => GLYPHS[c][r]).join('.'));
  const w = rows[0].length * scale, h = 7 * scale;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    data[y * w + x] = rows[Math.floor(y / scale)][Math.floor(x / scale)] === 'X' ? 1 : 0;
  }
  return { w, h, data };
}
function inkAt(m, halfW, halfH, u, v) {
  const x = Math.floor(((u / halfW + 1) / 2) * m.w);
  const y = Math.floor(((1 - v / halfH) / 2) * m.h);
  // One pixel of slack for 32-bit positions.
  for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) {
    if (m.data[(y + dy) * m.w + x + dx] && x + dx >= 0 && x + dx < m.w) return true;
  }
  return false;
}

test('solve() puts a spark on both lines of sight', () => {
  const r = rng(7);
  for (let i = 0; i < 500; i++) {
    const ax = r() * 2 - 1, bx = r() * 2 - 1;
    const { x, z } = solve(ax, bx);
    assert.ok(Math.abs(seenFromA(x, 0, z)[0] - ax) < 1e-9);
    assert.ok(Math.abs(seenFromB(x, 0, z)[0] - bx) < 1e-9);
  }
});

for (const [a, b] of [['LOST', 'WIN'], ['I', 'SLOW'], ['NO', 'NO'], ['TILL', 'SNOW']]) {
  test(`every spark of ${a} / ${b} is inside both words`, () => {
    const A = mask(a), B = mask(b);
    const s = buildSparks(A, B, { seed: 3 });
    const n = s.heart.length;
    assert.ok(n > 3500, `only ${n} sparks`);
    const hitA = new Set(), hitB = new Set();
    for (let i = 0; i < n; i++) {
      const p = s.positions.subarray(i * 3, i * 3 + 3);
      const [ua, va] = seenFromA(...p), [ub, vb] = seenFromB(...p);
      assert.ok(inkAt(A, s.halfA, s.halfH, ua, va), `spark ${i} misses ${a}`);
      assert.ok(inkAt(B, s.halfB, s.halfH, ub, vb), `spark ${i} misses ${b}`);
      hitA.add(`${Math.floor((ua / s.halfA + 1) / 2 * A.w / 14)},${Math.floor((1 - va / s.halfH) / 2 * 7)}`);
      hitB.add(`${Math.floor((ub / s.halfB + 1) / 2 * B.w / 14)},${Math.floor((1 - vb / s.halfH) / 2 * 7)}`);
    }
    const blocks = (m) => m.data.reduce((t, v) => t + v, 0) / 196;
    assert.ok(hitA.size >= blocks(A), `${a} has holes`);
    assert.ok(hitB.size >= blocks(B), `${b} has holes`);
    assert.ok(s.missed < 0.06, `missed ${s.missed}`);
  });
}

test('the same two words always make the same firework', () => {
  const go = () => buildSparks(mask('LOST'), mask('WIN'), { seed: 11 }).positions;
  assert.deepEqual(go(), go());
});

test('links carry any two words and shrug off junk', () => {
  for (const pair of [['DOUBT', 'NERVE'], ['ÇA VA', 'नया साल'], ['🔥', '🌱']]) {
    assert.deepEqual(unpack(pack(...pair)), { a: pair[0], b: pair[1] });
  }
  for (const junk of ['', '%%%', 'abc', pack('', 'X'), btoa('{"a":1}'), btoa('[1,2]')]) assert.equal(unpack(junk), null);
});
