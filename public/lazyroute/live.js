import {Map as LiveMap} from './vendor/maplibre-gl.mjs';
import {network, position} from './track.js';
import {suggest, locate, here, exact, old, DOWN} from './places.js';
import {planner} from './planner.js';

const $ = id => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)');
const CREAM = '#fff1dc', INK = '#111a45', MANGO = '#ffb020', RED = '#ff4a4a', BLUE = '#8fd0ff', FONT = 'Gabarito,system-ui,sans-serif';
const TILES = 'https://api.pdok.nl/kadaster/brt-achtergrondkaart/ogc/v1/tiles/WebMercatorQuad/{z}/{y}/{x}?f=mvt';
const clock = t => new Date(t * 1000).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam'});
const now = () => Date.now() / 1000, NONE = {type: 'FeatureCollection', features: []};

// ---------- layers ----------
const LAYERS = {
  trains: {name: 'Trains', color: MANGO, every: 45, on: true},
  transit: {name: 'Bus, tram', color: CREAM, every: 45, on: true},
};
const data = {}, state = {};
try { const s = JSON.parse(localStorage.getItem('live-layers') ?? '{}'); for (const k in LAYERS) if (typeof s[k] === 'boolean') LAYERS[k].on = s[k]; } catch {}
const buttons = {};
for (const [k, l] of Object.entries(LAYERS)) {
  const b = buttons[k] = document.createElement('button'); b.style.setProperty('--c', l.color); b.innerHTML = '<b></b><span></span>'; b.firstChild.textContent = l.name; b.lastChild.textContent = 'Loading';
  b.setAttribute('aria-pressed', !!l.on);
  b.onclick = () => { l.on = !l.on; b.setAttribute('aria-pressed', l.on); try { localStorage.setItem('live-layers', JSON.stringify(Object.fromEntries(Object.entries(LAYERS).map(([n, m]) => [n, !!m.on])))); } catch {} show(k); };
  $('layers').append(b);
}
const more = buttons.trouble = document.createElement('button'); more.style.setProperty('--c', '#ff4a4a'); more.innerHTML = '<b>Disruptions</b><span>Loading</span>'; more.setAttribute('aria-haspopup', 'dialog'); $('layers').append(more);
const say = (k, t) => { buttons[k].lastChild.textContent = t; };

// ---------- map ----------
const color = (layer, type, paint, more = {}) => ({id: more.id ?? layer, type, source: 'nl', 'source-layer': layer, paint, ...more});
const kind = (...v) => ['in', ['get', 'vistext'], ['literal', v]];
const label = (id, size, min, places) => color('annotaties', 'symbol', {'text-color': '#c3cbee', 'text-halo-color': '#1d2963', 'text-halo-width': 1.2}, {id, minzoom: min, filter: places,
  layout: {'text-field': ['get', 'label'], 'text-font': ['Gabarito'], 'text-size': size, 'text-padding': 6, 'symbol-sort-key': ['-', 0, ['get', 'size']]}});
