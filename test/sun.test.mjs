import test from 'node:test';
import assert from 'node:assert/strict';
import {sun, sides, seat} from '../public/live/sun.js';
const t = s => Date.parse(s) / 1000, close = (a, b, d) => assert.ok(Math.abs(a - b) < d, `${a} is not near ${b}`);

test('the sun stands where the seasons say', () => {
  let [h, d] = sun(t('2026-06-21T11:42:00Z'), 5, 52); close(h, 61.4, .3); close(d, 180, 2);                    // noon at 5 degrees east in summer
  [h, d] = sun(t('2026-12-21T11:38:00Z'), 5, 52); close(h, 14.6, .3); close(d, 180, 1);
  [h, d] = sun(t('2027-03-20T05:48:00Z'), 5, 52); close(h, 0, 1.2); close(d, 90, 2);                             // sunrise due east at the equinox
});
test('heading east at noon, the sun is on the right', () => {
  const s = sides([[4, 52], [5, 52], [6, 52]], t('2026-06-21T11:12:00Z'), t('2026-06-21T12:12:00Z')); close(s.right, 60, .01); assert.equal(s.left, 0);
  const ride = (path, kind = 'train', day = '2026-06-21T11') => ({kind, path, from: {at: t(day + ':12:00Z')}, to: {at: t(day + ':52:00Z')}});
  assert.equal(seat(ride([[6, 52], [5, 52]])), 'Facing forwards, the sun is on the left for 40 of 40 min. Sit on the right for shade.');
  assert.match(seat(ride([[5, 52], [5, 51]])), /ahead of you/); assert.equal(seat(ride([[6, 52], [5, 52]], 'metro')), ''); assert.equal(seat(ride([[6, 52], [5, 52]], 'train', '2026-12-21T20')), '');
});
