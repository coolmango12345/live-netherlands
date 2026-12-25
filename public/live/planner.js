// The trip planner: a from and to address, a list of trips, and the chosen one on the map.
import {suggest, locate, here, DOWN} from './places.js';
import {plan, dutchTime, dutchText} from './trips.js';

const $ = id => document.getElementById(id), clock = t => new Date(t * 1000).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam'});
const el = (tag, cls, text, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids.filter(Boolean)); return e; };
const long = s => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const far = m => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`;

export const planner = ({home, stations, draw}) => {
  const say = t => { $('tripnote').textContent = t; }, ends = {}; let run = 0, shown = null, asked = null;

  for (const k of ['from', 'to']) {
    const input = $(k), box = $(k + 's'); let turn = 0, timer = 0, options = [];
    const set = p => { turn++; clearTimeout(timer); ends[k].place = p; input.value = p?.name ?? ''; box.replaceChildren(); options = []; };
    const pick = async o => { const mine = ++turn; try { const p = o.get ? await o.get() : o.id ? await locate(o) : o; if (mine !== turn) return null; set(p); say(''); return p; } catch (e) { if (mine === turn) say(o.get ? e.message : DOWN); return null; } };
    const offer = list => { options = list; box.replaceChildren(...list.map(o => { const b = el('button', '', o.label ?? o.name, o.hint && el('small', '', o.hint)); b.type = 'button'; b.onclick = async () => { if (o.get) say('Finding your location'); if (await pick(o) && k === 'from' && !ends.to.place) $('to').focus(); }; return el('li', '', '', b); })); };
    const quick = () => offer([home() && {...home(), label: 'My place', hint: home().name}, {name: '', label: 'My current location', get: here}].filter(Boolean));
    const search = async () => {
      const q = input.value, mine = ++turn; if (q.trim().length < 2) { say(''); return quick(); }
      try { const near = stations(q), {found, note} = await suggest(q); if (mine !== turn) return; offer([...near, ...found]); say(near.length ? '' : note); } catch { if (mine === turn) { offer(stations(q)); say(DOWN); } }
    };
    input.oninput = () => { ends[k].place = null; clearTimeout(timer); timer = setTimeout(search, 200); };
    input.onfocus = () => { input.select(); $(k === 'from' ? 'tos' : 'froms').replaceChildren(); if (ends[k].place || !input.value) quick(); };
    ends[k] = {place: null, set, settle: async () => { if (ends[k].place) return ends[k].place; clearTimeout(timer); await search(); return input.value.trim().length > 1 && options.length ? pick(options[0]) : null; }};
  }

  const when = () => { const now = $('when').value === 'now'; $('at').hidden = now; if (!now && !$('at').value) $('at').value = dutchText(Date.now()); };
  $('when').onchange = when;
  $('swap').onclick = () => { const a = ends.from.place, b = ends.to.place, x = $('from').value, y = $('to').value; ends.from.set(b); ends.to.set(a); $('from').value = y; $('to').value = x; if (a && b && asked) go(); };

  const time = (p, cls) => el('span', cls, clock(p.at), p.late > 0 && el('em', '', ` +${p.late}`), p.late < 0 && el('em', '', ` ${p.late}`));
  const stop = (p, name) => el('div', 'stop', '', time(p, 'clock'), el('strong', '', name ?? p.name), p.track && el('span', p.moved ? 'track new' : 'track', `${/^\d/.test(p.track) ? 'Track' : 'Stop'} ${p.track}`));
  const card = trip => {
    const {rides, legs} = trip, d = el('details', trip.gone ? 'trip gone' : 'trip'), first = rides[0], more = el('button', 'show', 'Show on map'); more.type = 'button';
    d.append(el('summary', '', '', el('span', 'times', `${clock(trip.start)} - ${clock(trip.end)}`), el('span', 'length', long(trip.end - trip.start)),
      el('span', 'lines', '', ...rides.map(l => el('b', l.kind, l.line))), el('span', 'extra', trip.gone ? 'Cancelled' : `${trip.changes ? `${trip.changes} change${trip.changes > 1 ? 's' : ''}` : 'No changes'}${first?.from.late > 0 ? `, first leaves ${first.from.late} min late` : ''}`)));
    const body = el('div', 'legs');
    legs.forEach((l, i) => {
      if (l.kind === 'walk') {
        const before = legs[i - 1], after = legs[i + 1];
        if (before && after) body.append(el('p', 'walk', `${long(after.from.at - before.to.at)} to change${l.meters > 150 ? `, walk ${far(l.meters)}` : ''}`));
        else { if (!before) body.append(stop(l.from, asked.from.name)); body.append(el('p', 'walk', `Walk ${long(l.to.at - l.from.at)}, ${far(l.meters)}`)); if (!after) body.append(stop(l.to, asked.to.name)); }
        return;
      }
      if (legs[i - 1] && legs[i - 1].kind !== 'walk') body.append(el('p', 'walk', `${long(l.from.at - legs[i - 1].to.at)} to change`));
      body.append(el('div', `leg ${l.kind}`, '', stop(l.from), el('p', '', '', el('b', l.kind, l.line), ` ${[l.by, l.toward && `towards ${l.toward}`].filter(Boolean).join(', ')}. ${l.gone ? 'Cancelled.' : `${l.stops} stop${l.stops > 1 ? 's' : ''}, ${long(l.to.at - l.from.at)}.`}${l.live ? '' : ' Timetable only.'}`), ...l.notes.map(n => el('p', 'note', n)), stop(l.to)));
    });
    more.onclick = () => { shown = trip; $('trip').close(); $('go').firstChild.textContent = `${clock(trip.start)} - ${clock(trip.end)}`; $('go').lastChild.textContent = `to ${asked.to.name}`; $('clear').hidden = false; draw(trip); };
    body.append(more); d.append(body); return d;
  };
  const clear = () => { shown = null; $('go').firstChild.textContent = 'Plan a trip'; $('go').lastChild.textContent = 'From address to address'; $('clear').hidden = true; draw(null); };

  const list = r => {
    const day = t => new Date(t * 1000).toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Amsterdam'}), rows = []; let last = day(Date.now() / 1000);
    if (r.walk && !asked.page) rows.push(card(r.walk));
    for (const t of asked.arrive ? r.trips.toReversed() : r.trips) { const d = day(t.start); if (d !== last) rows.push(el('h3', '', last = d)); rows.push(card(t)); }
    if (r.walk && !asked.page) { const w = rows[0]; w.querySelector('.lines').append(el('b', 'walk', 'Walk')); w.querySelector('.extra').textContent = 'The whole way'; }
    const step = (label, page) => { const b = el('button', 'soft', label); b.type = 'button'; b.onclick = () => go(page); return b; };
    $('trips').replaceChildren(...rows, el('div', 'steps', '', r.earlier && step('Earlier', r.earlier), r.later && step('Later', r.later)));
    say(!rows.length ? 'No trips found around this time. Try another time, or an address closer to a stop.' : r.far ? 'There is no stop close by, so these trips start or end with a long walk.' : `Times as of ${clock(Date.now() / 1000)}.`);
  };
  const go = async page => {
    const mine = ++run; $('plan').disabled = true; say('Looking for trips');
    try {
      if (!page) {
        for (const k of ['from', 'to']) if (!await ends[k].settle()) { if (mine === run) { if (!$(k).value.trim()) say(k === 'from' ? 'Enter where you leave from.' : 'Enter where you want to go.'); $(k).focus(); } return; }
        const w = $('when').value; asked = {from: ends.from.place, to: ends.to.place, arrive: w === 'arrive', time: w === 'now' ? null : dutchTime($('at').value)}; $('from').blur(); $('to').blur(); $('froms').replaceChildren(); $('tos').replaceChildren();
        say('Looking for trips');
      }
      const r = await plan(asked = {...asked, page}); if (mine === run) { list(r); $('tripnote').scrollIntoView({block: 'start'}); }
    } catch { if (mine === run) say('The trip planner is not answering. Try again in a moment.'); }
    finally { if (mine === run) $('plan').disabled = false; }
  };
  $('ask').onsubmit = e => { e.preventDefault(); go(); };
  $('go').onclick = () => { if (!ends.from.place && !$('from').value && home()) ends.from.set(home()); $('trip').showModal(); if (!asked) $(ends.from.place ? 'to' : 'from').focus(); };
  $('clear').onclick = clear;
  $('trip').onclick = e => { if (e.target === $('trip')) $('trip').close(); };
};
