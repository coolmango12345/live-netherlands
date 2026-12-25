// Turns each open data feed into the small form that the map needs. Pure functions, checked by test/live.test.mjs.
const text = new TextDecoder();

// The few parts of Protocol Buffers that GTFS-realtime uses: calls on(field, value, wire type) for each field in b[p..end].
const read = (b, p, end, on) => {
  const varint = () => { let v = 0, m = 1, low = 0, i = 0, c; do { c = b[p++]; v += (c & 127) * m; m *= 128; if (i < 5) low |= (c & 127) << 7 * i; i++; } while (c > 127 && i < 10); return i === 10 ? low : v; };     // ten bytes means a negative number
  while (p < end) {
    const tag = varint(), field = Math.floor(tag / 8), wire = tag & 7;
    if (wire === 0) on(field, varint());
    else if (wire === 2) { const n = varint(); on(field, p, p + n); p += n; }
    else if (wire === 5) { on(field, p, p + 4); p += 4; }
    else if (wire === 1) { on(field, p, p + 8); p += 8; }
    else throw new Error('unexpected data in the transit feed');
  }
};
const str = (b, p, e) => text.decode(b.subarray(p, e));
const trip = (b, p, e) => {
  const t = {id: '', route: '', number: '', time: '', date: '', off: false};
  read(b, p, e, (f, x, y) => {
    if (f === 1) t.id = str(b, x, y); else if (f === 2) t.time = str(b, x, y); else if (f === 3) t.date = str(b, x, y); else if (f === 5) t.route = str(b, x, y); else if (f === 4) t.off = x === 3;
    else if (f === 1003) read(b, x, y, (g, v, w) => { if (g === 2) t.number = str(b, v, w); });
  });
  return t;
};
const entities = (buffer, on) => {
  const b = new Uint8Array(buffer); let t = 0;
  read(b, 0, b.length, (f, x, y) => { if (f === 1) read(b, x, y, (g, v) => { if (g === 3) t = v; }); });
  read(b, 0, b.length, (f, x, y) => { if (f === 2) on(b, x, y, t); });
  return t;
};

