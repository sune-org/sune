import { partsToText } from './utils.js';

// A thread's file is [!]<time>.<title>.<id>.json: ! when pinned, then the last change in unix seconds as base62.
// The id comes last, so a listing that cuts a name short cuts the id and not the title.
// Digits sort before capitals and capitals before lowercase, as bytes do, so GitHub lists threads oldest to newest
const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  b62 = n => { let s = ''; do s = B62[n % 62] + s; while (n = Math.floor(n / 62)); return s.padStart(6, '0'); },
  unb62 = s => [...s].reduce((n, c) => n * 62 + B62.indexOf(c), 0),
  bytes = s => new TextEncoder().encode(s).length;

// 8 random base62 characters. Bytes from 248 up are skipped, or the first 8 characters would come up more often than the rest
export const tid = () => {
  let s = '';
  while (s.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < 8) s += B62[b % 62];
  return s;
};

// Titles go into the filename as written, minus what Windows can't have in one. 200 bytes keeps the name under the 255 a filesystem allows
export const titleFrom = t => {
  if (!t) return 'Untitled';
  const s = typeof t === 'string' ? t : (Array.isArray(t) ? partsToText({ content: t }) : 'Untitled');
  let a = [...s.normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f\x7f\s]+/g, ' ').trim()].slice(0, 60);
  while (bytes(a.join('')) > 200) a.pop();
  return a.join('').trim() || 'Untitled';
};

export const serializeThreadName = t =>
  `${t.pinned ? '!' : ''}${b62(Math.floor((t.updatedAt || Date.now()) / 1000))}.${titleFrom(t.title)}.${t.id}.json`;

export const deserializeThreadName = n => {
  // An id has no dots, so it is the last part and the title can have any
  const m = /^(!?)([0-9A-Za-z]{6,})\.(.+)\.([0-9A-Za-z]+)\.json$/s.exec(n);
  return m && { pinned: !!m[1], updatedAt: unb62(m[2]) * 1000, id: m[4], title: m[3], status: 'synced', type: 'thread' };
};
