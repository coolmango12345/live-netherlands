import test from 'node:test';
import assert from 'node:assert/strict';
import {judge, fromOpen, fromMet, forecast, weather, cloudy} from '../public/lazyroute/weather.js';

const dry = {rate: 0, chance: 0, feels: 12, wind: 10, gust: 20, cloud: 80, code: 3}, is = more => { const j = judge({...dry, ...more}); return [j.factor, j.words]; };
const T = Math.floor(Date.now() / 3600e3) * 3600, hourly = {time: [T, T + 3600, T + 7200], apparent_temperature: [12, 12, 12], precipitation: [9, 0, 2], precipitation_probability: [0, 0, 90], weather_code: [3, 3, 61], cloud_cover: [80, 80, 90], wind_speed_10m: [10, 10, 10], wind_gusts_10m: [20, 20, 20]};

test('worse weather makes walking heavier, a clear sky lighter', () => {
  assert.deepEqual(is({}), [1, '']); assert.deepEqual(is({cloud: 10}), [.8, 'under a clear sky']); assert.deepEqual(is({rate: .3}), [1.8, 'in light rain']); assert.deepEqual(is({rate: 2}), [2.5, 'in rain']); assert.deepEqual(is({rate: 6}), [3.5, 'in heavy rain']);
  assert.deepEqual(is({rate: 2, wind: 42}), [3, 'in rain and strong wind']); assert.deepEqual(is({rate: 1, code: 73}), [2.5, 'in snow']); assert.deepEqual(is({code: 95}), [3.5, 'in a thunderstorm']); assert.deepEqual(is({cloud: 0, feels: -7}), [1.5, 'in bitter cold']); assert.deepEqual(is({chance: 70}), [1.3, 'in probable rain']);
});
test('rain is read for the hour before its stamp, and by the quarter where that is known', () => {
  const at = (rows, t) => rows.find(r => t >= r.from && t < r.to).rate; assert.equal(at(fromOpen({hourly}), T + 60), 0); assert.equal(at(fromOpen({hourly}), T + 3700), 2);
  const rows = fromOpen({hourly, minutely_15: {time: [T + 900, T + 1800], precipitation: [0, .5]}}); assert.equal(at(rows, T + 100), 0); assert.equal(at(rows, T + 1000), 2); assert.equal(at(rows, T + 2000), 0);
});
test('the second service steps in, addresses stay private, and no weather is no problem', async () => {
  const real = globalThis.fetch, asked = []; const met = {properties: {timeseries: [{time: new Date(T * 1000).toISOString(), data: {instant: {details: {air_temperature: 8, wind_speed: 3, cloud_area_fraction: 90}}, next_1_hours: {summary: {symbol_code: 'rain'}, details: {precipitation_amount: 1.5}}}}]}};
  assert.equal(fromMet(met)[0].rate, 1.5);
  try {
    globalThis.fetch = async url => { asked.push(url); return url.includes('open-meteo') ? {ok: false, status: 429} : {ok: true, json: async () => met}; };
    const p = {lon: 5.12345, lat: 52.09876, min: 5}; await forecast([p, {...p, lon: 5.13}]);
    assert.equal(weather(p, T + 60).words, 'in rain'); assert.equal(weather(p, T + 99999), null); assert.equal(cloudy(p, T + 60), true); assert.equal(cloudy(p, T + 99999), false); assert.equal(weather({lon: 6.5, lat: 53.2}, T + 60), null);
    assert.equal(asked.length, 2); assert.ok(asked.every(u => !u.includes('5.12') && !u.includes('52.09'))); await forecast([p]); assert.equal(asked.length, 2);
    globalThis.fetch = async () => { throw new Error('down'); }; await forecast([{lon: 4, lat: 51, min: 1}]); assert.equal(weather({lon: 4, lat: 51}, T), null);
  } finally { globalThis.fetch = real; }
});
