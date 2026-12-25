import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {network} from '../public/lazyroute/track.js';
import {bestOrder, total, guess, fairest, between} from '../public/lazyroute/errands.js';

test('the best order equals trying every order', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const every = a => a.length < 2 ? [a] : a.flatMap((x, i) => every([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
  for (const n of [1, 2, 4, 6]) for (const round of [true, false]) {
    const costs = Array.from({length: n + 1}, () => Array.from({length: n + 1}, () => Math.ceil(rnd() * 100))), got = bestOrder(costs, round);
    assert.deepEqual([...got].sort(), Array.from({length: n}, (_, i) => i + 1)); assert.equal(total(got, costs, round), Math.min(...every([...got]).map(o => total(o, costs, round))));
  }
});
test('ten stops are solved quickly', () => { const c = Array.from({length: 11}, (_, i) => Array.from({length: 11}, (_, j) => Math.abs(i - j))), t = performance.now(); assert.deepEqual(bestOrder(c, false), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); assert.ok(performance.now() - t < 1000); });
test('a guess walks when that is easier and rides when it is far', () => {
  const a = {lon: 5, lat: 52}, near = {lon: 5.005, lat: 52}, far = {lon: 5.2, lat: 52};
  assert.ok(guess(a, near, []).walk); const g = guess(a, far, [{lon: 5.2, lat: 52.001, min: 20, rides: 1}]); assert.ok(!g.walk && g.min > 20 && g.min < 24); assert.ok(guess(a, far, []).lost);
});
test('the fairest station is not next door to one person', () => {
  const st = (name, lon) => ({name, lon, lat: 52}), r = (lon, min, rides) => ({lon, lat: 52, min, rides}), S = [st('A', 5), st('M', 5.5), st('B', 6)];
  assert.deepEqual(fairest(S, [[r(5, 2, 0), r(5.5, 40, 1), r(6, 90, 3)], [r(6, 2, 0), r(5.5, 40, 1), r(5, 90, 3)]]).map(s => s.name)[0], 'M');
  assert.deepEqual(fairest(S, [[r(5, 2, 0)], [r(6, 2, 0)]]), []);
});
test('people at the ends of the country get the hubs in between, and every hub exists', () => {
  const all = network(JSON.parse(readFileSync(new URL('../public/lazyroute/rail.json', import.meta.url)))).all();
  assert.equal(between(all, [{lon: 5, lat: 52}], 99).length, 16); assert.ok(between(all, [{lon: 6.568, lat: 53.219}, {lon: 5.689, lat: 50.849}]).some(s => /Arnhem|Utrecht|Deventer/.test(s.name)));
});
