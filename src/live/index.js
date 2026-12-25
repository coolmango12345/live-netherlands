// Lazy Route: one Durable Object collects the open data feeds, shrinks them and hands them to every visitor.
// A feed is fetched only while someone is looking, and never more often than its `every`. Only the track record goes on by itself, every ten minutes.
import {DurableObject} from 'cloudflare:workers';
import {parseVehicles, parseTrains, parseRoutes, parseTrouble, domino, parseAlerts, trainNotices, localAlerts, localTrouble, stopNames} from './parse.js';
import {lookAt, fold, EVERY} from './record.js';

const UA = 'mangolabs.nl live map (+https://mangolabs.nl/lazyroute/)';
const OV = 'https://gtfs.ovapi.nl/nl/';

const get = async (url, headers = {}) => {
  const r = await fetch(url, {headers: {'user-agent': UA, ...headers}, signal: AbortSignal.timeout(20000)});
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return r;
};
const inflate = (bytes, format) => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)));

const range = async (url, from, to) => {
  const r = await get(url, {range: `bytes=${from}-${to}`});
  if (r.status !== 206) { await r.body?.cancel(); throw new Error('no partial downloads from ' + new URL(url).host); }
  return {bytes: new Uint8Array(await r.arrayBuffer()), size: +r.headers.get('content-range').split('/')[1]};
};
const timetable = async file => {                  // one file out of the 200 MB timetable, without downloading the rest
  const url = OV + 'gtfs-nl.zip', {size} = await range(url, 0, 1), {bytes} = await range(url, size - 4096, size - 1);
  const v = new DataView(bytes.buffer); let e = bytes.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('timetable has no index');
  let p = v.getUint32(e + 16, true) - (size - bytes.length); if (p < 0) throw new Error('timetable index is too long');
  for (; v.getUint32(p, true) === 0x02014b50; p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)) {
    if (new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + v.getUint16(p + 28, true))) !== file) continue;
    const len = v.getUint32(p + 20, true), at = v.getUint32(p + 42, true), {bytes: f} = await range(url, at, at + len + 1024);
    const d = new DataView(f.buffer), start = 30 + d.getUint16(26, true) + d.getUint16(28, true), body = f.subarray(start, start + len);
    return v.getUint16(p + 10, true) ? inflate(body, 'deflate-raw').text() : new TextDecoder().decode(body);
  }
  throw new Error('timetable has no ' + file);
};

const recent = {};                                 // the source refuses the same file twice within seconds, and three feeds read the train file
const feed = name => {
  const had = recent[name]; if (had && Date.now() - had.at < 40000) return had.file;
  const file = get(OV + name + '.pb').then(r => r.arrayBuffer()); recent[name] = {at: Date.now(), file}; file.catch(() => { if (recent[name]?.file === file) delete recent[name]; });
  setTimeout(() => { if (recent[name]?.file === file) delete recent[name]; }, 45000); return file;
};

const MIN = 60;
// every: seconds between fetches.
const FEEDS = {
  lines: {every: 720 * MIN, get: async () => parseRoutes(await timetable('routes.txt'))},
  transit: {every: MIN, get: async me => parseVehicles(await feed('vehiclePositions'), await me.lines())},
  trains: {every: MIN, get: async me => parseTrains(await feed('trainUpdates'), await me.lines())},
  trouble: {every: 2 * MIN, get: async me => { const [b, a] = await Promise.all([feed('trainUpdates'), feed('alerts')]); const lines = await me.lines(); return {...parseTrouble(b, lines), domino: domino(b, lines), notices: trainNotices(parseAlerts(a))}; }},
  local: {every: 3 * MIN, get: async me => { const [b, a] = await Promise.all([feed('tripUpdates'), feed('alerts')]), list = localAlerts(parseAlerts(a)); return localTrouble(list, b, await me.lines(), await me.names(list)); }},
};

