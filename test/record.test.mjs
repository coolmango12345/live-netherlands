import test from 'node:test';
import assert from 'node:assert/strict';
import {lookAt, fold} from '../src/live/record.js';

const num = n => { const o = []; while (n > 127) { o.push(n % 128 | 128); n = Math.floor(n / 128); } o.push(n); return o; };
const int = (f, n) => [...num(f << 3), ...num(n)], sub = (f, b) => [...num(f << 3 | 2), ...num(b.length), ...b], str = (f, s) => sub(f, [...new TextEncoder().encode(s)]);
const now = Date.parse('2026-12-25T12:00:00Z') / 1000;
const stop = (c, at, late, skip) => sub(2, [...sub(2, [...int(1, late), ...int(2, at)]), ...sub(3, [...int(1, late), ...int(2, at)]), ...(skip ? int(5, 1) : []), ...sub(1003, str(4, c))]);
const train = (number, off, ...stops) => sub(2, [...str(1, number), ...sub(3, [...sub(1, [...str(1, number), ...str(2, '12:30:00'), ...str(3, '20261225'), ...(off ? int(4, 3) : []), ...sub(1003, str(2, number))]), ...stops.flat()])]);
const feed = (...trains) => new Uint8Array([...sub(1, int(3, now)), ...trains.flat()]).buffer;

test('a look notes the delay at the end, cancelled and shortened trains, and leaves out trains still to come', () => {
  const days = lookAt(feed(train('11', false, stop('a', now - 900, 0), stop('b', now - 60, 240)), train('12', true), train('13', false, stop('a', now - 900, 0), stop('b', now - 60, 0), stop('c', now, 0, true)), train('14', false, stop('a', now + 900, 0), stop('b', now + 1900, 0))), {});
  assert.deepEqual(days, {20261225: {11: '4', 12: 'x', 13: 'x'}});
});
test('finished days join the record and thirty are kept', () => {
  const r = fold({trains: {11: '0'.repeat(30)}, days: 30, first: '20261124'}, {20261224: {11: '5'}, 20261225: {11: '1'}}, '20261225');
  assert.deepEqual([r.trains[11], r.days, r.first], ['0'.repeat(29) + '5', 31, '20261124']);
});
