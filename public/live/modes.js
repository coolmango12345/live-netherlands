// Other ways to plan: a list of errands, a place to meet, everywhere within reach, and the last way home.
import {reach} from './trips.js';
import {order, near, LEVELS} from './effort.js';
import {session} from './session.js';
import {lone, why} from './cards.js';
import {forecast, weather} from './weather.js';
import {weights} from './weights.js';
import {field} from './field.js';
import {guess, costOf, bestOrder, total, fairest, between} from './errands.js';
import {$, el, button, clock, min, long, count, and} from './ui.js';

const FAIL = 'The trip planner is not answering. Try again in a moment.', later = (time, m) => new Date((time ? Date.parse(time) : Date.now()) + m * 60000).toISOString();

export const modes = ({home, stations, moment, sort, show, draw, paint, bar, from}) => {
  const say = t => { $('tripnote').textContent = t; }, tools = {home, stations, say};
  // One job at a time per way to plan: a new one replaces the old one, and the button waits.
  const job = (id, work) => { let run = 0; $(id).onclick = async () => { const mine = ++run, box = $(id); box.disabled = true; try { await work(() => mine === run); } catch (e) { console.error(e); say(FAIL); } finally { if (mine === run) box.disabled = false; } }; };
  const start = async () => { const p = await from.settle(); if (!p) { say('Enter where you leave from.'); from.input.focus(); } return p; };
  const top = () => $('tripnote').scrollIntoView({block: 'start'});
  const joined = (list, marks) => ({legs: list.flatMap(t => t.legs), rides: [], marks});

  // Rows of address boxes that can grow, for errands and for people.
  const rows = (box, {least, most, label, extra}) => {
    const all = [];
    const names = () => all.forEach((r, i) => { r.box.querySelector('label').firstChild.textContent = label(i); r.box.querySelector('.drop').hidden = all.length <= least; });
    const add = (value = '') => {
      if (all.length >= most) return null;
      const input = el('input'), list = el('ul', 'options'), more = extra?.(), row = {more}; Object.assign(input, {type: 'search', autocomplete: 'off', placeholder: 'Address or place', value});
      const drop = button('drop', '×', () => { all.splice(all.indexOf(row), 1); row.box.remove(); names(); }); drop.setAttribute('aria-label', 'Remove');
      row.field = field(input, list, tools); row.box = el('div', 'entry', '', el('label', '', '', el('span', '', ' '), input), more, drop, list); all.push(row); box.append(row.box); names();
      input.onpaste = e => {                       // a pasted list fills one box a line
        const lines = e.clipboardData.getData('text').split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean); if (lines.length < 2) return; e.preventDefault(); input.value = lines[0]; row.field.place = null;
        for (const l of lines.slice(1)) { const free = all.find(r => !r.field.input.value); if (free) free.field.input.value = l; else add(l); }
        say(lines.length > most ? `Only the first ${most} fit.` : 'Each line got its own box.');
      };
      return row;
    };
    for (let i = 0; i < least; i++) add();
    const settle = async () => {                    // the filled rows, or nothing with the cursor at the one that has no match
      const used = all.filter(r => r.field.input.value.trim()); for (const r of used) if (!await r.field.settle()) { say(`No address found for "${r.field.input.value.trim()}".`); r.field.input.focus(); return null; } return used;
    };
    return {add, settle, all};
  };

  // ---------- errands ----------
  const stops = rows($('stops'), {least: 2, most: 9, label: i => `Stop ${i + 1}`, extra: () => { const s = el('select'); s.setAttribute('aria-label', 'Time there'); s.append(...[5, 10, 15, 30, 45, 60, 90, 120, 180].map(m => { const o = el('option', '', `${m} min`); o.value = m; o.selected = m === 15; return o; })); return s; }});
  $('morestop').onclick = () => stops.add()?.field.input.focus() ?? say('Nine stops is the most.');
  job('errands', async mine => {
    const a = await start(); if (!a) return; const list = await stops.settle(); if (!list) return; if (list.length < 2) return say('Add at least two stops.');
    say('Working out the order'); $('errandlist').replaceChildren(); const {time} = moment(), by = sort(), round = $('finish').value === 'start', places = [a, ...list.map(r => r.field.place)];
    const [reached] = await Promise.all([Promise.all(places.map(p => reach(p, 60, {time}).catch(() => null))), forecast(places.map(p => ({...p, min: 1})))]); if (!mine()) return; if (reached.every(r => !r)) return say(FAIL);
    const table = places.map((p, i) => places.map((q, j) => i === j ? {min: 0, effort: 0} : guess(p, q, reached[i] ?? [], weights.walk * (1 + weights.bags / 100) * (1 + ((weather(p, (time ? Date.parse(time) : Date.now()) / 1000)?.factor ?? 1) - 1) * weights.weather / 100)))), costs = table.map(r => r.map(g => costOf(g, by))), best = bestOrder(costs, round), given = list.map((_, i) => i + 1);
    const spare = pick => { const t = table.map(r => r.map(g => g[pick])); return total(given, t, round) - total(best, t, round); }, saved = spare('min');
    const out = $('errandlist'), done = [], tour = [...best, ...round ? [0] : []]; let at = time ?? new Date().toISOString(), prev = 0, effort = 0;
    out.append(el('h3', '', 'Your order'), el('p', 'wait', best.every((b, i) => b === given[i]) ? 'The order you gave is already the best.' : saved >= 5 ? `About ${Math.round(saved)} min less travelling than in the order you gave.` : 'Easier than the order you gave, for about the same time.'));
    for (const [n, i] of tour.entries()) {
      say(`Planning trip ${n + 1} of ${tour.length}`); const s = session({from: places[prev], to: places[i], time: at}); await s.load(); if (!mine()) return;
      const t = await s.choose(by, 2, 2) ?? order(near(s.trips), by)[0]; if (!mine()) return; const stay = i ? +list[i - 1].more.value : 0;
      if (!t) { out.append(el('p', 'wait', `No trip found to ${places[i].name}, so the plan stops here.`)); break; }
      done.push([t, places[i], n]); effort += t.effort.points; at = new Date((t.end + stay * 60) * 1000).toISOString(); prev = i;
      out.append(lone(s, t, {show, title: i ? `${n + 1}. ${places[i].name}` : `Back to ${places[0].name}`}), ...(stay ? [el('p', 'stay', `${stay} min there, until ${clock(t.end + stay * 60)}`)] : []));
    }
    if (!done.length) return say(FAIL);
    const first = done[0][0], end = done.at(-1)[0].end;
    out.append(button('show', 'Show the whole route', () => { paint(null); bar(`${clock(first.start)} - ${clock(end)}`, `${count(list.length, 'stop')}, ${done.length} trips`); draw(joined(done.map(d => d[0]), [[a.lon, a.lat, 'Start', 1], ...done.filter(d => d[1] !== a).map(([, p, n]) => [p.lon, p.lat, `${n + 1}`, 1])])); }));
    say(`${clock(first.start)} to ${clock(end)}, with ${count(done.reduce((s, d) => s + d[0].changes, 0), 'change').replace(/^0 /, 'no ')} and ${done.reduce((s, d) => s + d[0].effort.walk, 0)} min walking in all. Opening hours are not checked.`); top();
  });

  // ---------- meeting ----------
  const people = rows($('people'), {least: 2, most: 5, label: i => i ? `Person ${i + 1}` : 'You'});
  $('moreperson').onclick = () => people.add()?.field.input.focus() ?? say('Five people is the most.');
  job('meet', async mine => {
    const list = await people.settle(); if (!list) return; if (list.length < 2) return say('Enter at least two addresses.');
    const {time, arrive} = moment(), who = list.map(r => r.field.place), names = list.map(r => { const i = people.all.indexOf(r); return i ? `Person ${i + 1}` : 'You'; }), out = $('meetlist'); out.replaceChildren(); say('Looking at what everyone can reach');
    let spots = []; for (const m of [75, 110]) { const got = await Promise.all(who.map(p => reach(p, m, {time: arrive ? later(time, -m) : time}).catch(() => null))); if (!mine()) return; if (got.some(g => !g)) break; spots = fairest(stations.all(), got); if (spots.length) break; }
    if (!spots.length) spots = between(stations.all(), who);
    say(`Planning trips to ${and(spots.map(s => s.name))}`); const by = sort(); let missed = 0;
    const plans = (await Promise.all(spots.map(async spot => { try { const each = await Promise.all(who.map(async p => { const s = session({from: p, to: spot, time, arrive, light: true}); await s.load(); const t = order(near(s.trips, arrive), by, arrive)[0]; return t && {s, t}; })); return each.every(Boolean) ? {spot, each} : null; } catch (e) { console.error(e); missed++; return null; } }))).filter(Boolean); if (!mine()) return;
    if (!plans.length) return say(missed ? FAIL : 'No trips found around this time. Try another time.');
    const burden = ({t}) => t.effort.points + min(t.end - t.start) / 4, worst = p => Math.max(...p.each.map(burden)) + .3 * p.each.reduce((s, e) => s + burden(e), 0) / p.each.length;
    plans.sort((a, b) => worst(a) - worst(b));
    out.append(...plans.map((p, n) => {
      const b = p.each.map(burden), hard = b.indexOf(Math.max(...b)), gap = Math.max(...b) - Math.min(...b), ends = p.each.map(e => e.t.end), box = el('section', 'spot');
      box.append(el('h3', '', `${n ? '' : 'Fairest: '}${p.spot.name}`), el('p', 'wait', `${gap < 8 ? 'About equal for everyone.' : `${names[hard]} ${names[hard] === 'You' ? 'have' : 'has'} the hardest trip.`} ${Math.max(...ends) - Math.min(...ends) < 60 ? `Everyone is there at ${clock(ends[0])}.` : `Everyone is there by ${clock(Math.max(...ends))}, the first at ${clock(Math.min(...ends))}.`}`),
        ...p.each.map((e, i) => lone(e.s, e.t, {show, title: `${names[i]}, from ${who[i].name}`})),
        button('show', 'Show on map', () => { paint(null); bar(p.spot.name, `Meeting point for ${who.length}`); draw(joined(p.each.map(e => e.t), [...who.map((w, i) => [w.lon, w.lat, names[i], 1]), [p.spot.lon, p.spot.lat, p.spot.name, 1]])); })); return box;
    }));
    say(`${count(plans.length, 'station')} compared for ${who.length} people.${missed ? ` The trip planner did not answer for ${missed} more.` : ''} Open a trip for its backups.`); top();
  });

  // ---------- reach and a day out ----------
  const limits = () => ({minutes: +$('within').value, rides: [1, 2, 4][+$('ease').value]});
  job('reach', async mine => {
    const a = await start(); if (!a) return; const {minutes, rides} = limits(); say('Working out how far you get');
    const all = await reach(a, minutes, {time: moment().time, rides}); if (!mine()) return;
    say(`${all.length.toLocaleString('en-GB')} stops within ${minutes} min, counting the wait for the first ride.`); bar(`Within ${long(minutes * 60)}`, `Lighter is sooner, ${rides === 1 ? 'no changes' : `at most ${count(rides - 1, 'change')}`}`); draw(null); paint(all, a, minutes);
  });
  const been = new Set();
  job('surprise', async mine => {
    const a = await start(); if (!a) return; const {minutes, rides} = limits(), {time} = moment(), out = $('dayout'), by = sort(); out.replaceChildren(); say('Picking a place');
    const [days, all] = await Promise.all([fetch('/live/days.json').then(r => r.json()), reach(a, minutes, {time, rides})]); if (!mine()) return;
    const can = days.map(([name, lon, lat, why]) => ({name, lon, lat, why})).filter(p => { const g = guess(a, p, all); return !g.lost && !g.walk && g.min <= minutes + 15; }); if (!can.length) return say('Nothing on the list is that close. Allow more time or more changes.');
    let fresh = can.filter(p => !been.has(p.name)); if (!fresh.length) { been.clear(); fresh = can; }
    for (let tries = 0; tries < 3 && fresh.length; tries++) {
      const [p] = fresh.splice(Math.floor(Math.random() * fresh.length), 1); been.add(p.name); const go = session({from: a, to: p, time}); await go.load(); if (!mine()) return;
      const t = await go.choose(by, 2, 2) ?? order(near(go.trips), by)[0]; if (!t) continue;
      const back = session({from: p, to: a, time: new Date((t.end + 4 * 3600) * 1000).toISOString()}); await back.load(); const b = await back.choose(by, 2, 2) ?? order(near(back.trips), by)[0]; if (!mine()) return; if (!b) continue;
      out.append(el('h3', '', p.name), el('p', 'wait', `${p.why[0].toUpperCase()}${p.why.slice(1)}. ${long(t.end - t.start)} away, ${LEVELS[t.effort.level].toLowerCase()}, with four hours there.`), lone(go, t, {show, title: 'There'}), lone(back, b, {show, title: 'And back'}));
      say(`${can.length} places on the list fit. Press again for another one.`); return top();
    }
    say('No good way there and back around this time. Press again for another place.');
  });

  // ---------- the last way home ----------
  const door = field($('door'), $('doors'), tools); let ticking = 0;
  const night = () => { const h = +new Date().toLocaleString('en-GB', {hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Amsterdam'}), t = new Date(); t.setUTCMinutes(0, 0, 0); return new Date(+t + ((h < 4 ? 4 : 28) - h) * 3600e3 + 1800e3); };      // half past four, tonight
  job('last', async mine => {
    const a = await start(); if (!a) return; const b = await door.settle(); if (!b) { say('Enter your home address.'); return door.input.focus(); }
    say('Looking at the last trips tonight'); const s = session({from: a, to: b, arrive: true, time: night().toISOString()}), all = new Map(), out = $('lastlist'); out.replaceChildren(); let page, good = null;
    const easy = +$('homeease').value;
    for (let i = 0; i < 4 && !good; i++) {
      await s.load(page); if (!mine()) return; page = s.earlier; for (const t of s.trips) if (!t.gone && t.start > Date.now() / 1000) all.set(t.id ?? t.start + '|' + t.end + '|' + t.effort.points, t);
      for (const t of [...s.trips].filter(t => !t.gone && t.start > Date.now() / 1000 && t.effort.level <= easy).sort((x, y) => y.start - x.start).slice(0, 5)) { await s.seek(t); if (!mine()) return; if (s.cover(t).sure) { good = t; break; } }
      if (!page || !s.trips.some(t => t.start > Date.now() / 1000)) break;
    }
    const last = [...all.values()].sort((x, y) => y.start - x.start || x.effort.points - y.effort.points)[0]; if (!last) return say('No more trips home tonight.');
    if (good) out.append(el('h3', '', 'Last easy way home'), lone(s, good, {show, open: true})); else out.append(el('p', 'wait', 'No trip tonight is that easy and has a backup for every ride.'));
    if (last !== good) out.append(el('h3', '', 'The very last'), lone(s, last, {show}));
    const t = good ?? last; clearInterval(ticking);
    const tell = () => { const left = t.start - Date.now() / 1000; if (left < 0) { clearInterval(ticking); $('go').lastChild.textContent = 'That trip has left'; return say('That trip has left.'); } say(`Leave ${a.name} at ${clock(t.start)}, in ${long(left)}.`); if ($('go').dataset.home) $('go').lastChild.textContent = `Leave in ${long(left)}`; };
    out.prepend(button('show', 'Count down on the map', () => { show(t, s); $('go').dataset.home = 1; $('go').firstChild.textContent = `Home at ${clock(t.end)}`; tell(); }));
    tell(); ticking = setInterval(tell, 15000); $('clear').addEventListener('click', () => { delete $('go').dataset.home; }, {once: true}); top();
  });
  return {last: {open: () => { if (!door.place && !door.input.value && home()) door.set(home()); if (from.place && home() && from.place.name === home().name) from.set(null); }}, meet: {open: () => { const f = people.all[0].field; if (!f.place && !f.input.value && home()) f.set(home()); }}};
};
