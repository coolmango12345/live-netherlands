import test from 'node:test';
import assert from 'node:assert/strict';
import {ask, pace} from '../public/live/ask.js';

Object.assign(pace, {gap: 1, waits: [5, 10]});
const ok = v => ({ok: true, json: async () => v}), pause = ms => new Promise(r => setTimeout(r, ms));
const using = async (fake, work) => { const real = globalThis.fetch; globalThis.fetch = fake; try { await work(); } finally { globalThis.fetch = real; } };

test('questions go a few at a time and all get their answer', () => { let now = 0, top = 0; return using(async u => { top = Math.max(top, ++now); await pause(5); now--; return ok(u); }, async () => { const urls = Array.from({length: 15}, (_, i) => `a${i}`); assert.deepEqual(await Promise.all(urls.map(u => ask(u))), urls); assert.equal(top, pace.most); }); });
test('a refused question is asked again, whether or not the refusal has a status', () => { const seen = {}; return using(async u => { const n = seen[u] = (seen[u] ?? 0) + 1; if (n === 1) throw new TypeError('Failed to fetch'); if (n === 2) return {ok: false, status: 429}; return ok(n); }, async () => assert.deepEqual(await Promise.all(['b1', 'b2'].map(u => ask(u))), [3, 3])); });
test('a wrong question is not repeated, and giving up leaves room for a new try', () => { let n = 0; return using(async u => { n++; if (u === 'c') return {ok: false, status: 400}; throw new TypeError('down'); }, async () => {
  await assert.rejects(ask('c')); assert.equal(n, 1); await assert.rejects(ask('d')); assert.equal(n, 4); await assert.rejects(ask('d')); assert.equal(n, 7); }); });
test('the same question is asked once', () => { let n = 0; return using(async () => ok(++n), async () => { assert.deepEqual(await Promise.all([ask('e'), ask('e')]), [1, 1]); assert.equal(await ask('e'), 1); }); });
test('when nothing answers, the whole line gives up soon', () => { let n = 0; return using(async () => { n++; throw new TypeError('down'); }, async () => {
  const all = await Promise.allSettled(Array.from({length: 12}, (_, i) => ask(`f${i}`))); assert.ok(all.every(r => r.status === 'rejected')); assert.ok(n <= 24, `${n} tries`); }); });