const map = new LiveMap({
  container: 'map', attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0, minZoom: 5.2, maxZoom: 16, maxBounds: [[-1, 48.6], [11.6, 55.6]], fadeDuration: 0,
  bounds: [[3.3, 50.72], [7.25, 53.6]], fitBoundsOptions: {padding: padding()},
  style: {version: 8, sources: {land: {type: 'geojson', data: '/lazyroute/land.json'}, trouble: {type: 'geojson', data: NONE}, trip: {type: 'geojson', data: NONE}, reach: {type: 'geojson', data: NONE}, nl: {type: 'vector', tiles: [TILES], minzoom: 7, maxzoom: 14, bounds: [2.5, 50.5, 7.6, 54]}}, layers: [
    {id: 'sea', type: 'background', paint: {'background-color': '#18235a'}},
    {id: 'land', type: 'fill', source: 'land', paint: {'fill-color': '#26357a', 'fill-antialias': false}},
    color('nederland', 'fill', {'fill-color': '#26357a'}, {minzoom: 8.5}),
    color('terreinvlak', 'fill', {'fill-color': '#31428e'}, {id: 'town', filter: kind('bebouwd gebied')}),
    color('terreinvlak', 'fill', {'fill-color': '#2a3b80'}, {id: 'wood', filter: kind('bos')}),
    {id: 'reach', type: 'circle', source: 'reach', layout: {'circle-sort-key': ['get', 'left']}, paint: {'circle-color': ['interpolate', ['linear'], ['get', 'left'], -1, '#2b7d92', -.66, '#3f9fa3', -.33, '#74c6a8', 0, '#d3f3b4'], 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 5, ['max', 1.5, ['*', ['get', 'size'], .000664]], 9, ['max', 3.5, ['*', ['get', 'size'], .0106]], 16, ['*', ['get', 'size'], 1.36]]}},
    color('waterdeelvlak', 'fill', {'fill-color': '#18235a'}, {filter: ['!', kind('droogvallend')]}),
    color('waterdeelvlak', 'fill', {'fill-color': '#1f2c69'}, {id: 'mud', filter: kind('droogvallend')}),
    {id: 'province', type: 'line', source: 'land', maxzoom: 9.5, paint: {'line-color': '#4356a6', 'line-width': 1}},
    color('gebouwvlak', 'fill', {'fill-color': '#3b4d9c'}, {minzoom: 13}),
    color('wegdeellijn', 'line', {'line-color': '#3d4f9e', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, .4, 16, 5]}, {id: 'street', minzoom: 11.5, filter: ['any', kind('lokale weg', 'regionale weg'), ['in', 'lokale weg', ['get', 'vistext']], ['in', 'regionale weg', ['get', 'vistext']]]}),
    color('wegdeellijn', 'line', {'line-color': '#4c5fb3', 'line-width': ['interpolate', ['linear'], ['zoom'], 7, .5, 12, 2, 16, 7]}, {id: 'motorway', minzoom: 7.5, filter: ['any', ['in', 'autosnelweg', ['get', 'vistext']], ['in', 'hoofdweg', ['get', 'vistext']]]}),
    color('spoorbaandeellijn', 'line', {'line-color': '#7f7aa8', 'line-width': 1}, {minzoom: 9}),
    {id: 'fewer', type: 'line', source: 'trouble', filter: ['==', ['get', 'level'], 1], paint: {'line-color': RED, 'line-width': 2.5, 'line-dasharray': [2, 1.5]}},
    {id: 'closed', type: 'line', source: 'trouble', filter: ['==', ['get', 'level'], 2], paint: {'line-color': RED, 'line-width': 4}},
    {id: 'tripedge', type: 'line', source: 'trip', filter: ['==', ['get', 'kind'], 'ride'], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': INK, 'line-width': 10}},
    {id: 'tripride', type: 'line', source: 'trip', filter: ['==', ['get', 'kind'], 'ride'], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': BLUE, 'line-width': 5}},
    {id: 'tripwalk', type: 'line', source: 'trip', filter: ['==', ['get', 'kind'], 'walk'], layout: {'line-cap': 'round'}, paint: {'line-color': BLUE, 'line-width': 5, 'line-dasharray': [0, 1.8]}},
    label('city', ['interpolate', ['linear'], ['zoom'], 6, 12, 12, 17], 7, ['==', ['get', 'vistext'], 'plaatsnamen']),
  ]},
});
map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
function padding() { const wide = innerWidth >= 760; return {top: wide ? 24 : 70, bottom: wide ? 24 : Math.min(innerHeight * .4, $('dock').offsetHeight + 40), left: wide ? 500 : 6, right: wide ? 24 : 6}; }

