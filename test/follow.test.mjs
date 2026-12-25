import test from 'node:test';
import assert from 'node:assert/strict';
import {update, rebuild, reroute, place, trouble, patience, underway} from '../public/lazyroute/follow.js';

const M = 60, end = (name, m, late = 0) => ({name, place: name, lon: 5, lat: 52, at: m * M, late, track: '1', moved: false}), walk = (a, b, m, n) => ({kind: 'walk', from: end(a, m), to: end(b, n), path: [], meters: 300});
const ride = (id, a, b, m, n) => ({kind: 'train', id, line: id, from: end(a, m), to: end(b, n), calls: [end('mid', (m + n) / 2)], path: [], gone: false});
const trip = () => rebuild({}, [walk('home', 'A', 0, 5), ride('one', 'A', 'B', 6, 20), walk('B', 'C', 20, 24), ride('two', 'C', 'D', 26, 40), walk('D', 'end', 40, 45)]);
const stops = (late, more = {}) => ({live: true, gone: false, stops: [['Z', 0], ['A', 6], ['mid', 13], ['B', 20], ['Y', 30]].map(([name, m]) => ({name, place: name, track: name === 'B' ? '7' : '', moved: name === 'B', gone: false, comes: {plan: m * M, at: (m + late) * M}, leaves: {plan: m * M, at: (m + late) * M}})), ...more});

test('a followed trip knows where you are and what comes next', () => {
  const t = trip(), at = m => place(t, m * M);
  assert.deepEqual([-3, 2, 5.5, 8, 15, 22, 25, 30, 42, 46].map(m => at(m).is), ['before', 'walk', 'walk', 'ride', 'ride', 'walk', 'wait', 'ride', 'last', 'done']);
  assert.deepEqual([at(8).left, at(15).left, at(8).next.id, at(8).spare, at(22).next.id, at(30).next], [2, 1, 'two', 2 * M, 'two', null]);
});
test('live times move the ride, the walk after it and the arrival', () => {
  const t = trip(), one = update(t.rides[0], stops(1)), u = rebuild(t, t.legs.map(l => l === t.rides[0] ? one : l));
  assert.deepEqual([one.from.at, one.to.at, one.to.late, one.to.track, one.to.moved, one.from.track, one.calls.map(c => c.name)], [7 * M, 21 * M, 1, '7', true, '1', ['mid']]); assert.deepEqual([u.legs[2].from.at, u.legs[2].to.at, u.end], [21 * M, 25 * M, 45 * M]); assert.equal(trouble(u, 0), null);
  assert.equal(update(one, stops(3)).to.at, 23 * M);                    // a second update starts from the timetable again
  assert.equal(update(t.rides[1], stops(1)), t.rides[1]);              // another vehicle changes nothing
});
test('a late ride that breaks the change, and a cancelled one, are trouble', () => {
  const t = trip(), late = rebuild(t, t.legs.map(l => l === t.rides[0] ? update(l, stops(5)) : l)), bad = trouble(late, 0); assert.deepEqual([bad.is, bad.n, bad.short], ['missed', 1, 3 * M]);
  const gone = rebuild(t, t.legs.map(l => l === t.rides[1] ? {...l, gone: true} : l)); assert.deepEqual([trouble(gone, 0).is, trouble(gone, 0).n, gone.gone, trouble(gone, 41 * M)], ['gone', 1, true, null]);
});
test('another way keeps the ride you are on', () => {
  const t = trip(), way = {legs: [walk('B', 'E', 21, 23), ride('three', 'E', 'end', 30, 50)]}, n = reroute(t, 1, way);
  assert.deepEqual([n.rides.map(r => r.id), n.legs.length, n.legs[2].from.at, n.end, n.changes], [['one', 'three'], 4, 20 * M, 50 * M, 1]); assert.deepEqual(reroute(t, 0, way).rides.map(r => r.id), ['three']);
});
test('live times are asked more often near a change', () => assert.deepEqual([patience(trip(), 15 * M), patience(trip(), 8 * M), patience(trip(), -90 * M), patience(trip(), 41 * M)], [62, 150, 600, 600]));
test('trips under way: the first ride has left, the last has not arrived, and no detours', () => {
  const t = (a, b, changes = 0, more) => ({start: (a - 5) * M, end: b * M, changes, rides: [{from: {at: a * M}, to: {at: b * M}}], ...more}), all = [t(-30, -1), t(-28, 20), t(-8, 40), t(-6, 40, 2), t(-3, 35, 1), t(2, 50), t(-2, 60, 0, {gone: true}), t(-50, 10), t(-60, 5)];
  assert.deepEqual(underway(all, 0).map(x => x.rides[0].from.at / M), [-3, -8, -28]);
});
