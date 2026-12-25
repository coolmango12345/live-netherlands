import test from 'node:test';
import assert from 'node:assert/strict';
import {effort, order, near, backup, backups} from '../public/live/effort.js';

const at = {A: [5, 52], B: [5.2, 52], C: [5.4, 52], D: [5.4005, 52]}, stop = (name, t, place = name) => ({name, place, lon: at[name][0], lat: at[name][1], at: t * 60, track: ''});
const ride = (id, a, leaves, b, arrives, calls = []) => ({kind: 'train', id, line: id, toward: '', from: stop(a, leaves), to: stop(b, arrives), calls, gone: false}), walk = (a, leaves, b, arrives) => ({kind: 'walk', from: stop(a, leaves), to: stop(b, arrives), calls: []});
const trip = (...legs) => { const rides = legs.filter(l => l.kind !== 'walk'), t = {legs, rides, start: legs[0].from.at, end: legs.at(-1).to.at, changes: Math.max(0, rides.length - 1), gone: false}; t.effort = effort(t); return t; };

test('walking, changes, waiting and rushing are effort, sitting is not', () => {
  assert.equal(effort(trip(ride('x', 'A', 0, 'C', 90))).points, 0);
  const t = trip(walk('A', 0, 'A', 5), ride('x', 'A', 5, 'B', 20), walk('B', 20, 'B', 22), ride('y', 'B', 30, 'C', 40), ride('z', 'C', 42, 'D', 50));
  assert.deepEqual(t.effort, {points: 5 + 2 + 12 + .5 * 8 + .5 * 2 + 3, level: 1, walk: 7, wait: 10, rush: 1});
});
test('five extra minutes of sitting beat a change, in both orders', () => {
  const quick = trip(ride('a', 'A', 0, 'B', 10), ride('b', 'B', 16, 'C', 30)), direct = trip(ride('c', 'A', 0, 'C', 34));
  for (const by of ['effort', 'time']) assert.equal(order([quick, direct], by)[0], direct);
  assert.equal(order([trip(ride('a', 'A', 0, 'B', 10), ride('b', 'B', 16, 'C', 20)), direct], 'time')[0].end, 20 * 60);
});
test('the best choice is never hours later', () => {
  const a = trip(ride('a', 'A', 0, 'C', 30)), b = trip(ride('b', 'A', 60, 'C', 100)), c = trip(ride('c', 'A', 400, 'C', 430));
  assert.deepEqual(near([a, b, c]), [a, b]); assert.deepEqual(near([a, b, c], true), [c]);
});
test('a backup is another ride from the same stop or close by, never the cancelled one', () => {
  const t = trip(ride('a', 'A', 0, 'B', 10), ride('b', 'B', 16, 'C', 30)), next = trip(ride('a2', 'A', 15, 'B', 25), ride('b2', 'B', 31, 'C', 45)), through = trip(ride('q', 'A', 5, 'C', 50, [stop('B', 20)]));
  assert.equal(backup(t, t.rides[0], [t]), null); assert.equal(backup(t, t.rides[1], [t]), null);
  const all = backups(t, [t, next, through], 0); assert.deepEqual([all.all.map(b => b.line), all.sure, all.worst], [['a2', 'b2'], true, 15 * 60]);
  assert.equal(backups(t, [t, next], 40 * 60).onTime, false); assert.equal(backup(t, t.rides[1], [through]).at, 20 * 60);
  assert.equal(backup(t, t.rides[0], [trip(ride('a3', 'A', 1, 'C', 20))]), null);                      // no time to get to it
  assert.equal(backups(t, [trip(ride('a4', 'A', 30, 'C', 95))], 0).sure, false);                       // too late
});