// ---------- getting data ----------
const waiting = {};
const load = async source => {
  if (waiting[source]) return; waiting[source] = true;
  try {
    const r = await fetch(`/lazyroute/data/${source}.json`); if (!r.ok) throw new Error(r.status);
    data[source] = await r.json(); state[source] = now() - data[source].checked > 2.2 * every[source] + 60 ? 'old' : 'ok'; got[source]?.(data[source]);
  } catch { state[source] = 'down'; for (const k in LAYERS) if (k === source && !data[source]) say(k, 'No answer'); if (source === 'trouble' && !data.trouble) say('trouble', 'No answer'); list(); }
  finally { waiting[source] = false; due[source] = now() + (state[source] === 'ok' ? every[source] : state[source] === 'old' ? 10 : 30); }
};
const due = {}, every = {...Object.fromEntries(Object.entries(LAYERS).map(([k, l]) => [k, l.every])), trouble: 90, local: 120}, wanted = s => s !== 'local' || $('trouble').open && tab === 'local';     // buses and trams only while someone looks at them
const tick = () => { if (!document.hidden) for (const s in every) if (wanted(s) && now() >= (due[s] ?? 0)) load(s); };
setInterval(tick, 1000); document.addEventListener('visibilitychange', tick);

let net = null, trains = [], buses = new globalThis.Map();
const rail = fetch('/lazyroute/rail.json').then(r => r.json()).then(j => { net = network(j); if (data.trains) got.trains(data.trains); if (data.trouble) got.trouble(data.trouble); });
const got = {
  trains(d) {
    if (!net) return;
    trains = d.trains.map(([number, line, by, end, late, stops]) => ({number, line, by, end, late, stops, legs: net.path(stops), t: d.t})).filter(t => t.legs.length);
    say('trains', d.trains.length.toLocaleString('en-GB'));
  },
  transit(d) {
    const next = new globalThis.Map(), at = now();
    for (const [id, lon, lat, line, late, age] of d.vehicles) {
      const old = buses.get(id), x = mx(lon / 1e5), y = my(lat / 1e5), seen = d.t - age; let fx = x, fy = y, start = at;
      if (old) { if (old.seen === seen) { old.line = d.lines[line]; next.set(id, old); continue; } const p = along(old, at); if (Math.hypot(p[0] - x, p[1] - y) < 1.2e-4) [fx, fy] = p; }
      next.set(id, {id, x, y, fx, fy, start, line: d.lines[line], late, seen});
    }
    buses = next; say('transit', d.vehicles.length.toLocaleString('en-GB'));
  },
  trouble(d) {
    if (!net) return;
    const n = d.cancelled.reduce((a, c) => a + c[3].length, 0) + d.short.reduce((a, s) => a + s[4], 0);
    say('trouble', n ? `${n} train${n === 1 ? '' : 's'}` : 'None'); more.setAttribute('aria-pressed', !!(n || d.areas.length)); paint(); list();
  },
  local() { list(); },
};