const cells = l => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? []).map(c => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
export const parseRoutes = csv => {                 // {route: [line, type, operator, name]}, type as in GTFS: 0 tram, 1 metro, 2 train, 3 bus, 4 ferry
  const [head, ...lines] = csv.split(/\r?\n/), h = cells(head), i = ['route_id', 'route_short_name', 'route_type', 'agency_id', 'route_long_name'].map(k => h.indexOf(k)), out = {};
  for (const l of lines) if (l) { const c = cells(l); out[c[i[0]]] = [c[i[1]], +c[i[2]], c[i[3]], c[i[4]] ?? '']; }
  return out;
};

export const parseVehicles = (buffer, routes) => {
  const lines = [], index = new Map(), v = [];
  const t = entities(buffer, (b, p, e, now) => read(b, p, e, (f, x, y) => {
    if (f !== 4) return;
    let tr, lat = 0, lon = 0, at = 0, late = 0; const view = new DataView(b.buffer);
    read(b, x, y, (g, i, j) => {
      if (g === 1) tr = trip(b, i, j); else if (g === 5) at = i;
      else if (g === 2) read(b, i, j, (k, q) => { if (k === 1) lat = view.getFloat32(q, true); if (k === 2) lon = view.getFloat32(q, true); });
      else if (g === 1003) read(b, i, j, (k, q) => { if (k === 1) late = q; });
    });
    if (!tr || lat < 50 || lat > 54 || lon < 3 || lon > 7.5 || now - at > 300) return;
    const [line, type, by] = routes[tr.route] ?? ['', 3, ''], key = line + '|' + type + '|' + by;
    if (!index.has(key)) index.set(key, lines.push([line, type, by]) - 1);
    v.push([tr.id, Math.round(lon * 1e5), Math.round(lat * 1e5), index.get(key), late, now - at]);
  }));
  return {t, lines, vehicles: v};                   // vehicle: trip, lon, lat, index in lines, seconds late, seconds since it was seen
};

export const trainTrips = (buffer, on) => entities(buffer, (b, p, e, now) => read(b, p, e, (f, x, y) => {     // on(trip, stops, now), with the stations that a train passes among its stops
  if (f !== 3) return;
  let tr; const stops = [];
  read(b, x, y, (g, i, j) => {
    if (g === 1) tr = trip(b, i, j);
    else if (g === 2) {
      const s = {c: '', a: 0, d: 0, late: 0, skip: false, track: ''};
      const event = (m, n, set) => read(b, m, n, (k, q) => { if (k === 2) set(q); if (k === 1) s.late = q; });
      read(b, i, j, (k, m, n) => {
        if (k === 2) event(m, n, q => s.a = q); else if (k === 3) event(m, n, q => s.d = q); else if (k === 5) s.skip = m === 1;
        else if (k === 1003) read(b, m, n, (l, q, r) => { if (l === 4) s.c = str(b, q, r); if (l === 2 && !s.track || l === 3) s.track = str(b, q, r); });
      });
      s.a ||= s.d; s.d ||= s.a; if (s.c) stops.push(s);
    }
  });
  if (tr) on(tr, stops, now);
}));

export const parseTrains = (buffer, routes, ahead = 600) => {
  const trains = [];
  const t = trainTrips(buffer, (tr, stops, now) => {
    if (tr.off) return;
    const [line, type, by] = routes[tr.route] ?? ['', 2, '']; if (type !== 2) return;
    const timed = stops.filter(s => s.a && !s.skip); if (timed.length < 2) return;
    const last = timed.at(-1); if (now > last.a + 30 || now < timed[0].d - 240) return;
    let from = 0, to = timed.length - 1;
    while (from < timed.length - 2 && timed[from + 1].d < now - 30) from++;
    while (to > from + 1 && timed[to - 1].a > now + ahead) to--;
    const next = timed.find(s => s.a > now) ?? last;
    trains.push([tr.number || tr.id, line, by, last.c, next.late,
      stops.slice(stops.indexOf(timed[from]), stops.indexOf(timed[to]) + 1).map(s => s.a && !s.skip ? [s.c, s.a - now, s.d - now, s.track] : s.c)]);
  });
  return {t, trains};                               // train: number, line, operator, last station, seconds late, stops as [station, arrives, leaves, track] or a station it passes
};

const zone = new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Amsterdam', hour: 'numeric', hourCycle: 'h23'});
export const serviceTime = (date, time) => {        // timetable times count from noon minus twelve hours and can pass 24:00
  const noon = Date.UTC(date.slice(0, 4), date.slice(4, 6) - 1, date.slice(6), 12), [h, m, s] = time.split(':').map(Number);
  return noon / 1000 - (zone.format(noon) - 12) * 3600 + (h - 12) * 3600 + m * 60 + s;
};

const HOUR = 3600, DAY = 24 * HOUR;
export const parseTrouble = (buffer, routes) => {
  const longest = {}, lost = {}, ran = {}, unserved = {}, off = [], cancelled = new Map(), short = new Map();
  const count = (o, a, b) => { const k = a < b ? a + '|' + b : b + '|' + a; o[k] = (o[k] ?? 0) + 1; }, soon = (t, now) => t > now - HOUR / 2 && t < now + 2 * HOUR;
  const t = trainTrips(buffer, (tr, stops, now) => {
    const [line, type, by, name] = routes[tr.route] ?? []; if (type !== 2) return;
    const codes = stops.map(s => s.c); if (!(longest[tr.route]?.length >= codes.length)) longest[tr.route] = codes;
    const real = stops.flatMap((s, i) => s.a && !s.skip ? [i] : []);
    if (tr.off || !real.length) {
      const start = tr.date && tr.time ? serviceTime(tr.date, tr.time) : 0; if (start < now - HOUR || start > now + DAY / 2) return;
      off.push([tr.route, start]); if (!cancelled.has(tr.route)) cancelled.set(tr.route, [line, by, name, []]); cancelled.get(tr.route)[3].push(start); return;
    }
    const a = real[0], b = real.at(-1); let next = 0;
    for (let i = 1; i < stops.length; i++) {
      while (next < real.length - 1 && real[next] < i) next++;
      if (soon(stops[real[next]].a, now)) count(i <= a || i > b ? lost : ran, codes[i - 1], codes[i]);
    }
    if (a === 0 && b === stops.length - 1 || stops[b].a < now || stops[a].d > now + DAY / 2) return;
    const ends = [codes[a], codes[b]].sort(), missing = [a > 0 && codes[0], b < stops.length - 1 && codes.at(-1)].filter(Boolean), key = [line, by, ...ends, missing].join();
    for (const c of missing) unserved[c] = (unserved[c] ?? 0) + 1;
    if (!short.has(key)) short.set(key, [line, by, ends, missing, 0]); short.get(key)[4]++;
  });
  for (const [route, start] of off) if (soon(start, t)) { const c = longest[route] ?? []; for (const e of [c[0], c.at(-1)]) if (e) unserved[e] = (unserved[e] ?? 0) + 1; for (let i = 1; i < c.length; i++) count(lost, c[i - 1], c[i]); }
  const links = []; for (const [k, n] of Object.entries(lost)) if (n > 1) { const r = ran[k] ?? 0; if (n >= r / 2) links.push([...k.split('|'), r ? 1 : 2]); }
  return {t, links, areas: areas(links, unserved), cancelled: [...cancelled.values()].map(c => { c[3].sort((a, b) => a - b); return c; }), short: [...short.values()]};
};                                                  // links: station, station, 2 without trains or 1 with fewer. areas: 1 between or 0 around, stations to name, all stations. short: line, operator, outer stations it serves, end stations it misses, trains

const areas = (links, unserved) => {                // joins neighbouring links; a plain stretch is named by its ends, a wider area by the stations that lose most trains
  const near = {}, out = [], done = new Set(); for (const [a, b] of links) { (near[a] ??= []).push(b); (near[b] ??= []).push(a); }
  for (const c of Object.keys(near)) if (!done.has(c)) {
    const all = [c]; done.add(c); for (const x of all) for (const y of near[x]) if (!done.has(y)) { done.add(y); all.push(y); }
    const ends = all.filter(x => near[x].length === 1), plain = ends.length === 2 && all.every(x => near[x].length < 3), worst = all.filter(x => unserved[x]).sort((x, y) => unserved[y] - unserved[x]).slice(0, 3);
    out.push([+plain, plain ? ends : worst.length ? worst : all.slice(0, 1), all]);
  }
  return out.sort((a, b) => b[2].length - a[2].length);
};

export const parseAlerts = buffer => {              // only those in force now
  const list = [], t = entities(buffer, (b, p, e, now) => {
    let id = ''; const a = {title: {}, text: {}, stops: [], routes: [], from: 0, to: 0}; let live = null;
    const words = (o, x, y) => read(b, x, y, (f, i, j) => { let s = '', l = ''; read(b, i, j, (g, m, n) => { if (g === 1) s = str(b, m, n); else if (g === 2) l = str(b, m, n).toLowerCase(); }); o[l || 'nl'] = s.replace(/\s+/g, ' ').trim(); });
    read(b, p, e, (f, x, y) => {
      if (f === 1) id = str(b, x, y);
      if (f === 5) read(b, x, y, (g, i, j) => {
        if (g === 1) { let from = 0, to = 0; read(b, i, j, (k, v) => { if (k === 1) from = v; if (k === 2) to = v; }); live ||= false; if (from <= now && (!to || to > now)) { live = true; a.from = from; a.to = to; } }
        else if (g === 5) read(b, i, j, (k, m, n) => { if (k === 2) a.routes.push(str(b, m, n)); if (k === 5) a.stops.push(str(b, m, n)); });
        else if (g === 10) words(a.title, i, j); else if (g === 11) words(a.text, i, j);
      });
    });
    if (live !== false) list.push({id, ...a});
  });
  return {t, list};
};
const LOCAL = /^(KV15|SIRI)/;                       // the notices of bus, tram and metro companies; the others are about trains
export const trainNotices = ({list}) => {           // only those with an English text, which leaves out notes such as where to find coffee
  const out = new Map(); for (const a of list) if (!LOCAL.test(a.id) && a.text.en) out.set(a.text.en, [a.title.en?.replace(/\.$/, '') ?? '', a.text.en, a.to, /:LAB/.test(a.id) ? 1 : 0]);
  return [...out.values()].sort((a, b) => b[3] - a[3]);
};                                                  // notice: title, text, until, 1 for engineering works

export const localAlerts = ({list}) => list.filter(a => LOCAL.test(a.id) && (a.text.nl || a.title.nl));
export const localTrouble = (alerts, buffer, routes, names) => {
  const lines = new Map(), notices = new Map();
  const t = entities(buffer, (b, p, e, now) => read(b, p, e, (f, x, y) => {
    if (f !== 3) return; let tr; read(b, x, y, (g, i, j) => { if (g === 1) tr = trip(b, i, j); });
    if (!tr?.off || !tr.time) return; const start = serviceTime(tr.date, tr.time); if (start < now - HOUR / 2 || start > now + DAY / 2) return;
    const [line, type, by, name] = routes[tr.route] ?? []; if (type === undefined || type === 2) return;
    if (!lines.has(tr.route)) lines.set(tr.route, [line, type, by, name, []]); lines.get(tr.route)[4].push(start);
  }));
  for (const a of alerts) {
    const by = a.id.startsWith('SIRI') ? 'GVB' : a.id.split(':')[1], text = (a.text.nl || a.title.nl).split(' -- ').at(-1).replace(/\s*Details: \S+$/, ''), key = by + text;
    const n = notices.get(key) ?? {by, text, from: 0, stops: new Set(), lines: new Set()}; notices.set(key, n); n.from = Math.max(n.from, a.from);
    for (const s of a.stops) if (names[s]) n.stops.add(names[s]); for (const r of a.routes) if (routes[r]) n.lines.add(routes[r][0]);
  }
  return {t, cancelled: [...lines.values()].map(l => { l[4].sort((a, b) => a - b); return l; }),
    notices: [...notices.values()].sort((a, b) => b.from - a.from).map(n => [n.by, n.text, n.from, [...n.lines].slice(0, 20), [...n.stops].slice(0, 30), n.stops.size])};
};                                                  // cancelled: line, type, operator, name, departures. notice: operator, text, since, lines, stops, number of stops

export const stopNames = (csv, ids) => {
  const out = {}, want = new Set(ids), [head, ...lines] = csv.split('\n'), at = cells(head.trim()).indexOf('stop_name');
  for (const l of lines) { const id = l.slice(0, l.indexOf(',')); if (want.has(id)) out[id] = cells(l.trim())[at]; }
  for (const id of want) out[id] ??= ''; return out;
};

// Domino: the connections that a late train is about to break. {number: [line, operator, last station, seconds late, [[station, line, operator, last station, leaves, next one or 0]]]}
export const domino = (buffer, routes) => {
  const late = [], leaving = {};
  const t = trainTrips(buffer, (tr, stops, now) => {
    const [line, type, by] = routes[tr.route] ?? []; if (type !== 2 || tr.off) return; const real = stops.filter(s => s.a && !s.skip); if (real.length < 2 || real.at(-1).a < now) return;
    const codes = real.map(s => s.c), me = {number: tr.number, line, by, codes, real};
    real.forEach((s, i) => { if (i < real.length - 1 && s.d > now - 60 && s.d < now + 3 * HOUR) (leaving[s.c] ??= []).push({me, i, d: s.d, plan: s.d - s.late}); });
    if (real[0].d < now + 600 && real.some(s => s.a > now && s.late >= 120)) late.push(me);
  });
  const out = {};
  for (const l of late) {
    const broken = [];
    l.real.forEach((s, i) => {
      if (!i || s.a < t || s.a > t + 1.5 * HOUR || s.late < 120) return; const ahead = new Set(l.codes.slice(i + 1)), here = leaving[s.c] ?? [];
      for (const o of here) {
        const spare = o.plan - (s.a - s.late), end = o.me.codes.at(-1), next = o.me.codes[o.i + 1]; if (o.me === l || spare < 120 || spare > 900 || o.d - s.a >= 60) continue;
        if (ahead.has(end) || ahead.has(next) || l.codes.slice(0, i).includes(next) || broken.some(b => b[1] === o.me.line && b[3] === end)) continue;      // same way on, or back where it came from
        const again = here.filter(x => x.me.line === o.me.line && x.me.codes.at(-1) === end && x.d >= s.a + 120).sort((a, b) => a.d - b.d)[0]; broken.push([s.c, o.me.line, o.me.by, end, o.d, again?.d ?? 0]);
      }
    });
    if (broken.length) out[l.number] = [l.line, l.by, l.codes.at(-1), l.real.find(s => s.a > t).late, broken.slice(0, 12)];
  }
  return out;
};
