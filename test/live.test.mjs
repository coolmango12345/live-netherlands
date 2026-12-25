import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {domino, localAlerts, localTrouble, parseAlerts, parseRoutes, parseTrains, parseTrouble, parseVehicles, serviceTime, stopNames, trainNotices} from '../src/live/parse.js';
import {network, position} from '../public/lazyroute/track.js';

// a tiny Protocol Buffers writer, enough to make transit feeds
const varint = n => { let v = BigInt.asUintN(64, BigInt(n)); const b = []; do { b.push(Number(v & 127n) | (v > 127n ? 128 : 0)); v >>= 7n; } while (v); return b; };
const num = (f, n) => [...varint(f << 3), ...varint(n)], bytes = (f, b) => [...varint(f << 3 | 2), ...varint(b.length), ...b], str = (f, s) => bytes(f, [...Buffer.from(s)]);
const float = (f, x) => [...varint(f << 3 | 5), ...new Uint8Array(new Float32Array([x]).buffer)];
const feed = (t, ...entities) => new Uint8Array([...bytes(1, num(3, t)), ...entities.flatMap(e => bytes(2, e))]).buffer;
const T = 1_800_000_000, routes = {r1: ['IC32', 2, 'NS'], r2: ['14', 0, 'GVB'], r3: ['IC32', 3, 'NS']};

test('routes: quotes and columns in any order', () => {
  assert.deepEqual(parseRoutes('agency_id,route_id,route_type,route_short_name\nNS,r1,2,"IC 3, ""fast"""\n'), {r1: ['IC 3, "fast"', 2, 'NS', '']});
});

test('vehicles: position, early running, and old ones left out', () => {
  const v = (id, age, late) => bytes(4, [...bytes(1, [...str(1, id), ...str(5, 'r2')]), ...bytes(2, [...float(1, 52.37), ...float(2, 4.9)]), ...num(5, T - age), ...bytes(1003, num(1, late))]);
  const r = parseVehicles(feed(T, v('a', 20, -45), v('b', 900, 0)), routes);
  assert.deepEqual(r.lines, [['14', 0, 'GVB']]); assert.equal(r.vehicles.length, 1);
  const [id, lon, lat, line, late, age] = r.vehicles[0]; assert.deepEqual([id, line, late, age], ['a', 0, -45, 20]);
  assert.ok(Math.abs(lon - 490000) <= 1 && Math.abs(lat - 5237000) <= 1);
});

const stop = (code, a, d, skip) => bytes(2, [...(a === null ? [] : bytes(2, [...num(1, 60), ...num(2, T + a)])), ...(d === null ? [] : bytes(3, num(2, T + d))), ...(skip ? num(5, 1) : []), ...bytes(1003, [...str(2, '5'), ...str(4, code)])]);
const train = (n, route, ...stops) => bytes(3, [...bytes(1, [...str(1, n), ...str(5, route), ...bytes(1003, str(2, n))]), ...stops.flat()]);
test('trains: running ones only, with passed stations and without skipped stops or buses', () => {
  const r = parseTrains(feed(T, train('1', 'r1', stop('ut', null, -300), stop('bnk', null, null), stop('db', 100, 110, true), stop('ah', 1800, null)),
    train('2', 'r1', stop('ut', null, 4000), stop('ah', 5000, null)), train('3', 'r3', stop('ut', null, -300), stop('ah', 900, null))), routes);
  assert.equal(r.trains.length, 1); assert.deepEqual(r.trains[0], ['1', 'IC32', 'NS', 'ah', 60, [['ut', -300, -300, '5'], 'bnk', 'db', ['ah', 1800, 1800, '5']]]);
});

test('track: follows the line between stations and waits at them', () => {
  const net = network({stations: {a: ['A', 5, 52], b: ['B', 5.1, 52.1], c: ['C', 5.2, 52]}, track: {'a-b': [50000, 520000, 51000, 521000], 'c-b': [52000, 520000, 51000, 521000]}});
  const legs = net.path([['a', -60, 0], 'nowhere', ['c', 600, 660]]);
  assert.deepEqual(position(legs, -30).slice(0, 2), [5, 52]); assert.deepEqual(position(legs, 700).slice(0, 2), [5.2, 52]);
  const [lon, lat, , moving] = position(legs, 300); assert.ok(Math.abs(lon - 5.1) < 1e-6 && Math.abs(lat - 52.1) < 1e-6 && moving);
  let last = -1; for (let t = 0; t <= 600; t += 10) { const x = position(legs, t)[0]; assert.ok(x >= last); last = x; }
});

test('the real network connects the big stations by rail', () => {
  const net = network(JSON.parse(readFileSync(new URL('../public/lazyroute/rail.json', import.meta.url))));
  for (const [a, b] of [['asd', 'ut'], ['ut', 'ehv'], ['rtd', 'gvc'], ['zl', 'gn'], ['ah', 'nm'], ['ehv', 'mt']]) assert.ok(net.path([[a, 0, 0], [b, 900, 900]])[0].line.length > 10, a + '-' + b);
});

test('service times: winter, summer, after midnight and the night the clock changes', () => {
  const iso = (d, t) => new Date(serviceTime(d, t) * 1000).toISOString();
  assert.equal(iso('20261225', '13:54:00'), '2026-12-25T12:54:00.000Z'); assert.equal(iso('20260701', '08:00:00'), '2026-07-01T06:00:00.000Z');
  assert.equal(iso('20261225', '25:10:00'), '2026-12-26T00:10:00.000Z'); assert.equal(iso('20270328', '12:00:00'), '2027-03-28T10:00:00.000Z');
});

