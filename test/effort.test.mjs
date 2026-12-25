import test from 'node:test';
import assert from 'node:assert/strict';
import {START, weights, setWeights, load, changing} from '../public/lazyroute/weights.js';
import {effort, outside, order, near, backup, backups} from '../public/lazyroute/effort.js';

const at = {A: [5, 52], B: [5.2, 52], C: [5.4, 52], D: [5.4005, 52]}, stop = (name, t, place = name) => ({name, place, lon: at[name][0], lat: at[name][1], at: t * 60, track: ''});
const ride = (id, a, leaves, b, arrives, calls = []) => ({kind: 'train', id, line: id, toward: '', from: stop(a, leaves), to: stop(b, arrives), calls, gone: false}), walk = (a, leaves, b, arrives) => ({kind: 'walk', from: stop(a, leaves), to: stop(b, arrives), calls: []});
const trip = (...legs) => { const rides = legs.filter(l => l.kind !== 'walk'), t = {legs, rides, start: legs[0].from.at, end: legs.at(-1).to.at, changes: Math.max(0, rides.length - 1), gone: false}; t.effort = effort(t); return t; };
const DAY = {...START, dark: 0, peak: 0, odd: 0}, near2 = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);      // DAY: whatever the hour

test('walking, changes, waiting and rushing are effort, sitting hardly', () => {
  near2(effort(trip(ride('x', 'A', 0, 'C', 90)), undefined, DAY).points, 4.5);
  const t = trip(walk('A', 0, 'A', 5), ride('x', 'A', 5, 'B', 20), walk('B', 20, 'B', 22), ride('y', 'B', 30, 'C', 40), ride('z', 'C', 42, 'D', 50)), {parts, points, ...rest} = effort(t, undefined, DAY);
  assert.deepEqual(parts, {walking: 7, weather: 0, changes: 13, waiting: 5, 'tight changes': 4, 'long walks': 0, 'dark walks': 0, 'time in vehicles': parts['time in vehicles'], 'time in buses': 0, 'rush hour': 0, 'early or late': 0, bags: 0}); near2(parts['time in vehicles'], 33 / 20); near2(points, 29 + 33 / 20);
  assert.deepEqual(rest, {level: 1, walk: 7, wait: 10, rush: 1, sky: '', known: false});
  assert.equal(effort(trip(ride('x', 'A', 0, 'B', 10), ride('y', 'B', 11, 'C', 20))).parts['tight changes'], 8); assert.deepEqual([0, 1, 2, 3, 4].map(n => changing(n)), [0, 5, 13, 25, 37]);
});
test('bad weather makes walks and open stops heavier, stations stay sheltered', () => {
  const rain = () => ({factor: 2.5, bad: true, words: 'in rain'}), t = trip(walk('A', 0, 'B', 10), ride('x', 'B', 10, 'C', 20), ride('y', 'C', 30, 'D', 40)), bus = {...t, rides: [t.rides[0], {...t.rides[1], kind: 'bus'}]};
  near2(effort(t, rain, DAY).points, 25 + 5 + 5 + 1); near2(effort(bus, rain, DAY).points, 25 + 5 + 25 + 1); assert.equal(effort(t, rain).sky, 'in rain'); assert.equal(effort(t, rain).walk, 10);
  assert.equal(outside(t).length, 1); assert.equal(outside(bus).length, 2);
  const mixed = trip(walk('A', 0, 'B', 10), ride('x', 'B', 10, 'C', 20), walk('C', 20, 'D', 30)), late = (p, at) => at > 1200 ? rain() : {factor: .8, bad: false, words: 'under a clear sky'};
  assert.equal(effort(mixed, late).sky, 'partly in rain'); near2(effort(mixed, late, DAY).points, 8 + 25 + .5);
});
test('long walks, the dark, rush hour, odd hours and bags count', () => {
  const D = Date.parse('2027-01-12T05:30:00Z') / 60000, t = trip(walk('A', D, 'B', D + 15), ride('x', 'B', D + 15, 'C', D + 35), ride('y', 'C', D + 40, 'D', D + 60)), p = effort(t).parts;      // a Tuesday, half past six
  assert.deepEqual([p.walking, p['long walks'], p['dark walks'], p['rush hour'], p['early or late'], p.bags], [15, 2.5, 4.5, 6, 4, 0]);
  load.bags = true; try { assert.equal(effort(t).parts.bags, (15 + 2.5 + 4.5 + 5) / 2); near2(effort(t, () => ({factor: 2, words: 'in rain'})).parts.bags, (30 + 2.5 + 4.5 + 5) / 2); } finally { load.bags = false; }
  const late = Date.parse('2027-01-12T22:30:00Z') / 60000, noon = effort(trip(walk('A', D + 360, 'B', D + 370), ride('x', 'B', D + 370, 'C', D + 390))).parts;
  assert.deepEqual([noon['dark walks'], noon['rush hour'], noon['early or late']], [0, 0, 0]); assert.equal(effort(trip(ride('x', 'B', late - 40, 'C', late))).parts['early or late'], 4);
  assert.equal(effort({...t, rides: [], legs: t.legs.map(l => ({...l, kind: l.kind === 'walk' ? 'walk' : 'bus'}))}).parts['rush hour'], 0);      // only trains
});
test('own weights are used, and odd saved values are ignored', () => {
  const t = trip(walk('A', 720, 'B', 730)), wet = () => ({factor: 2, bad: true, words: 'in rain'}), pts = more => effort(t, wet, {...DAY, ...more}).points; assert.deepEqual([pts({}), pts({weather: 0}), pts({weather: 200}), pts({walk: 2})], [20, 10, 30, 40]); assert.equal(effort(t, undefined, {...DAY, low: 9}).level, 1);
  setWeights({walk: 2, change1: 'x', wait: -1, sit: 99}); assert.deepEqual(weights, {...START, walk: 2}); setWeights(null); assert.deepEqual(weights, START);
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