// ---------- disruptions ----------
let tab = 'trains', loaded = false;
const paint = () => {
  if (!loaded || !net || !data.trouble) return;
  map.getSource('trouble').setData({type: 'FeatureCollection', features: data.trouble.links.map(([a, b, level]) => ({type: 'Feature', properties: {level}, geometry: {type: 'LineString', coordinates: net.line(a, b)}})).filter(f => f.geometry.coordinates)});
  for (const l of ['fewer', 'closed']) map.setLayoutProperty(l, 'visibility', LAYERS.trains.on ? 'visible' : 'none');
};
map.once('load', () => { loaded = true; paint(); });
const el = (tag, text, ...kids) => { const e = document.createElement(tag); if (text) e.textContent = text; e.append(...kids.filter(Boolean)); return e; };
const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1), route = name => name.replace(/ ?<-> ?/g, ' - '), trainsOf = n => `${n} train${n === 1 ? '' : 's'}`;
const block = (title, rows, empty) => rows.length || empty ? [el('h3', title), ...(rows.length ? rows : [el('p', empty)])] : [];
const row = (title, text) => { const r = el('div', '', el('strong', title), text && el('span', text)); r.className = 'row'; return r; };
const nsFirst = (a, b) => (b[1] === 'NS') - (a[1] === 'NS');
const lineName = (line, by) => by === 'NS' ? `NS ${line}` : `${OPERATOR[by] ?? by} ${line}`;
const list = () => {
  if (!$('trouble').open) return; const d = data[tab === 'trains' ? 'trouble' : 'local'], out = $('troubles');
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.value === tab); $('find').hidden = tab === 'trains';
  if (!d || tab === 'trains' && !net) return out.replaceChildren(el('p', state[tab === 'trains' ? 'trouble' : 'local'] === 'down' ? 'The source is not answering right now. This list tries again by itself.' : 'Loading'));
  if (tab === 'trains') {
    const areas = d.areas.map(([between, names, all]) => {
      const gone = d.links.filter(([a, b]) => all.includes(a) && all.includes(b)).every(l => l[2] === 2), r = row(`${between ? 'Between' : 'Around'} ${and(names.map(net.name))}`, gone ? 'No trains in the coming two hours.' : 'Fewer trains or none in the coming two hours.'), b = el('button', 'Show on map');
      b.onclick = () => { $('trouble').close(); const p = all.map(net.place).filter(Boolean), x = p.map(c => c[0]), y = p.map(c => c[1]); map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], {padding: padding(), maxZoom: 11, animate: !still.matches}); }; r.append(b); return r;
    });
    out.replaceChildren(
      ...block('Where trains are missing', areas, 'No stretch is missing many trains right now.'),
      ...block('Cancelled', d.cancelled.toSorted((a, b) => nsFirst(a, b) || b[3].length - a[3].length).map(([line, by, name, at]) => row(`${lineName(line, by)}, ${route(name)}`, `Departures ${and(at.map(clock))}`)), 'No cancelled trains right now.'),
      ...block('Running part of the way', d.short.toSorted((a, b) => nsFirst(a, b) || b[4] - a[4]).map(([line, by, ends, missing, n]) => row(`${lineName(line, by)}, only ${ends.map(net.name).join(' - ')}`, `${trainsOf(n)} not serving ${and(missing.map(net.name))}`))),
      ...block('Connections about to break', Object.entries(d.domino ?? {}).map(([n, [line, who, end, late]]) => [n, line, who, end, late, broken(n)]).filter(x => x[5].length).sort((a, b) => b[5].length - a[5].length).slice(0, 20).map(([n, line, who, end, late, b]) => { const r = row(`${lineName(line, who)} to ${net.name(end)}, ${Math.round(late / 60)} min late`, 'Likely to miss:'); for (const m of b) r.append(el('span', missed(m))); return r; })),
      ...block('Works and notices', d.notices.map(([title, text, to]) => row(title, `${text}${to && to < now() + 4e7 ? ` Until ${new Date(to * 1000).toLocaleDateString('en-GB', {day: 'numeric', month: 'long', timeZone: 'Europe/Amsterdam'})}.` : ''}`))));
  } else {
    const q = $('find').value.trim().toLowerCase(), has = (...t) => t.flat().join(' ').toLowerCase().includes(q);
    const off = d.cancelled.filter(([line, , by, name]) => has(line, by, OPERATOR[by] ?? '', name)), notes = d.notices.filter(([by, text, , lines, stops]) => has(by, OPERATOR[by] ?? '', text, lines, stops));
    out.replaceChildren(
      ...block('Cancelled', off.map(([line, type, by, name, at]) => row(`${OPERATOR[by] ?? by} ${['tram', 'metro', , 'bus', 'ferry'][type] ?? 'line'} ${line}${/^Lijn/.test(name) ? '' : ', ' + name}`, `Departures ${and(at.map(clock))}`)), q ? 'No cancellations match.' : 'No cancellations right now.'),
      ...block('Detours and closed stops, newest first', notes.slice(0, 40).map(([by, text, , , stops, n]) => row(stops.length ? stops.slice(0, 3).join('; ') + (n > 3 ? ` and ${n - 3} more` : '') : OPERATOR[by] ?? by, `${OPERATOR[by] ?? by}. ${text}`)), 'No notices match.'),
      ...(notes.length > 40 ? [el('p', `${notes.length - 40} more. Search for a place or line to find them.`)] : []));
  }
};
more.onclick = () => { $('trouble').showModal(); $('trouble').scrollTop = 0; list(); tick(); };
for (const b of $('tabs').children) b.onclick = () => { tab = b.value; list(); tick(); };
$('find').oninput = list;

