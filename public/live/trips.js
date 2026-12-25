// Reads trips from Transitous (https://transitous.org), the open planner. Nothing here touches the page.
import {ask as get} from './ask.js';
import {load, slower} from './weights.js';
const API = 'https://api.transitous.org/api/v6/plan', MODES = 'RAIL,SUBWAY,TRAM,BUS,FERRY', ZONE = 'Europe/Amsterdam';
const secs = t => Date.parse(t) / 1000;

export const shape = (text, digits) => {            // Google's encoded line, as [lon, lat]
  const out = [], f = 10 ** digits; let i = 0, lat = 0, lon = 0;
  const next = () => { let v = 0, m = 1, b; do { b = text.charCodeAt(i++) - 63; v += (b & 31) * m; m *= 32; } while (b >= 32); return v % 2 ? -(v + 1) / 2 : v / 2; };
  while (i < text.length) { lat += next(); lon += next(); out.push([lon / f, lat / f]); }
  return out;
};
export const kindOf = mode => mode === 'WALK' ? 'walk' : mode === 'BUS' || mode === 'COACH' ? 'bus' : mode === 'TRAM' ? 'tram' : mode === 'SUBWAY' ? 'metro' : mode === 'FERRY' ? 'ferry' : 'train';
export const lineOf = l => {                        // NS calls its series IC20 and S43, travellers know them as Intercity and Sprinter
  const line = l.routeShortName || l.displayName || '', kind = kindOf(l.mode);
  if (kind === 'train') return line.replace(/^ICD\d*$/, 'Intercity direct').replace(/^IC\d+$/, 'Intercity').replace(/^S\d+$/, 'Sprinter') || 'Train';
  return `${kind[0].toUpperCase()}${kind.slice(1)} ${line}`.trim();
};
const end = (p, time, plan) => ({name: p.name, lon: p.lon, lat: p.lat, at: secs(time), late: Math.round((secs(time) - secs(plan ?? time)) / 60), track: p.track ?? '', place: p.parentId ?? p.stopId ?? '', moved: !!p.track && !!p.scheduledTrack && p.track !== p.scheduledTrack});

export const readTrip = i => {
  const all = i.legs.map(l => {
    const kind = kindOf(l.mode), from = end(l.from, l.startTime, l.scheduledStartTime), to = end(l.to, l.endTime, l.scheduledEndTime);
    const notes = (l.alerts ?? []).filter(a => a.headerText && (!a.impactPeriod?.length || a.impactPeriod.some(p => (!p.start || secs(p.start) <= to.at) && (!p.end || secs(p.end) >= from.at)))).map(a => a.descriptionText || a.headerText);
    return {kind, id: l.tripId ?? '', number: kind === 'train' ? l.tripShortName ?? '' : '', calls: (l.intermediateStops ?? []).filter(s => s.departure && !s.cancelled && s.pickupType !== 'NOT_ALLOWED').map(s => end(s, s.departure)), line: kind === 'walk' ? '' : lineOf(l), by: l.agencyName ?? '', to, from, toward: l.headsign ?? '', stops: (l.intermediateStops?.length ?? 0) + 1, meters: l.distance ?? 0,
      gone: !!(l.cancelled || l.from.cancelled || l.to.cancelled), live: !!l.realTime, notes: [...new Set(notes)], path: l.legGeometry?.points ? shape(l.legGeometry.points, l.legGeometry.precision ?? 6) : []};
  });
  const rides = all.filter(l => l.kind !== 'walk');
  return {start: secs(i.startTime), end: secs(i.endTime), changes: Math.max(0, rides.length - 1), gone: rides.some(l => l.gone), legs: all, rides};
};

export const dutchTime = text => {                  // "2026-12-25T12:30" on a Dutch clock, as a moment
  const guess = Date.parse(text + 'Z'); if (!guess) return null;
  const shift = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'}).formatToParts(t).map(x => [x.type, x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000; };
  return new Date(guess - shift(guess - shift(guess))).toISOString();
};
export const dutchText = t => new Date(t).toLocaleString('sv-SE', {timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'}).replace(' ', 'T');

// With heavy bags: a slower pace, real walking times between stops instead of the shortest allowed, and more time to change on the spot.
const pace = () => load.bags ? {pedestrianSpeed: .9, useRoutedTransfers: true, transferTimeFactor: 1.5} : {};
const ask = async (from, to, more) => {
  const q = new URLSearchParams({fromPlace: `${from.lat},${from.lon}`, toPlace: `${to.lat},${to.lon}`, transitModes: MODES, ...pace(), ...more});
  return get(`${API}?${q}`);
};
const read = j => j.itineraries.map(readTrip).filter(t => t.rides.length);

export const plan = async ({from, to, time, arrive, page, light}) => {
  const when = {...time && {time}, ...arrive && {arriveBy: true}, ...page && {pageCursor: page}};
  const [all, easy] = await Promise.all([ask(from, to, {numItineraries: 8, ...when}), light ? null : ask(from, to, {numItineraries: 6, maxPreTransitTime: 360 * slower(), maxPostTransitTime: 360 * slower(), ...when}).catch(() => null)]);      // the second allows at most six minutes of walking at each end, eight with bags; a light question leaves it out
  let j = all, far = false;
  if (!j.itineraries.length && !j.direct?.length && !page) { far = true; j = await ask(from, to, {numItineraries: 5, maxPreTransitTime: 3600, maxPostTransitTime: 3600, searchWindow: 7200, ...when}); }      // far from any stop: allow an hour's walk
  return {trips: [...read(j), ...easy ? read(easy) : []], walk: j.direct?.length ? readTrip(j.direct[0]) : null, earlier: j.previousPageCursor, later: j.nextPageCursor, far};
};
export const onward = async (stop, to) => read(await ask(stop, to, {numItineraries: 3, time: new Date((stop.at + 60) * 1000).toISOString()}));      // from a stop, after a ride that did not go

// One vehicle today, stop by stop, with its live times: {stops, gone, live}
export const watch = async id => {
  const legs = (await get(`${API.replace('v6/plan', 'v6/trip')}?${new URLSearchParams({tripId: id})}`)).legs, when = (p, k) => { const now = p[k], was = p[`scheduled${k[0].toUpperCase()}${k.slice(1)}`] ?? now; return now ? {at: secs(now), plan: secs(was)} : null; };
  return {gone: legs.some(l => l.cancelled), live: legs.some(l => l.realTime), stops: legs.flatMap(l => [l.from, ...l.intermediateStops ?? [], l.to].map(p => ({name: p.name, lon: p.lon, lat: p.lat, place: p.parentId ?? p.stopId ?? '', track: p.track ?? '', moved: !!p.track && !!p.scheduledTrack && p.track !== p.scheduledTrack, gone: !!p.cancelled, comes: when(p, 'arrival'), leaves: when(p, 'departure')})))};
};
// Everywhere within some minutes: [{name, lon, lat, min, rides}], one entry a stop. The answer is large, so ask for no more time than needed.
export const reach = async (from, minutes, {time, rides} = {}) => {
  const q = new URLSearchParams({one: `${from.lat},${from.lon}`, maxTravelTime: minutes, transitModes: MODES, ...pace(), ...time && {time}, ...rides && {maxTransfers: rides - 1}});
  return (await get(`${API.replace('v6/plan', 'v1/one-to-all')}?${q}`, 30000)).all.map(({place, duration, k}) => ({name: place.name, lon: place.lon, lat: place.lat, min: duration, rides: k}));
};