export class LiveMap extends DurableObject {
  busy = {}; kept = {}; retry = {};
  async lines() { return (await this.value('lines'))?.data ?? {}; }
  async names(alerts) {                            // the names of the stops in these notices; the list of stops is large, so it is read again only for new ones
    const have = this.ctx.storage.kv.get('names') ?? {at: 0, map: {}}, now = Date.now() / 1000, ids = alerts.flatMap(a => a.stops.length > 300 ? [] : a.stops);
    if (now - have.at < 60 * MIN || ids.every(i => i in have.map)) return have.map;
    try { have.map = stopNames(await timetable('stops.txt'), ids); have.at = now; this.ctx.storage.kv.put('names', have); } catch (e) { console.error('names', e.message); }
    return have.map;
  }
  async value(name) {
    const have = this.kept[name] ??= this.ctx.storage.kv.get(name), now = Date.now() / 1000;
    if (have && now - have.checked < FEEDS[name].every || now < this.retry[name]) return have;
    const work = this.busy[name] ??= this.refresh(name, have).finally(() => delete this.busy[name]);
    return have && now - have.checked < 5 * FEEDS[name].every ? (this.ctx.waitUntil(work), have) : work;     // recent data now, newer data next time
  }
  async refresh(name, have) {
    try {
      const data = await FEEDS[name].get(this), next = {checked: Date.now() / 1000, data};
      this.ctx.storage.kv.put(name, next); return this.kept[name] = next;
    } catch (e) { console.error(name, e.message); this.retry[name] = Date.now() / 1000 + 45; return have; }
  }
  // The track record. The alarm sets the next one first, so that a failed look never ends the series.
  async alarm() {
    await this.ctx.storage.setAlarm(Date.now() + EVERY * 1000);
    try {
      const kv = this.ctx.storage.kv, days = lookAt(await feed('trainUpdates'), kv.get('days') ?? {}), today = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10).replaceAll('-', '');      // a day is closed at six in the morning, UTC
      if (Object.keys(days).some(d => d < today)) kv.put('record', fold(kv.get('record') ?? {trains: {}, days: 0}, days, today));
      kv.put('days', days);
    } catch (e) { console.error('record', e.message); await this.ctx.storage.setAlarm(Date.now() + 100000); }
  }
  async record(numbers) {
    const {trains = {}, days = 0, first = null} = this.ctx.storage.kv.get('record') ?? {}, now = this.ctx.storage.kv.get('days') ?? {}, out = {};
    for (const n of numbers) { const h = (trains[n] ?? '') + Object.keys(now).sort().slice(0, -1).map(d => now[d][n] ?? '').join(''); if (h) out[n] = h; }
    return {since: first ?? Object.keys(now).sort()[0] ?? null, days, trains: out};
  }
  async json(name) { if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + 5000); const v = await this.value(name); return v ? {old: Date.now() / 1000 - v.checked > 2 * FEEDS[name].every, text: JSON.stringify({checked: Math.round(v.checked), ...v.data})} : null; }
}

const TTL = {transit: 20, trains: 20, trouble: 45, local: 60};
export const live = async (request, env, ctx) => {
  if (request.method !== 'GET') return new Response(null, {status: 405, headers: {allow: 'GET'}});
  const {origin, pathname, searchParams} = new URL(request.url);
  if (pathname === '/lazyroute/data/record.json') {
    const numbers = [...new Set((searchParams.get('trains') ?? '').split(',').filter(n => /^\d{1,7}$/.test(n)))].slice(0, 80);
    return Response.json(await env.LIVE.get(env.LIVE.idFromName('nl'), {locationHint: 'weur'}).record(numbers), {headers: {'cache-control': 'private, max-age=600'}});
  }
  const key = origin + pathname, hit = await caches.default.match(key); if (hit) return hit;
  const feed = pathname.match(/^\/lazyroute\/data\/(\w+)\.json$/)?.[1];
  if (!Object.hasOwn(TTL, feed ?? '')) return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
  const v = await env.LIVE.get(env.LIVE.idFromName('nl'), {locationHint: 'weur'}).json(feed);
  if (!v) return Response.json({error: 'This source is not answering right now.'}, {status: 503, headers: {'cache-control': 'no-store'}});
  const r = new Response(v.text, {headers: {'content-type': 'application/json', 'cache-control': `public, max-age=${v.old ? 5 : TTL[feed]}`}});     // old: a newer one is on its way
  ctx.waitUntil(caches.default.put(key, r.clone())); return r;
};
