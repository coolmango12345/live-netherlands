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

export const here = () => new Promise((done, fail) => {
  if (!navigator.geolocation) return fail(new Error('This browser does not share a location. Enter a postcode instead.'));
  navigator.geolocation.getCurrentPosition(p => {
    const {longitude: lon, latitude: lat} = p.coords;
    if (lon < 3 || lon > 7.5 || lat < 50.6 || lat > 53.8) return fail(new Error('You are outside the Netherlands, and the map only covers the Netherlands.'));
    done({name: 'My location', lon, lat});
  }, () => fail(new Error('Your location was not shared. Allow it in your browser settings, or enter a postcode.')), {timeout: 10000, maximumAge: 60000});
});
