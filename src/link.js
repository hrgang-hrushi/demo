// A firework fits in a link. Both words travel in the part after the #, which
// browsers never send to a server.

import { clean } from './letters.js';

const toUrl = (s) => s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromUrl = (s) => s.replace(/-/g, '+').replace(/_/g, '/');

export function pack(a, b) {
  const bytes = new TextEncoder().encode(JSON.stringify([a, b]));
  return toUrl(btoa(String.fromCharCode(...bytes)));
}

export function unpack(code) {
  try {
    const bytes = Uint8Array.from(atob(fromUrl(code)), (c) => c.charCodeAt(0));
    const pair = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(pair) || pair.length !== 2) return null;
    const [a, b] = pair.map((t) => (typeof t === 'string' ? clean(t) : ''));
    return a && b ? { a, b } : null;
  } catch {
    return null;
  }
}
