// Dutch addresses and postcodes, from PDOK.
const API = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/', FQ = 'type:(woonplaats OR postcode OR weg OR adres)';
const ask = async (path, params) => { const r = await fetch(API + path + '?' + new URLSearchParams(params), {signal: AbortSignal.timeout(12000)}); if (!r.ok) throw new Error(r.status); return (await r.json()).response.docs; };
const nice = d => d.weergavenaam.replace(/(\d{4})([A-Z]{2})\b/, '$1 $2');
export const DOWN = 'The address search is not answering. Try again in a moment.';

export const suggest = async q => {                // [{id, name}], and a note when there is something to say
  const text = q.trim().replace(/\b(\d{4})\s+([a-z]{2})\b/i, '$1$2'), code = text.match(/^\d{4}[a-z]{2}(?=\W)/i)?.[0];
  let docs = await ask('suggest', {q: text, rows: 6, fq: FQ}), note = '';
  if (!docs.length && code && (docs = await ask('suggest', {q: code, rows: 6, fq: FQ})).length) note = 'That house number was not found. These are near it.';
  if (!docs.length) note = 'No address found. Check the spelling, or try only the postcode.';
  return {found: docs.map(d => ({id: d.id, name: nice(d)})), note};
};
// Shops, museums and other places by name, from OpenStreetMap through Transitous. The register of addresses does not know them.
export const spots = async q => {
  if (q.trim().length < 4 || /^\s*\d{4}/.test(q)) return []; const r = await fetch('https://api.transitous.org/api/v1/geocode?' + new URLSearchParams({text: q, type: 'PLACE', place: '52.2,5.3', placeBias: 2, language: 'nl'}), {signal: AbortSignal.timeout(6000)}); if (!r.ok) return [];
  const seen = new Set(); return (await r.json()).filter(p => p.country === 'NL' && !seen.has(p.name) && seen.add(p.name)).slice(0, 4).map(p => { const town = p.areas?.find(a => a.default)?.name; return {name: town && !p.name.includes(town) ? `${p.name}, ${town}` : p.name, lon: p.lon, lat: p.lat, hint: 'Place'}; });
};
export const locate = async ({id, name}) => { const [r] = await ask('lookup', {id, fl: 'centroide_ll'}), [lon, lat] = r.centroide_ll.match(/[\d.]+/g).map(Number); return {name, lon, lat}; };

// This device's position. A first answer is often a rough one from the network, so wait for GPS to sharpen it: {lon, lat, acc}, acc in meters.
export const sharpen = (geo, {good = 20, wait = 7000, most = 20000} = {}) => new Promise((done, fail) => {
  let best = null, id = null, soon = 0; const end = e => { clearTimeout(soon); clearTimeout(late); if (id !== null) geo.clearWatch(id); best ? done(best) : fail(e); };
  const late = setTimeout(() => end(new Error('Your location could not be found. Try again near a window or outside, or enter a postcode.')), most);
  id = geo.watchPosition(({coords: c}) => {
    if (!best || c.accuracy <= best.acc) best = {lon: c.longitude, lat: c.latitude, acc: Math.round(c.accuracy)};
    if (best.acc <= good) end(); else soon ||= setTimeout(end, wait);
  }, e => { if (e.code === 1) { best = null; end(new Error('Your location was not shared. Allow it in your browser settings, or enter a postcode.')); } }, {enableHighAccuracy: true, maximumAge: 0, timeout: most});
});
export const exact = p => !p.acc ? '' : p.acc <= 100 ? `Exact to about ${Math.max(5, p.acc)} m.` : `Only exact to about ${p.acc < 950 ? `${Math.round(p.acc / 50) * 50} m` : `${(p.acc / 1000).toFixed(1)} km`}. On an iPhone, open Settings, Privacy & Security, Location Services, choose the browser or app you use and turn on Precise Location.`;
export const old = p => !!p?.at && Date.now() - p.at > 600000 || p?.name === 'My location' && !p.at;      // a device location says little after ten minutes
export const here = async () => {
  if (!navigator.geolocation) throw new Error('This browser does not share a location. Enter a postcode instead.');
  const p = await sharpen(navigator.geolocation); if (p.lon < 3 || p.lon > 7.5 || p.lat < 50.6 || p.lat > 53.8) throw new Error('You are outside the Netherlands, and the map only covers the Netherlands.');
  const [d] = await ask('reverse', {lat: p.lat.toFixed(6), lon: p.lon.toFixed(6), type: 'adres', distance: 200, rows: 1, fl: 'weergavenaam'}).catch(() => []);      // only the name: the trip starts at the position itself
  return {...p, at: Date.now(), name: d ? `${p.acc > 100 ? 'Around' : 'Near'} ${nice(d)}` : 'My location'};
};
