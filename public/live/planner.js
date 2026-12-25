// The trip planner: one trip from address to address. The other ways to plan are in modes.js.
import {dutchTime, dutchText} from './trips.js';
import {same} from './effort.js';
import {session} from './session.js';
import {card} from './cards.js';
import {field} from './field.js';
import {modes} from './modes.js';
import {GROUPS, START, weights, setWeights, load} from './weights.js';
import {$, el, button, clock, store} from './ui.js';

export const planner = ({home, stations, draw, paint}) => {
  const say = t => { $('tripnote').textContent = t; }, ends = {}; let run = 0, now = null;
  const tools = {home, stations};
  ends.from = field($('from'), $('froms'), {...tools, say, next: () => { if (!ends.to.place) $('to').focus(); }});
  ends.to = field($('to'), $('tos'), {...tools, say});

  // ---------- time, shared by every way to plan ----------
  const when = () => { const now = $('when').value === 'now'; $('at').hidden = now; if (!now && !$('at').value) $('at').value = dutchText(Date.now()); };
  $('when').onchange = when;
  const moment = () => { const w = $('when').value; return {arrive: w === 'arrive', time: w === 'now' ? null : dutchTime($('at').value)}; };
  $('swap').onclick = () => { const a = ends.from.place, b = ends.to.place, x = $('from').value, y = $('to').value; ends.from.set(b); ends.to.set(a); $('from').value = y; $('to').value = x; if (a && b && now) go(); };

  // ---------- on the map ----------
  const bar = (title, text) => { $('go').firstChild.textContent = title; $('go').lastChild.textContent = text; $('clear').hidden = false; $('trip').close(); };
  const clear = () => { $('go').firstChild.textContent = 'Plan a trip'; $('go').lastChild.textContent = 'Or errands, a meeting point, a day out'; $('clear').hidden = true; draw(null); paint(null); };
  const show = (trip, s) => { paint(null); bar(`${clock(trip.start)} - ${clock(trip.end)}`, `to ${s.ask.to.name}`); draw(trip); };

  // ---------- one trip ----------
  const sort = () => $('sort').value, level = () => +$('level').value;
  let choice = 0;
  const choose = async () => { const s = now; if (!s?.trips.length) return; const mine = ++choice; s.best = undefined; list(); let t = null; try { t = await s.choose(sort(), level()); } catch {} if (mine === choice && s === now) { s.best = t; list(t); } };
  const list = open => {
    const s = now, opened = new Set([...$('trips').querySelectorAll('details[open]')].map(d => d.dataset.key)); if (open) opened.add(same(open));
    const all = s.sorted(sort()), fit = all.filter(t => t.effort.level <= level()), rows = fit.length ? fit : all, best = s.best && rows.find(t => t === s.best), rest = rows.filter(t => t !== best);
    const make = t => card(s, t, {open: opened.has(same(t)), show, fill: async () => { await s.seek(t); if (s === now) list(); }}), step = (label, page) => button('soft', label, () => go(page));
    $('trips').replaceChildren(...[
      rows.length && s.best === undefined && el('p', 'wait', 'Checking which trip has a backup for every ride'),
      best && el('h3', '', !best.rides.length ? 'Best choice' : s.cover(best).onTime ? 'Best choice, with a backup' : 'Best choice, but its backup arrives after your time'), best && make(best),
      rows.length && s.best === null && el('p', 'wait', 'None of the trips around this time has a backup for every ride. Open a trip to see which ride has none.'),
      rest.length && best && el('h3', '', 'Other trips'), ...rest.map(make),
      el('div', 'steps', '', s.earlier && step('Earlier', s.earlier), s.later && step('Later', s.later))].filter(Boolean));
    $('order').hidden = !rows.length;
    say(!rows.length ? 'No trips found around this time. Try another time, or an address closer to a stop.' : `${!fit.length ? `No trip around this time is ${level() ? 'low or medium' : 'low'} effort. These come closest. ` : ''}${s.far ? 'There is no stop close by, so these trips start or end with a long walk. ' : ''}${rows.length && !rows.some(t => t.effort.known) ? 'The weather is not known for this time, so it is not counted. ' : ''}${load.bags ? 'Planned with slower walking and more time to change, for your bags. ' : ''}Times as of ${clock(s.at)}.`);
  };
  for (const id of ['sort', 'level']) {
    const v = store(id); if ([...$(id).options].some(o => o.value === v)) $(id).value = v;
    $(id).onchange = () => { store(id, $(id).value); choose(); };
  }
  // ---------- what counts as effort ----------
  try { setWeights(JSON.parse(store('effort'))); } catch { setWeights(); }
  const dials = [], show1 = d => { const v = weights[d.key]; d.input.value = v; const t = !v && d.key !== 'low' && d.key !== 'medium' ? 'off' : d.unit === '%' ? `${v}%` : `${v}${d.unit ? ` ${d.unit}` : ''}`; d.out.textContent = t; d.input.setAttribute('aria-valuetext', t); };
  const used = () => { store('effort', JSON.stringify(Object.fromEntries(Object.entries(weights).filter(([k, v]) => v !== START[k])))); $('reset').hidden = Object.keys(START).every(k => weights[k] === START[k]); };
  const resort = again => { if (now) { now.weigh(); choose(); } if (['errandlist', 'meetlist', 'dayout', 'lastlist'].some(id => !$(id).hidden && $(id).children.length)) say(again); }, reweigh = () => { used(); resort('Search again to use the new weights.'); };
  $('bags').checked = false; $('bags').onchange = () => { load.bags = $('bags').checked; if (now && !$('trips').closest('[hidden]')) return go(); now = null; $('trips').replaceChildren(); $('order').hidden = true; say(''); resort(load.bags ? 'Search again to count your bags.' : 'Search again without bags.'); };
  for (const [title, items] of GROUPS) $('dials').append(el('h3', '', title), ...items.map(([key, name, unit, , most, step]) => {
    const input = el('input'), out = el('output'), d = {key, unit, input, out}; Object.assign(input, {type: 'range', min: 0, max: most, step}); dials.push(d); show1(d);
    input.oninput = () => { weights[key] = +input.value; show1(d); }; input.onchange = reweigh; return el('label', '', '', el('span', '', name), out, input);
  }));
  $('reset').onclick = () => { setWeights(); dials.forEach(show1); reweigh(); }; used();

  const go = async page => {
    const mine = ++run; $('plan').disabled = true; say('Looking for trips');
    try {
      let s = page ? now : null;
      if (!page) {
        for (const k of ['from', 'to']) if (!await ends[k].settle()) { if (mine === run) { if (!$(k).value.trim()) say(k === 'from' ? 'Enter where you leave from.' : 'Enter where you want to go.'); $(k).focus(); } return; }
        $('from').blur(); $('to').blur(); say('Looking for trips'); s = session({from: ends.from.place, to: ends.to.place, ...moment()});
      }
      await s.load(page); if (mine !== run) return;
      if (!page) $('trips').replaceChildren(); now = s; list(); choose(); $('tripnote').scrollIntoView({block: 'start'});
    } catch { if (mine === run) say('The trip planner is not answering. Try again in a moment.'); }
    finally { if (mine === run) $('plan').disabled = false; }
  };
  $('ask').onsubmit = e => { e.preventDefault(); go(); };

  // ---------- opening, and the other ways ----------
  const others = modes({...tools, moment, sort, show, draw, paint, bar, from: ends.from});
  const turn = m => {
    for (const b of $('ways').children) b.setAttribute('aria-pressed', b.value === m); for (const e of document.querySelectorAll('#trip [data-way]')) e.hidden = !e.dataset.way.split(' ').includes(m);
    const arrive = $('when').options[2]; arrive.hidden = arrive.disabled = !['trip', 'meet'].includes(m); if (arrive.disabled && $('when').value === 'arrive') $('when').value = 'leave'; when(); others[m]?.open?.();
  };
  for (const b of $('ways').children) b.onclick = () => { turn(b.value); b.scrollIntoView({block: 'nearest', inline: 'center'}); };
  turn('trip');
  $('go').onclick = () => { if (!ends.from.place && !$('from').value && home()) ends.from.set(home()); $('trip').showModal(); if (!now && !$('from').closest('[hidden]')) $(ends.from.place ? 'to' : 'from').focus(); };
  $('clear').onclick = clear;
  $('trip').onclick = e => { if (e.target === $('trip')) $('trip').close(); };
};
