// The trip planner: a from and to address, a list of trips, and the chosen one on the map.
import {suggest, locate, here, DOWN} from './places.js';
import {plan, onward, dutchTime, dutchText} from './trips.js';
import {effort, order, near, same, backups, LEVELS} from './effort.js';

const $ = id => document.getElementById(id), clock = t => new Date(t * 1000).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam'});
const el = (tag, cls, text, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids.filter(Boolean)); return e; };
const long = s => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const far = m => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`;

export const planner = ({home, stations, draw}) => {
  const say = t => { $('tripnote').textContent = t; }, ends = {}; let run = 0, asked = null, trips = [], pool = [], last = null; const tried = new Map(), state = new Map();      // per ride: the request for a backup, and busy, done or failed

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
  const min = s => Math.round(s / 60), count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const why = t => [`${t.effort.walk} min walking`, t.rides.length ? count(t.changes, 'change') : '', t.effort.wait ? `${t.effort.wait} min waiting` : '', t.effort.rush ? `${count(t.effort.rush, 'tight change')}` : ''].filter(Boolean).join(', ');
  const limit = () => asked.arrive ? Date.parse(asked.time) / 1000 : 0, cover = t => backups(t, pool, limit());
  const later = (b, t) => b.extra >= 60 ? `${min(b.extra)} min later` : b.extra <= -60 ? `${min(-b.extra)} min earlier` : 'at the same time';
  const safe = (t, c) => !t.rides.length || t.gone ? '' : c.sure ? `Backup for every ride, ${min(c.worst) ? `at most ${min(c.worst)} min later` : 'without delay'}` : t.rides.some((r, i) => !c.all[i] && state.get(key(t, r)) !== 'done') ? 'Open to check its backups' : c.all.some(Boolean) ? `No backup for ${t.rides.filter((r, i) => !c.all[i]).map(r => r.line).join(' and ')}` : 'No backup within an hour';
  const card = (trip, open) => {
    const cov = cover(trip), {rides, legs} = trip, d = el('details', trip.gone ? 'trip gone' : 'trip'), first = rides[0], more = el('button', 'show', 'Show on map'); more.type = 'button';
    d.append(el('summary', '', '', el('span', 'times', `${clock(trip.start)} - ${clock(trip.end)}`), el('span', 'length', long(trip.end - trip.start)),
      el('span', 'lines', '', ...rides.map(l => el('b', l.kind, l.line))), el('span', 'extra', '', el('strong', `e${trip.effort.level}`, trip.gone ? 'Cancelled' : LEVELS[trip.effort.level]), trip.gone ? '' : ` ${why(trip)}${first?.from.late > 0 ? `, leaves ${first.from.late} min late` : ''}`), safe(trip, cov) && el('span', cov.sure ? 'extra safe' : 'extra', safe(trip, cov))));
    d.open = !!open; d.ontoggle = () => { if (d.open && !trip.gone && unchecked(trip)) fill(trip); };
    const body = el('div', 'legs');
    legs.forEach((l, i) => {
      if (l.kind === 'walk') {
        const before = legs[i - 1], after = legs[i + 1];
        if (before && after) body.append(el('p', 'walk', `${long(after.from.at - before.to.at)} to change${l.meters > 150 ? `, walk ${far(l.meters)}` : ''}`));
        else { if (!before) body.append(stop(l.from, asked.from.name)); body.append(el('p', 'walk', `Walk ${long(l.to.at - l.from.at)}, ${far(l.meters)}`)); if (!after) body.append(stop(l.to, asked.to.name)); }
        return;
      }
      if (legs[i - 1] && legs[i - 1].kind !== 'walk') body.append(el('p', 'walk', `${long(l.from.at - legs[i - 1].to.at)} to change`));
      body.append(el('div', `leg ${l.kind}`, '', stop(l.from), el('p', '', '', el('b', l.kind, l.line), ` ${[l.by, l.toward && `towards ${l.toward}`].filter(Boolean).join(', ')}. ${l.gone ? 'Cancelled.' : `${l.stops} stop${l.stops > 1 ? 's' : ''}, ${long(l.to.at - l.from.at)}.`}${l.live ? '' : ' Timetable only.'}`), ...l.notes.map(n => el('p', 'note', n)), stop(l.to), spare(trip, l, cov.all[rides.indexOf(l)])));
    });
    more.onclick = () => { $('trip').close(); $('go').firstChild.textContent = `${clock(trip.start)} - ${clock(trip.end)}`; $('go').lastChild.textContent = `to ${asked.to.name}`; $('clear').hidden = false; draw(trip); };
    body.append(more); d.append(body); return d;
  };
  const clear = () => { $('go').firstChild.textContent = 'Plan a trip'; $('go').lastChild.textContent = 'From address to address'; $('clear').hidden = true; draw(null); };

  const spare = (t, l, b) => t.gone ? null : el('p', 'spare', '', el('strong', '', 'If it is cancelled: '), b ? `${b.line}${b.toward ? ` towards ${b.toward}` : ''} at ${clock(b.at)}${b.moved ? ` from ${b.stop}` : ''}${b.track ? `, ${/^\d/.test(b.track) ? 'track' : 'stop'} ${b.track}` : ''}${b.then.length ? `, then ${b.then.join(' and ')}` : ''}. You arrive at ${clock(b.end)}, ${later(b, t)}.` : {done: 'nothing else gets you there within an hour.', failed: 'not known, the trip planner did not answer.'}[state.get(key(t, l))] ?? 'looking for another way.');

  // Backups come from the trips already found. Only what is still missing is asked for, a ride at a time.
  const key = (t, r) => `${r.id}@${r.from.name}`;
  const seek = t => Promise.all(t.rides.map((r, i) => {
    if (cover(t).all[i] || tried.has(key(t, r))) return tried.get(key(t, r));
    const k = key(t, r), mine = pool, p = onward(r.from, asked.to).then(more => { mine.push(...more); if (mine === pool) state.set(k, 'done'); }, () => { if (mine === pool) state.set(k, 'failed'); setTimeout(() => { if (mine === pool) tried.delete(k); }, 20000); }); state.set(k, 'busy'); tried.set(k, p); return p;
  }));
  const unchecked = t => { const c = cover(t); return t.rides.some((r, i) => !c.all[i] && !tried.has(key(t, r))); };
  const fill = async t => { const mine = run; await seek(t); if (mine === run) list(t); };

  const sort = () => $('sort').value, level = () => +$('level').value, sorted = () => order(trips, sort(), asked.arrive);
  const best = async () => {                       // the first trip in order with a backup for every ride, looking at no more than four
    const all = near(sorted(), asked.arrive), fit = all.filter(t => t.effort.level <= level()), look = (fit.length ? fit : all).slice(0, 4), mine = run; let ok = null;
    for (const t of look) { await seek(t); if (mine !== run) return; const c = cover(t); if (c.onTime) return t; if (c.sure) ok ??= t; }
    return ok ?? null;
  };
  let choice = 0, top = null;
  const choose = async () => { if (!trips.length) return; const mine = ++choice; top = undefined; list(); let t = null; try { t = await best(); } catch {} if (mine === choice) { top = t ?? null; list(t); } };
  const list = open => {
    const day = t => new Date(t * 1000).toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Amsterdam'}), today = day(Date.now() / 1000);
    const opened = new Set([...$('trips').querySelectorAll('details[open]')].map(d => d.dataset.key)); if (open) opened.add(same(open));
    const all = sorted(), fit = all.filter(t => t.effort.level <= level()), rows = fit.length ? fit : all, r = last;
    const make = t => { const c = card(t, opened.has(same(t))); c.dataset.key = same(t); if (day(t.start) !== today) c.querySelector('.times').append(el('small', '', day(t.start))); return c; };
    const pick = rows.length && top !== undefined ? rows.find(t => top && same(t) === same(top)) : null, rest = rows.filter(t => t !== pick);
    const step = (label, page) => { const b = el('button', 'soft', label); b.type = 'button'; b.onclick = () => go(page); return b; };
    $('trips').replaceChildren(...[
      rows.length && top === undefined && el('p', 'wait', 'Checking which trip has a backup for every ride'),
      pick && el('h3', '', !pick.rides.length ? 'Best choice' : cover(pick).onTime ? 'Best choice, with a backup' : 'Best choice, but its backup arrives after your time'), pick && make(pick),
      rows.length && top === null && el('p', 'wait', 'None of the trips around this time has a backup for every ride. Open a trip to see which ride has none.'),
      rest.length && pick && el('h3', '', 'Other trips'), ...rest.map(make),
      el('div', 'steps', '', r.earlier && step('Earlier', r.earlier), r.later && step('Later', r.later))].filter(Boolean));
    $('order').hidden = !trips.length;
    say(!rows.length ? 'No trips found around this time. Try another time, or an address closer to a stop.' : `${!fit.length ? `No trip around this time is ${level() ? 'low or medium' : 'low'} effort. These come closest. ` : ''}${r.far ? 'There is no stop close by, so these trips start or end with a long walk. ' : ''}Times as of ${clock(r.at)}.`);
  };
  for (const id of ['sort', 'level']) {
    try { const v = localStorage.getItem(`live-${id}`); if ([...$(id).options].some(o => o.value === v)) $(id).value = v; } catch {}
    $(id).onchange = () => { try { localStorage.setItem(`live-${id}`, $(id).value); } catch {} choose(); };
  }
  const go = async page => {
    const mine = ++run; $('plan').disabled = true; say('Looking for trips');
    try {
      if (!page) {
        for (const k of ['from', 'to']) if (!await ends[k].settle()) { if (mine === run) { if (!$(k).value.trim()) say(k === 'from' ? 'Enter where you leave from.' : 'Enter where you want to go.'); $(k).focus(); } return; }
        const w = $('when').value; asked = {from: ends.from.place, to: ends.to.place, arrive: w === 'arrive', time: w === 'now' ? null : dutchTime($('at').value)}; $('from').blur(); $('to').blur(); $('froms').replaceChildren(); $('tos').replaceChildren();
        say('Looking for trips');
      }
      const r = await plan(asked = {...asked, page}); if (mine !== run) return;
      if (!page) { pool = []; tried.clear(); state.clear(); $('trips').replaceChildren(); }
      const found = new Map(); for (const t of [r.walk && !page ? r.walk : null, ...r.trips].filter(Boolean)) { t.effort = effort(t); const k = same(t), old = found.get(k); if (!old || t.effort.points < old.effort.points) found.set(k, t); }
      trips = [...found.values()]; pool.push(...trips.filter(t => t.rides.length)); last = {...r, at: Date.now() / 1000}; top = null; list(); choose(); $('tripnote').scrollIntoView({block: 'start'});
    } catch { if (mine === run) say('The trip planner is not answering. Try again in a moment.'); }
    finally { if (mine === run) $('plan').disabled = false; }
  };
  $('ask').onsubmit = e => { e.preventDefault(); go(); };
  $('go').onclick = () => { if (!ends.from.place && !$('from').value && home()) ends.from.set(home()); $('trip').showModal(); if (!asked) $(ends.from.place ? 'to' : 'from').focus(); };
  $('clear').onclick = clear;
  $('trip').onclick = e => { if (e.target === $('trip')) $('trip').close(); };
};
