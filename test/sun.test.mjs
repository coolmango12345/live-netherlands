import test from 'node:test';
import assert from 'node:assert/strict';
import {sun, sides, seat, view, glance} from '../public/lazyroute/sun.js';
const t = s => Date.parse(s) / 1000, close = (a, b, d) => assert.ok(Math.abs(a - b) < d, `${a} is not near ${b}`);

test('the sun stands where the seasons say', () => {
  let [h, d] = sun(t('2026-06-21T11:42:00Z'), 5, 52); close(h, 61.4, .3); close(d, 180, 2);                    // noon at 5 degrees east in summer
  [h, d] = sun(t('2026-12-21T11:38:00Z'), 5, 52); close(h, 14.6, .3); close(d, 180, 1);
  [h, d] = sun(t('2027-03-20T05:48:00Z'), 5, 52); close(h, 0, 1.2); close(d, 90, 2);                             // sunrise due east at the equinox
});
test('heading east at noon, the sun is on the right', () => {
  const s = sides([[4, 52], [5, 52], [6, 52]], t('2026-06-21T11:12:00Z'), t('2026-06-21T12:12:00Z')); close(s.right, 60, .01); assert.equal(s.left, 0);
  const ride = (path, kind = 'train', day = '2026-06-21T11', to = 52) => ({kind, line: kind, path, from: {at: t(day + ':12:00Z')}, to: {at: t(day + `:${to}:00Z`)}}), west = [[6, 52], [5, 52]];
  assert.equal(seat(ride(west)), 'On the left for 40 of 40 min when you face forwards. Sit on the right for shade.'); assert.equal(seat(ride(west), true), 'Would be on the left, but it is cloudy.'); assert.match(seat(ride([[5, 52], [5, 51]])), /ahead of you/); assert.match(seat(ride(west, 'metro')), /above ground/);
  const dark = ride(west, 'train', '2026-12-21T20'), brief = ride(west, 'tram', '2026-06-21T11', 14); assert.deepEqual([dark, brief, ride(west, 'bus', '2026-06-21T11', 17)].map(r => view(r).is), ['dark', 'short', 'left']); assert.match(seat(dark), /^Dark/);
  const no = () => false; assert.equal(glance([ride(west)], no), 'Sun on the left, sit right for shade'); assert.equal(glance([brief, ride(west)], () => true), 'Train: cloudy, else sun on the left'); assert.equal(glance([dark, brief], no), 'Dark on the way, no sun'); assert.equal(glance([brief], no), 'Rides too short for a sun side'); assert.equal(glance([], no), '');
});
