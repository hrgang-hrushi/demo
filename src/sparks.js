// The trick.
//
// Every spark gets one 3D position that lands inside word A when seen from
// camera A, and inside word B when seen from camera B, a quarter turn away.
// This is solved for real perspective cameras, so each word exists from exactly
// one place to stand. Nothing is moved, swapped or faded in between.
//
// Camera A sits at (0, 0, D) and camera B at (D, 0, 0), both looking at the
// origin. On each camera's picture plane:
//
//   A sees  ax = x / (1 - z/D)     ay = y / (1 - z/D)
//   B sees  bx = -z / (1 - x/D)    by = y / (1 - x/D)
//
// Pick any ax and bx and there is exactly one (x, z). The heights then have to
// agree: ay * (1 - z/D) = by * (1 - x/D). So we start from a dot of ink in one
// word and search the other word for ink at the matching height.

export const DISTANCE = 6;
const MAX_HALF_HEIGHT = 0.6;

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}

/** Where rays from the two cameras cross, seen from above. */
export function solve(ax, bx, D = DISTANCE) {
  const x = (ax * (1 + bx / D)) / (1 + (ax * bx) / (D * D));
  const z = -bx * (1 - x / D);
  return { x, z, fa: 1 - z / D, fb: 1 - x / D };
}

export const seenFromA = (x, y, z, D = DISTANCE) => [x / (1 - z / D), y / (1 - z / D)];
export const seenFromB = (x, y, z, D = DISTANCE) => [-z / (1 - x / D), y / (1 - x / D)];

/** Heart, standing upright when viewed from directly overhead. */
export function inHeart(x, z, halfA, halfB) {
  const u = (x / halfA) * 1.16;
  const v = (-z / halfB) * 1.14 + 0.12;
  const k = u * u + v * v - 1;
  return k * k * k - u * u * v * v * v <= 0;
}

/** A word as a bitmap, placed on a picture plane with a given half width and height. */
function plane(mask, halfW, halfH) {
  const { w, h, data } = mask;
  const cellW = Math.max(1, Math.round(w / 90));
  const cols = Math.ceil(w / cellW);
  const use = new Uint16Array(cols * Math.ceil(h / cellW));
  const px = (u) => Math.floor(((u / halfW + 1) / 2) * w);
  const py = (v) => Math.floor(((1 - v / halfH) / 2) * h);
  const cell = (u, v) => Math.floor(py(v) / cellW) * cols + Math.floor(px(u) / cellW);
  return {
    halfW,
    ink(u, v) {
      const i = px(u), j = py(v);
      return i >= 0 && j >= 0 && i < w && j < h && data[j * w + i] === 1;
    },
    crowd: (u, v) => use[cell(u, v)],
    mark: (u, v) => { use[cell(u, v)]++; },
    /** About `n` evenly spread dots of ink. */
    dots(n, rand) {
      let ink = 0;
      for (let i = 0; i < data.length; i++) ink += data[i];
      const step = Math.max(1, Math.sqrt(ink / n));
      const out = [];
      for (let j = 0; j < h; j += step) {
        for (let i = 0; i < w; i += step) {
          const a = i + rand() * step, b = j + rand() * step;
          if (a < w && b < h && data[Math.floor(b) * w + Math.floor(a)]) {
            out.push([(a / w) * 2 * halfW - halfW, halfH - (b / h) * 2 * halfH]);
          }
        }
      }
      return out;
    },
  };
}

/**
 * @param maskA,maskB {w, h, data} bitmaps cropped to their ink (1 = ink)
 * @returns positions (xyz triples), heart flags, half extents, and how many
 *          dots of ink found no partner (`missed`, 0..1)
 */
export function buildSparks(maskA, maskB, { count = 6400, seed = 1, D = DISTANCE } = {}) {
  const rand = rng(seed);
  const aspectA = maskA.w / maskA.h;
  const aspectB = maskB.w / maskB.h;
  const halfH = Math.min(MAX_HALF_HEIGHT, 1 / Math.max(aspectA, aspectB));
  const A = plane(maskA, aspectA * halfH, halfH);
  const B = plane(maskB, aspectB * halfH, halfH);

  const positions = [];
  const heart = [];
  let missed = 0;
  let asked = 0;

  const place = (own, other, toSolve, u, v) => {
    asked++;
    let best = null;
    let bestScore = Infinity;
    let found = 0;
    for (let tries = 0; tries < 220 && found < 14; tries++) {
      const t = (rand() * 2 - 1) * other.halfW;
      const s = toSolve(u, t);
      const near = own === A ? s.fa : s.fb;
      const far = own === A ? s.fb : s.fa;
      const y = v * near;
      const tv = y / far;
      if (!other.ink(t, tv)) continue;
      found++;
      const love = inHeart(s.x, s.z, A.halfW, B.halfW);
      // Prefer the heart first, then whichever patch of the other word is emptiest.
      const score = (love ? 0 : 1000) + other.crowd(t, tv) + rand() * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = { x: s.x, y, z: s.z, t, tv, love };
      }
    }
    if (!best) { missed++; return; }
    own.mark(u, v);
    other.mark(best.t, best.tv);
    positions.push(best.x, best.y, best.z);
    heart.push(best.love ? 1 : 0);
  };

  for (const [u, v] of A.dots(count / 2, rand)) place(A, B, (a, b) => solve(a, b, D), u, v);
  for (const [u, v] of B.dots(count / 2, rand)) place(B, A, (b, a) => solve(a, b, D), u, v);

  return {
    positions: new Float32Array(positions),
    heart: new Float32Array(heart),
    halfA: A.halfW,
    halfB: B.halfW,
    halfH,
    missed: asked ? missed / asked : 1,
  };
}
