// How tiring a trip is, and what to do when one of its rides is cancelled. Nothing here touches the page.
// Effort is counted in minutes of walking in ordinary weather. The weights are in weights.js.
import {weights, heavier, slower, changing} from './weights.js';
import {sun} from './sun.js';
const MIN = 60;
export const LEVELS = ['Low effort', 'Medium effort', 'High effort'], LATE = 60 * MIN;

const OPEN = ['bus', 'tram', 'ferry'], half = (a, b) => ({lon: (a.lon + b.lon) / 2, lat: (a.lat + b.lat) / 2, at: (a.at + b.at) / 2});
// Where and when a trip is out in the open: walks, and waits for a bus, tram or ferry. Stations count as sheltered.
export const outside = trip => [...trip.legs.filter(l => l.kind === 'walk').map(l => ({...half(l.from, l.to), min: (l.to.at - l.from.at) / MIN})), ...trip.rides.slice(1).flatMap((r, i) => OPEN.includes(r.kind) ? [{...r.from, min: (r.from.at - trip.rides[i].to.at) / MIN}] : [])];

const dutch = new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Amsterdam', weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
const when = t => { const p = Object.fromEntries(dutch.formatToParts(t * 1000).map(x => [x.type, x.value])); return {hour: +p.hour + p.minute / 60, off: /Sat|Sun/.test(p.weekday) || ['1/1', '27/4', '25/12', '26/12'].includes(`${+p.day}/${+p.month}`)}; };
const peak = r => { const {hour, off} = when((r.from.at + r.to.at) / 2); return !off && (hour >= 6.5 && hour < 9 || hour >= 16 && hour < 18.5); };      // the rush hours of NS

export const effort = (trip, weather = () => null, w = weights) => {
  const p = {walking: 0, weather: 0, changes: changing(trip.changes, w), waiting: 0, 'tight changes': 0, 'long walks': 0, 'dark walks': 0, 'time in vehicles': 0, 'time in buses': 0, 'rush hour': 0, 'early or late': 0, bags: 0}, skies = []; let walk = 0, wait = 0, rush = 0, wet = 0;
  const sky = (at, t) => { const s = w.weather && weather(at, t); return s ? {...s, factor: Math.max(0, 1 + (s.factor - 1) * w.weather / 100)} : null; };
  for (const l of trip.legs) {
    const m = (l.to.at - l.from.at) / MIN;
    if (l.kind !== 'walk') { p['time in vehicles'] += w.sit * m; if (l.kind === 'bus') p['time in buses'] += w.bus * m; if (w.peak && l.kind === 'train' && peak(l)) p['rush hour'] += w.peak; continue; }
    const mid = half(l.from, l.to); l.sky = sky(mid, mid.at); walk += m; p.walking += w.walk * m; wet += w.walk * m * ((l.sky?.factor ?? 1) - 1); p['long walks'] += w.far * Math.max(0, m - 10);
    if (w.dark && sun(mid.at, mid.lon, mid.lat)[0] < -4) p['dark walks'] += w.dark * m; if (m >= 3) skies.push([m, l.sky]);
  }
  trip.rides.slice(1).forEach((r, i) => {
    const from = trip.rides[i], between = trip.legs.slice(trip.legs.indexOf(from) + 1, trip.legs.indexOf(r)).reduce((s, l) => s + l.to.at - l.from.at, 0), gap = r.from.at - from.to.at, open = OPEN.includes(r.kind);
    const m = Math.max(0, gap - between) / MIN; wait += m; p.waiting += (open ? w.stop : w.wait) * m; if (open) p.weather += w.stop * m * ((sky(r.from, r.from.at - m * 30)?.factor ?? 1) - 1); if (r.kind === 'train' && gap < 4 * MIN) { rush++; p['tight changes'] += gap < 2 * MIN ? w.rush : w.tight; }
  });
  p.bags = (p.walking + wet + p['long walks'] + p['dark walks'] + p.changes) * (heavier(w) - 1); p.weather += wet;
  if (w.odd) p['early or late'] = w.odd * ((when(trip.start).hour < 7) + (when(trip.end).hour >= 23 || when(trip.end).hour < 4));
  const points = Object.values(p).reduce((a, b) => a + b, 0);
  return {points, parts: p, level: points <= w.low ? 0 : points <= Math.max(w.low, w.medium) ? 1 : 2, walk: Math.round(walk), wait: Math.round(wait), rush, sky: sum(skies), known: !w.weather || !skies.length || skies.some(([, s]) => s)};
};
// The weather of all walks in a few words: the worst of them, and "partly" when the others are better.
const sum = skies => {
  const all = skies.filter(([, s]) => s), top = all.toSorted((a, b) => b[1].factor - a[1].factor)[0]?.[1]; if (!top?.words) return '';
  const same = all.every(([, s]) => s.words === top.words); return same ? top.words : top.bad ? `partly ${top.words}` : '';
};

// Easiest first, or fastest first. Ten minutes later counts as one minute of walking; for the fastest, a change has to save more than five minutes.
export const order = (trips, by, arrive) => {
  const first = Math.min(...trips.map(t => t.end)), last = Math.max(...trips.map(t => t.start)), lost = t => (arrive ? last - t.start : t.end - first) / MIN;
  const cost = t => (t.risk ?? 0) * weights.risk / 100 + (by === 'time' ? lost(t) + 5 * t.changes + t.effort.points / 100 : t.effort.points + lost(t) / 10);
  return trips.toSorted((a, b) => a.gone - b.gone || cost(a) - cost(b));
};
export const near = (trips, arrive) => { const go = trips.filter(t => !t.gone), first = Math.min(...go.map(t => t.end)), last = Math.max(...go.map(t => t.start)); return go.filter(t => (arrive ? last - t.start : t.end - first) <= 90 * MIN); };      // a backup is no reason to travel hours later
export const same = t => t.rides.map(r => `${r.id}@${r.from.name}`).join('|') || 'walk';

const meters = (a, b) => Math.hypot((a.lon - b.lon) * 68500, (a.lat - b.lat) * 111200);
const reach = (a, b) => { if (a.place && a.place === b.place) return 2 * MIN * slower(); const m = meters(a, b); return m < 350 ? (2 * MIN + m) * slower() : null; };      // seconds to get from one stop to another nearby, at one meter a second

// The way that arrives first when this ride does not go. You are at its stop at departure time, and can join any other known trip there or close by.
export const backup = (trip, ride, pool) => {
  let best = null; const goal = trip.end;
  for (const t of pool) t.rides.forEach((r, i) => {
    if (t.rides.slice(i).some(x => x.id === ride.id || x.gone)) return;
    for (const p of [r.from, ...r.calls]) {
      const needs = reach(ride.from, p); if (needs === null || p.at < ride.from.at + needs || best && (t.end > best.end || t.end === best.end && t.rides.length - i >= best.rides)) continue;
      best = {end: t.end, extra: t.end - goal, at: p.at, stop: p.name, track: p.track, moved: p.place !== ride.from.place, line: r.line, toward: r.toward, rides: t.rides.length - i, then: t.rides.slice(i + 1).map(x => x.line)};
    }
  });
  return best;
};
// limit: a moment the backup must still make, for trips that have to arrive by a set time
export const backups = (trip, pool, limit) => {
  const all = trip.rides.map(r => { const b = backup(trip, r, pool); return b && b.extra <= LATE ? b : null; });
  return {all, sure: !trip.gone && all.every(Boolean), onTime: !trip.gone && all.every(b => b && (!limit || b.end <= limit)), worst: Math.max(0, ...all.map(b => b?.extra ?? 0))};
};
