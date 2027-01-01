// Turns a word into a bitmap of ink, cropped tight so any two words share a height.

const SIZE = 160;
const FAMILY = '"Anek Latin", system-ui, sans-serif';

export const MAX_LENGTH = 16;

export const clean = (text) =>
  Array.from(String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim())
    .slice(0, MAX_LENGTH)
    .join('')
    .trim()
    .toLocaleUpperCase();

/** Break a phrase across two lines when that makes the letters bigger. */
export function wrap(text) {
  if (text.length < 8 || !text.includes(' ')) return [text];
  const words = text.split(' ');
  let best = [text];
  let width = Infinity;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const longest = Math.max(pair[0].length, pair[1].length);
    if (longest < width) { width = longest; best = pair; }
  }
  return best;
}

export async function loadLetters() {
  // Canvas will not wait for a web font by itself.
  await document.fonts.load(`condensed 800 ${SIZE}px "Anek Latin"`, 'ABC 2027').catch(() => {});
}

export function rasterize(text) {
  const lines = wrap(text);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const font = `condensed 800 ${SIZE}px ${FAMILY}`;
  ctx.font = font;
  // Lines sit almost touching: a gap in one word is a gap in the other too.
  const leading = (ctx.measureText('H').actualBoundingBoxAscent || SIZE * 0.66) + SIZE * 0.035;
  const width = Math.max(...lines.map((l) => ctx.measureText(l).width));
  canvas.width = Math.ceil(width + SIZE * 0.4);
  canvas.height = Math.ceil(leading * (lines.length - 1) + SIZE * 1.7);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '5px';
  lines.forEach((l, i) => ctx.fillText(l, canvas.width / 2, SIZE * 1.2 + i * leading));

  const { width: W, height: H } = canvas;
  const rgba = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (rgba[(y * W + x) * 4 + 3] > 127) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null; // nothing printable
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      data[y * w + x] = rgba[((y + y0) * W + x + x0) * 4 + 3] > 127 ? 1 : 0;
    }
  }
  return { w, h, data };
}