const show = k => {
  const on = LAYERS[k].on;
  if (k === 'trains') paint();
  if (picked && picked.k === k && !on) close();
  dirty = true;
};

// ---------- drawing ----------
const mx = lon => lon / 360 + .5, my = lat => .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
const cv = $('over'), g = cv.getContext('2d'); let home = null; try { const p = JSON.parse(localStorage.getItem('live-place')); if (Number.isFinite(p?.lon) && Number.isFinite(p.lat)) home = p; } catch {}
let W = 0, H = 0, view = null, dirty = true, hits = [], picked = null, trip = null, reaching = false;      // reaching: the reach map is on, and buses would hide it
const size = () => { const d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); dirty = true; };
addEventListener('resize', size); size();
const along = (b, t) => { const k = Math.min(1, (t - b.start) / 45); return [b.fx + (b.x - b.fx) * k, b.fy + (b.y - b.fy) * k]; };

const words = (t, x, y, px, fill = CREAM, weight = 600) => { g.font = `${weight} ${px}px ${FONT}`; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = INK; g.strokeText(t, x, y); g.fillStyle = fill; g.fillText(t, x, y); };

const draw = () => {
  const c = map.getCenter(), z = map.getZoom(), S = 512 * 2 ** z, cx = mx(c.lng), cy = my(c.lat), left = cx - W / 2 / S, top = cy - H / 2 / S;
  const px = x => (x - left) * S, py = y => (y - top) * S, inside = (x, y, m = 16) => x > -m && y > -m && x < W + m && y < H + m, t = now();
  g.clearRect(0, 0, W, H); hits = []; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (LAYERS.transit.on && !reaching) {
    const r = Math.max(1, Math.min(6, 1 + (z - 7) * .75)), names = z > 13;
    for (const b of buses.values()) {
      const p = along(b, t), x = px(p[0]), y = py(p[1]); if (!inside(x, y)) continue;
      const [line, type] = b.line, tram = type < 2; hits.push([x, y, 'transit', b]);
      if (names && line) { g.font = `600 13px ${FONT}`; const w = Math.max(22, g.measureText(line).width + 10); g.fillStyle = tram ? '#ff9ec0' : CREAM; g.beginPath(); g.roundRect(x - w / 2, y - 10, w, 20, tram ? 10 : 4); g.fill(); g.fillStyle = INK; g.fillText(line, x, y + 1); }
      else if (r < 2) { g.globalAlpha = .8; g.fillStyle = tram ? '#ff9ec0' : CREAM; g.fillRect(x - r * .8, y - r * .8, r * 1.6, r * 1.6); g.globalAlpha = 1; }
      else { g.fillStyle = tram ? '#ff9ec0' : CREAM; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    }
  }
  if (LAYERS.trains.on) {
    const w = Math.max(2.4, Math.min(9, 2.4 + (z - 6) * .8)), l = w * 2.1;
    for (const q of trains) {
      const p = position(q.legs, t - q.t); if (!p) continue; const x = px(mx(p[0])), y = py(my(p[1])); if (!inside(x, y, 30)) continue; hits.push([x, y, 'trains', q]);
      const dx = Math.cos(p[2]) * l / 2, dy = -Math.sin(p[2]) * l / 2; g.lineCap = 'round';
      g.strokeStyle = INK; g.lineWidth = w + 2; g.beginPath(); g.moveTo(x - dx, y - dy); g.lineTo(x + dx, y + dy); g.stroke(); g.strokeStyle = q.late >= 300 ? '#ff7a45' : MANGO; g.lineWidth = w; g.stroke();
      if (data.trouble?.domino?.[q.number]) { g.strokeStyle = RED; g.lineWidth = 2; g.beginPath(); g.arc(x, y, l * .8 + 3, 0, 7); g.stroke(); }
      if (z > 10) words(q.line, x, y - w - 9, 13, MANGO);
    }
  }
  if (home) {
    const x = px(mx(home.lon)), y = py(my(home.lat));
    const r = home.acc ? home.acc / 40075017 / Math.cos(home.lat * Math.PI / 180) * S : 0;      // somewhere inside this circle
    if (r > 6) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#8fd0ff2e'; g.strokeStyle = '#8fd0ff'; g.lineWidth = 1.5; g.fill(); g.stroke(); }
    if (inside(x, y, 30)) { hits.push([x, y - 13, 'home', home]); g.fillStyle = '#8fd0ff'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 7.5, y - 11); g.arc(x, y - 16, 9, 2.56, .58); g.closePath(); g.fill(); g.stroke(); g.fillStyle = INK; g.beginPath(); g.arc(x, y - 16, 3.5, 0, 7); g.fill(); }
  }
  if (trip) for (const [lon, lat, name, side] of trip) {
    const x = px(mx(lon)), y = py(my(lat)); if (!inside(x, y, 40)) continue;
    g.fillStyle = side ? CREAM : INK; g.strokeStyle = side ? INK : BLUE; g.lineWidth = 3; g.beginPath(); g.arc(x, y, side ? 8 : 5, 0, 7); g.fill(); g.stroke(); if (side || z > 11) words(name, x, y + 21, 14);
  }
  if (picked?.at) { const [x, y] = picked.at(px, py, t); g.strokeStyle = CREAM; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 17, 0, 7); g.stroke(); }
  view = {px, py};
};
let last = 0;
const loop = at => {
  requestAnimationFrame(loop); if (document.hidden) return;
  const gap = at - last, moving = map.isMoving(); if (!dirty && !moving && gap < (still.matches ? 1000 : 32)) return;
  last = at; dirty = false; draw();
};
requestAnimationFrame(loop); map.on('move', () => { dirty = true; });

