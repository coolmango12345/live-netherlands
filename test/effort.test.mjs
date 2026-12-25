import test from 'node:test';
import assert from 'node:assert/strict';
import {START, weights, setWeights} from '../public/live/weights.js';
import {effort, outside, order, near, backup, backups} from '../public/live/effort.js';

const at = {A: [5, 52], B: [5.2, 52], C: [5.4, 52], D: [5.4005, 52]}, stop = (name, t, place = name) => ({name, place, lon: at[name][0], lat: at[name][1], at: t * 60, track: ''});
const ride = (id, a, leaves, b, arrives, calls = []) => ({kind: 'train', id, line: id, toward: '', from: stop(a, leaves), to: stop(b, arrives), calls, gone: false}), walk = (a, leaves, b, arrives) => ({kind: 'walk', from: stop(a, leaves), to: stop(b, arrives), calls: []});
const trip = (...legs) => { const rides = legs.filter(l => l.kind !== 'walk'), t = {legs, rides, start: legs[0].from.at, end: legs.at(-1).to.at, changes: Math.max(0, rides.length - 1), gone: false}; t.effort = effort(t); return t; };

test('walking, changes, waiting and rushing are effort, sitting is not', () => {
  assert.equal(effort(trip(ride('x', 'A', 0, 'C', 90))).points, 0);
  const t = trip(walk('A', 0, 'A', 5), ride('x', 'A', 5, 'B', 20), walk('B', 20, 'B', 22), ride('y', 'B', 30, 'C', 40), ride('z', 'C', 42, 'D', 50));
  const {parts, ...rest} = t.effort; assert.equal(Object.values(parts).reduce((a, b) => a + b), rest.points);
  assert.deepEqual(rest, {points: 5 + 2 + 12 + .5 * 8 + .5 * 2 + 3, level: 1, walk: 7, wait: 10, rush: 1, sky: '', known: false});
});
test('bad weather makes walks and open stops heavier, stations stay sheltered', () => {
  const rain = () => ({factor: 2.5, bad: true, words: 'in rain'}), t = trip(walk('A', 0, 'B', 10), ride('x', 'B', 10, 'C', 20), ride('y', 'C', 30, 'D', 40)), bus = {...t, rides: [t.rides[0], {...t.rides[1], kind: 'bus'}]};
  assert.equal(effort(t, rain).points, 25 + 6 + 5); assert.equal(effort(bus, rain).points, 25 + 6 + 12.5); assert.equal(effort(t, rain).sky, 'in rain'); assert.equal(effort(t, rain).walk, 10);
  assert.equal(outside(t).length, 1); assert.equal(outside(bus).length, 2);
  const mixed = trip(walk('A', 0, 'B', 10), ride('x', 'B', 10, 'C', 20), walk('C', 20, 'D', 30)), late = (p, at) => at > 1200 ? rain() : {factor: .8, bad: false, words: 'under a clear sky'};
  assert.equal(effort(mixed, late).sky, 'partly in rain'); assert.equal(effort(mixed, late).points, 8 + 25);
});
test('every weight does what it says, and odd saved values are ignored', () => {
  const D = Date.parse('2027-01-12T05:30:00Z') / 60000, w = more => ({...START, ...more}), pts = (t, more) => effort(t, undefined, w(more)).points, bus = r => ({...r, kind: 'bus'});      // a Tuesday, half past six
  const t = trip(walk('A', D, 'B', D + 15), bus(ride('x', 'B', D + 15, 'C', D + 35))), base = pts(t); assert.equal(base, 15);
  for (const [more, extra] of [[{walk: 2}, 15], [{far: 1}, 5], [{dark: 1}, 15], [{sit: .5}, 10], [{bus: 1}, 20], [{peak: 4}, 4], [{odd: 9}, 9], [{bags: 100}, 15]]) assert.equal(pts(t, more), base + extra, JSON.stringify(more));
  const noon = trip(walk('A', D + 360, 'B', D + 375), ride('x', 'B', D + 375, 'C', D + 395)); assert.equal(pts(noon, {dark: 1, peak: 4, odd: 9, bus: 1}), 15);
  const wet = () => ({factor: 2, bad: true, words: 'in rain'}); assert.equal(effort(noon, wet, w({weather: 0})).points, 15); assert.equal(effort(noon, wet, w({weather: 200})).points, 45);
  assert.equal(effort(noon, undefined, w({low: 10})).level, 1);
  setWeights({walk: 2, change: 'x', wait: -1, sit: 99}); assert.deepEqual(weights, {...START, walk: 2}); setWeights(null); assert.deepEqual(weights, START);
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