const local = t => new Date(t * 1000).toLocaleString('sv-SE', {timeZone: 'Europe/Amsterdam'}).split(' ');
const gone = (route, at) => { const [d, h] = local(at); return bytes(3, bytes(1, [...str(1, 'x'), ...str(2, h), ...str(3, d.replaceAll('-', '')), ...num(4, 3), ...str(5, route)])); };
test('trouble: closed and thinned stretches, cancelled and shortened trains', () => {
  const r = {r1: ['IC1', 2, 'NS', 'A <-> D'], r2: ['14', 3, 'GVB', '']}, cut = n => train(n, 'r1', stop('a', null, 600), stop('b', 1200, null), stop('c', null, null, true), stop('d', null, null, true));
  const whole = train('9', 'r1', stop('a', null, 600), stop('b', 1200, 1260), stop('c', null, null, true), stop('d', 2400, null));
  const only = parseTrouble(feed(T, cut('1'), cut('2')), r);
  assert.deepEqual(only.links, [['b', 'c', 2], ['c', 'd', 2]]); assert.deepEqual(only.short, [['IC1', 'NS', ['a', 'b'], ['d'], 2]]); assert.deepEqual(only.areas, [[1, ['b', 'd'], ['b', 'c', 'd']]]);
  const some = parseTrouble(feed(T, whole, gone('r1', T + 900), gone('r1', T + 1800), gone('r1', T + 90000), gone('r2', T + 900)), r);
  assert.deepEqual(some.links.map(l => l[2]), [1, 1, 1]); assert.deepEqual(some.cancelled, [['IC1', 'NS', 'A <-> D', [T + 900, T + 1800]]]); assert.deepEqual(some.short, []);
  assert.deepEqual(parseTrouble(feed(T, whole), r).links, []);
  const branch = n => train(n, 'r1', stop('a', null, 600), stop('b', 1200, null), stop('e', null, null, true));
  assert.deepEqual(parseTrouble(feed(T, cut('1'), cut('2'), cut('3'), branch('4'), branch('5'), train('6', 'r1', stop('f', null, null, true), stop('b', 900, null), stop('a', 1500, null)), train('7', 'r1', stop('f', null, null, true), stop('b', 900, null), stop('a', 1500, null))), r).areas.map(a => a.slice(0, 2)), [[0, ['d', 'e', 'f']]]);
});

test('notices: in force now, trains in English, buses with their stops', () => {
  const words = (...t) => t.flatMap(([l, s]) => bytes(1, [...str(1, s), ...str(2, l)]));
  const alert = (id, from, to, text, ...stops) => [...str(1, id), ...bytes(5, [...bytes(1, [...num(1, T + from), ...num(2, T + to)]), ...stops.flatMap(s => bytes(5, str(5, s))), ...bytes(11, words(...text))])];
  const a = parseAlerts(feed(T, alert('I+:LAB3:1', -9, 9, [['nl', 'Bussen'], ['en', 'Buses']]), alert('I+:LAB3:2', 5, 9, [['en', 'Later']]), alert('I+:3', -9, 9, [['nl', 'Koffie']]), alert('KV15:RET:1', -9, 9, [['nl', 'Halte vervalt']], 's1', 's2'), alert('KV15:RET:2', -9, -5, [['nl', 'Oud']])));
  assert.deepEqual(trainNotices(a), [['', 'Buses', T + 9, 1]]);
  const names = stopNames('stop_id,stop_code,stop_name\ns1,,"Delft, Markt"\ns9,,X\n', ['s1', 's2']); assert.deepEqual(names, {s1: 'Delft, Markt', s2: ''});
  const l = localTrouble(localAlerts(a), feed(T, gone('r2', T + 60), gone('r1', T + 60)), {r1: ['IC1', 2, 'NS', ''], r2: ['14', 0, 'GVB', 'Lijn 14']}, names);
  assert.deepEqual(l.notices, [['RET', 'Halte vervalt', T - 9, [], ['Delft, Markt'], 1]]); assert.deepEqual(l.cancelled, [['14', 0, 'GVB', 'Lijn 14', [T + 60]]]);
});

test('domino: a late train breaks only connections that were planned and are lost', () => {
  const halt = (code, at, late) => bytes(2, [...bytes(2, [...num(1, late), ...num(2, T + at)]), ...bytes(3, [...num(1, late), ...num(2, T + at)]), ...bytes(1003, str(4, code))]), r = {r1: ['IC1', 2, 'NS', ''], r2: ['S2', 2, 'NS', '']};
  const go = (n, route, ...stops) => train(n, route, ...stops), late = go('1', 'r1', halt('a', -600, 300), halt('b', 600, 300), halt('c', 1200, 300));
  const d = domino(feed(T, late, go('2', 'r2', halt('b', 600, 0), halt('x', 900, 0)), go('3', 'r2', halt('b', 2400, 0), halt('x', 2700, 0)), go('4', 'r2', halt('b', 610, 0), halt('a', 900, 0)), go('5', 'r2', halt('b', 1000, 0), halt('y', 1300, 0)), go('6', 'r2', halt('b', 610, 0), halt('c', 1300, 0))), r);
  assert.deepEqual(d, {1: ['IC1', 'NS', 'c', 300, [['b', 'S2', 'NS', 'x', T + 600, T + 2400]]]});
});