// ---------- tapping ----------
const OPERATOR = {NS: 'NS', ARR: 'Arriva', CXX: 'Connexxion', QBUZZ: 'Qbuzz', RNET: 'R-net', RRREIS: 'RRReis', NSI: 'NS International', KEOLIS: 'Keolis', 'BRAVO:CXX': 'Bravo', 'BRAVO:ARR': 'Bravo', HERMES: 'Hermes', TRANSDEV: 'Transdev', ALLGO: 'allGo', DOORZEELAND: 'Door Zeeland', WATERBUS: 'Waterbus', UOV: 'U-OV', BN: 'Breng', DELIJN: 'De Lijn'};
const by = c => OPERATOR[c] ?? (c.includes(':') ? '' : c), lateness = s => s >= 60 ? `${Math.round(s / 60)} min late` : s <= -60 ? `${Math.round(-s / 60)} min early` : 'On time';
const tell = (title, ...lines) => { $('info').hidden = false; $('info').querySelector('h2').textContent = title; $('info').querySelector('div').replaceChildren(...lines.filter(Boolean).map(l => { const p = document.createElement('p'); p.textContent = l; return p; })); };
const close = () => { picked = null; $('info').hidden = true; dirty = true; };
$('info').querySelector('button').onclick = close;
const spot = (lon, lat) => (px, py) => [px(mx(lon)), py(my(lat))];
// What a late train is about to break, from the disruptions feed.
const broken = n => (data.trouble?.domino?.[n]?.[4] ?? []).filter(b => b[4] > now() - 300);
const missed = ([at, line, who, end, leaves, next]) => `${net.name(at)}: ${lineName(line, who)} to ${net.name(end)} at ${clock(leaves)}${next ? `, next one ${clock(next)}` : ''}`;
const misses = n => { const b = broken(n); return b.length ? [`Likely to miss ${b.length === 1 ? 'a connection' : `${b.length} connections`}:`, ...b.slice(0, 4).map(missed), b.length > 4 && `And ${b.length - 4} more, listed under Disruptions.`] : []; };
const TELL = {
  home() { picked = {k: 'home'}; tell(home.name, ...home.at ? [`Your location at ${clock(home.at / 1000)}${old(home) ? `, ${new Date(home.at).toLocaleDateString('en-GB', {day: 'numeric', month: 'long'})}` : ''}`, exact(home)] : ['My place']); },
  trains(q) {
    const t = now() - q.t, stops = q.stops.filter(s => typeof s !== 'string'), next = stops.find(s => s[1] > t), leaving = stops.find(s => s[1] <= t && s[2] > t);
    picked = {k: 'trains', at: (px, py, n) => { const cur = trains.find(x => x.number === q.number) ?? q, p = position(cur.legs, n - cur.t); return [px(mx(p[0])), py(my(p[1]))]; }};
    tell(`${q.line || 'Train'} to ${net.name(q.end)}`, leaving ? `At ${net.name(leaving[0])}, leaves ${clock(q.t + leaving[2])}${leaving[3] ? ', track ' + leaving[3] : ''}` : '', next && `Next stop ${net.name(next[0])} at ${clock(q.t + next[1])}${next[3] ? ', track ' + next[3] : ''}`, [lateness(q.late), by(q.by) && `${by(q.by)} train ${q.number}`].filter(Boolean).join('. ') + '.', ...misses(q.number));
  },
  transit(b) {
    picked = {k: 'transit', at: (px, py, n) => { const p = along(buses.get(b.id) ?? b, n); return [px(p[0]), py(p[1])]; }};
    const [line, type, op] = b.line; tell(`${['Tram', 'Metro', 'Train', 'Bus', 'Ferry'][type] ?? 'Bus'} ${line}`.trim(), [by(op), lateness(b.late)].filter(Boolean).join('. ') + `. Seen at ${clock(b.seen)}.`);
  },
};
map.on('click', e => {
  const {x, y} = e.point; let best = null, d = 26; const order = {trains: 6, home: 4, transit: 0};
  for (const h of hits) { const q = Math.hypot(h[0] - x, h[1] - y) - order[h[2]]; if (q < d) { d = q; best = h; } }
  if (best) { TELL[best[2]](best[3]); dirty = true; } else close();
});
map.on('mousemove', e => { map.getCanvas().style.cursor = hits.some(h => Math.hypot(h[0] - e.point.x, h[1] - e.point.y) < 12) ? 'pointer' : ''; });

