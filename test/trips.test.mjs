import test from 'node:test';
import assert from 'node:assert/strict';
import {shape, lineOf, readTrip, dutchTime, dutchText} from '../public/lazyroute/trips.js';

test('encoded lines become lon, lat', () => assert.deepEqual(shape('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5), [[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]));
test('lines get the names travellers know', () => {
  const name = (mode, routeShortName) => lineOf({mode, routeShortName});
  assert.deepEqual([name('REGIONAL_RAIL', 'IC20'), name('REGIONAL_RAIL', 'S43'), name('REGIONAL_RAIL', 'ICD18'), name('REGIONAL_RAIL', 'RS15'), name('BUS', '73'), name('SUBWAY', '52'), name('FERRY', '')], ['Intercity', 'Sprinter', 'Intercity direct', 'RS15', 'Bus 73', 'Metro 52', 'Ferry']);
});
test('Dutch clock times become moments, in winter and summer', () => {
  assert.equal(dutchTime('2026-12-25T12:30'), '2026-12-25T11:30:00.000Z'); assert.equal(dutchTime('2026-07-01T00:15'), '2026-06-30T22:15:00.000Z');
  assert.equal(dutchTime(''), null); assert.equal(dutchText(Date.parse('2026-12-25T23:30:00Z')), '2026-12-26T00:30');
});
test('a trip keeps delays, track changes, cancellations and current notices', () => {
  const p = (name, more) => ({name, lon: 5, lat: 52, ...more}), T = '2026-12-25T11:';
  const alert = (text, start, end) => ({headerText: 'x', descriptionText: text, impactPeriod: [{start, end}]});
  const t = readTrip({startTime: T + '00:00Z', endTime: T + '40:00Z', legs: [
    {mode: 'WALK', from: p('START'), to: p('A'), startTime: T + '00:00Z', endTime: T + '05:00Z', distance: 300},
    {mode: 'REGIONAL_RAIL', routeShortName: 'IC20', from: p('A', {track: '3', scheduledTrack: '2'}), to: p('B', {cancelled: true}), startTime: T + '09:00Z', scheduledStartTime: T + '05:00Z', endTime: T + '30:00Z', scheduledEndTime: T + '30:00Z', realTime: true, intermediateStops: [{}, {}],
      alerts: [alert('today', T + '00:00Z', T + '59:00Z'), alert('later', '2027-01-01T00:00:00Z', '2027-01-02T00:00:00Z')]},
    {mode: 'BUS', routeShortName: '5', from: p('B'), to: p('END'), startTime: T + '35:00Z', scheduledStartTime: T + '35:00Z', endTime: T + '40:00Z', scheduledEndTime: T + '40:00Z'}]});
  const [ic, bus] = t.rides;
  assert.deepEqual([t.changes, t.gone, ic.from.late, ic.from.moved, ic.to.late, ic.stops, ic.gone, ic.notes, bus.gone, bus.live], [1, true, 4, true, 0, 3, true, ['today'], false, false]);
});
