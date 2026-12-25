// The forecast for the places and moments someone is outside, and how much heavier walking gets by it. Nothing here touches the page.
const HOUR = 3600, KEEP = 15 * 60e3, known = new Map(), busy = new Map(); let paused = 0;
const cell = p => `${p.lat.toFixed(1)},${p.lon.toFixed(1)}`;      // about ten kilometers wide, so a service never sees an address
const json = async url => { const r = await fetch(url, {signal: AbortSignal.timeout(5000)}); if (!r.ok) throw new Error(r.status); return r.json(); };

// Both services become a list of {from, to, rate, chance, feels, wind, gust, cloud, code}, with rain as millimeters an hour.
export const fromOpen = w => {                      // Open-Meteo reports rain, chance and gusts for the time before each stamp
  const h = w.hourly, q = w.minutely_15, rows = h.time.slice(1).map((to, i) => ({from: h.time[i], to, rate: h.precipitation[i + 1] ?? 0, chance: h.precipitation_probability?.[i + 1] ?? 0, feels: h.apparent_temperature[i], wind: h.wind_speed_10m[i] ?? 0, gust: h.wind_gusts_10m[i + 1] ?? 0, cloud: h.cloud_cover[i] ?? 100, code: Math.max(h.weather_code[i] ?? 0, h.weather_code[i + 1] ?? 0)})).filter(r => r.feels != null);
  if (!q) return rows;
  const quarters = q.time.map((to, i) => { const r = rows.find(r => to > r.from && to <= r.to); return r && q.precipitation[i] != null && {...r, from: to - 900, to, rate: q.precipitation[i] * 4}; }).filter(Boolean);
  return [...quarters, ...rows];                    // the first match counts, so the coming hours are read by the quarter
};
export const fromMet = m => m.properties.timeseries.filter(x => x.data.next_1_hours).map(({time, data: {instant: {details: d}, next_1_hours: n}}) => {
  const from = Date.parse(time) / 1000, s = n.summary.symbol_code;
  return {from, to: from + HOUR, rate: n.details.precipitation_amount ?? 0, chance: n.details.probability_of_precipitation ?? 0, feels: d.apparent_air_temperature ?? d.air_temperature, wind: d.wind_speed * 3.6, gust: 0, cloud: d.cloud_area_fraction ?? 100, code: s.includes('thunder') ? 95 : /snow|sleet/.test(s) ? 71 : 0};
});

// {factor, bad, words}: a minute of walking counts as this many. Ordinary dry weather is one, and has no words.
export const judge = r => {
  const c = r.code, wet = r.rate >= .1;
  let [factor, first] = c >= 95 ? [3.5, 'a thunderstorm'] : [56, 57, 66, 67].includes(c) ? [3.5, 'freezing rain'] : wet && (c >= 71 && c <= 77 || c === 85 || c === 86) ? [2.5, 'snow'] : r.rate >= 4 ? [3.5, 'heavy rain'] : r.rate >= 1 ? [2.5, 'rain'] : wet ? [1.8, 'light rain'] : r.chance >= 60 ? [1.3, 'probable rain'] : [1, ''];
  const more = [];
  if (r.wind >= 50 || r.gust >= 75) { factor += 1; more.push('very strong wind'); } else if (r.wind >= 39) { factor += .5; more.push('strong wind'); }
  if (r.feels <= -5) { factor += .5; more.push('bitter cold'); } else if (r.feels <= 0) { factor += .2; more.push('freezing cold'); } else if (r.feels >= 32) { factor += .5; more.push('great heat'); } else if (r.feels >= 28) { factor += .2; more.push('heat'); }
  if (factor === 1 && r.cloud <= 30) return {factor: .8, bad: false, words: 'under a clear sky'};
  const all = [first, ...more].filter(Boolean).slice(0, 2); return {factor, bad: factor > 1, words: all.length ? `in ${all.join(' and ')}` : ''};
};

const get = async cells => {
  const at = cells.map(c => c.split(',')), keep = (c, rows) => known.set(c, {rows, at: Date.now()});
  if (Date.now() > paused) try {
    const all = [await json('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({latitude: at.map(p => p[0]), longitude: at.map(p => p[1]), timezone: 'GMT', timeformat: 'unixtime', forecast_days: 8, minutely_15: 'precipitation', forecast_minutely_15: 24, hourly: 'apparent_temperature,precipitation,precipitation_probability,weather_code,cloud_cover,wind_speed_10m,wind_gusts_10m'}))].flat();
    if (all.length !== cells.length) throw new Error('places'); return all.forEach((w, i) => keep(cells[i], fromOpen(w)));
  } catch { paused = Date.now() + 10 * 60e3; }      // try the other service for a while
  await Promise.all(at.slice(0, 6).map(([lat, lon], i) => json(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}`).then(m => keep(cells[i], fromMet(m))).catch(() => {})));
};
// spots: [{lon, lat, min}]. Fetches the forecast where most time is spent outside; the rest reads the nearest of those. Never fails, never takes long.
export const forecast = async (spots, most = 12) => {
  const need = new Map(); for (const p of spots) need.set(cell(p), (need.get(cell(p)) ?? 0) + p.min);
  const want = [...need].sort((a, b) => b[1] - a[1]).slice(0, most).map(([c]) => c).filter(c => !(Date.now() - known.get(c)?.at < KEEP)), fresh = want.filter(c => !busy.has(c));
  if (fresh.length) { const p = get(fresh).catch(() => {}).finally(() => fresh.forEach(c => busy.delete(c))); fresh.forEach(c => busy.set(c, p)); }
  await Promise.all(want.map(c => busy.get(c)));
};
const at = (p, t) => {
  let best = null, far = .5; for (const [c, k] of known) { if (Date.now() - k.at > 4 * KEEP) continue; const [lat, lon] = c.split(',').map(Number), d = Math.hypot(lat - p.lat, (lon - p.lon) * .62); if (d < far) { far = d; best = k; } }
  return best?.rows.find(r => t >= r.from && t < r.to);
};
export const weather = (p, t) => { const r = at(p, t); return r ? judge(r) : null; };      // null when it is not known for that place and moment
export const cloudy = (p, t) => (at(p, t)?.cloud ?? 0) >= 85;