$('about').onclick = () => $('sources').showModal();
for (const d of [$('sources'), $('trouble'), $('place')]) d.onclick = e => { if (e.target === d) d.close(); };

// ---------- my place ----------
const note = t => { $('note').textContent = t; };
let typing = 0, turn = 0, options = [];
const setHome = p => {
  home = p; try { p ? localStorage.setItem('live-place', JSON.stringify(p)) : localStorage.removeItem('live-place'); } catch {}
  if (picked?.k === 'home') close(); dirty = true; saved();
};
const goHome = () => { $('place').close(); TELL.home(); map.flyTo({center: [home.lon, home.lat], zoom: !home.acc ? 14 : Math.max(9, Math.min(16.5, 16.5 - Math.log2(Math.max(30, home.acc) / 30))), animate: !still.matches}); };
const saved = () => { $('mine').hidden = !home; $('mine').querySelector('strong').textContent = home?.name ?? ''; $('gps').textContent = home?.at ? 'Update my location' : "Use this device's location"; };
const search = async q => {
  const mine = ++turn;
  if (q.trim().length < 2) { options = []; $('options').replaceChildren(); return note(''); }
  try {
    const r = await suggest(q); if (mine !== turn) return;
    options = r.found; note(r.note); $('options').replaceChildren(...options.map(o => { const b = el('button', o.name); b.type = 'button'; b.onclick = () => choose(o); return el('li', '', b); }));
  } catch { if (mine === turn) note(DOWN); }
};
const choose = async o => { turn++; clearTimeout(typing); try { setHome(await locate(o)); goHome(); } catch { note(DOWN); } };
$('here').onclick = () => { turn++; $('q').value = ''; options = []; $('options').replaceChildren(); note(''); saved(); $('place').showModal(); };
$('q').oninput = () => { clearTimeout(typing); typing = setTimeout(() => search($('q').value), 200); };
$('seek').onsubmit = async e => { e.preventDefault(); clearTimeout(typing); await search($('q').value); if (options.length === 1) choose(options[0]); };
$('gps').onclick = async () => { note('Finding your exact location, this can take a few seconds'); try { setHome(await here()); goHome(); } catch (e) { note(e.message); } };
$('show').onclick = goHome; $('forget').onclick = () => { setHome(null); $('q').focus(); };

