import test from 'node:test';
import assert from 'node:assert/strict';
import {sharpen, exact, old} from '../public/lazyroute/places.js';

const device = steps => { const g = {on: 0, options: null, watchPosition(ok, no, o) { g.on++; g.options = o; steps.forEach(([ms, acc, code]) => setTimeout(() => g.on && (code ? no({code}) : ok({coords: {longitude: 5 + acc / 1e5, latitude: 52, accuracy: acc}})), ms)); return 1; }, clearWatch() { g.on--; }}; return g; };
test('a rough first position is not taken when a sharp one follows', async () => {
  const g = device([[1, 1500], [5, 90], [10, 8], [15, 5]]), p = await sharpen(g); assert.deepEqual([p.acc, g.on, g.options.enableHighAccuracy, g.options.maximumAge], [8, 0, true, 0]);
});
test('the best position so far wins when it never gets sharp, also when a later one is worse', async () => assert.equal((await sharpen(device([[1, 300], [3, 65], [6, 400]]), {wait: 20})).acc, 65));
test('no permission and no signal both say so', async () => { await assert.rejects(sharpen(device([[1, 0, 1]])), /not shared/); await assert.rejects(sharpen(device([[1, 0, 2]]), {most: 10}), /could not be found/); });
test('the page says how exact a position is, and when it is old', () => {
  assert.equal(exact({acc: 12}), 'Exact to about 12 m.'); assert.match(exact({acc: 3200}), /^Only exact to about 3\.2 km\..*Precise Location/); assert.equal(exact({}), '');
  assert.deepEqual([old({at: Date.now()}), old({at: Date.now() - 7e5}), old({name: 'My location'}), old({name: 'Damrak 1'}), old(null)], [false, true, true, false, false]);
});