// ---------- trips ----------
const drawTrip = t => {
  if (!loaded) { map.once('load', () => drawTrip(t)); return; }
  trip = null; dirty = true; const line = (l, coordinates) => ({type: 'Feature', properties: {kind: l.kind === 'walk' ? 'walk' : 'ride'}, geometry: {type: 'LineString', coordinates}});
  if (loaded) map.getSource('trip').setData(t ? {type: 'FeatureCollection', features: t.legs.filter(l => l.path.length > 1).map(l => line(l, l.path))} : NONE);
  if (!t) return;
  const all = t.legs.flatMap(l => [[l.from.lon, l.from.lat], ...l.path, [l.to.lon, l.to.lat]]), x = all.map(c => c[0]), y = all.map(c => c[1]), a = t.legs[0].from, b = t.legs.at(-1).to;
  trip = t.marks ?? [...t.rides.slice(1).map(l => [l.from.lon, l.from.lat, l.from.name]), [a.lon, a.lat, 'Start', 1], [b.lon, b.lat, 'End', 1]];
  close(); const room = padding(); room.top = Math.max(room.top, 90) + 20; room.right += 34; room.left += innerWidth < 760 ? 34 : 0; room.bottom += 24;
  map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], {padding: room, maxZoom: 15, animate: !still.matches});
};
// Everywhere within reach, as circles you could still walk; lighter is sooner.
const paintReach = (all, from, minutes) => {
  if (!loaded) return; reaching = !!all; dirty = true; map.getSource('reach').setData(!all ? NONE : {type: 'FeatureCollection', features: [{...from, min: 0}, ...all].map(p => ({type: 'Feature', properties: {left: -p.min / minutes, size: Math.min(15, Math.max(3, minutes - p.min)) * 60}, geometry: {type: 'Point', coordinates: [p.lon, p.lat]}}))});
  if (!all) return; const x = all.map(p => p.lon), y = all.map(p => p.lat); close(); trip = [[from.lon, from.lat, 'Start', 1]]; dirty = true;
  if (all.length) map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], {padding: padding(), maxZoom: 14, animate: !still.matches});
};
const places = q => net ? net.find(q).map(([name, lon, lat]) => ({name, lon, lat, hint: 'Train station'})) : []; places.all = () => net ? net.all() : [];
planner({home: () => home, draw: drawTrip, paint: paintReach, stations: places});
tick();
window.started = true;
