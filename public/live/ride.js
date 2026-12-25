// "I'm on this trip": follows one trip with live times, tells what to do next, and finds another way when it breaks.
import {onward, watch} from './trips.js';
import {update, rebuild, reroute, place, trouble, patience} from './follow.js';
import {effort, outside} from './effort.js';
import {session} from './session.js';
import {forecast, weather} from './weather.js';
import {learn} from './habits.js';
import {card, steps, joining} from './cards.js';
import {$, el, button, clock, min, long, far, count, store} from './ui.js';

const KEEP = 600, now = () => Date.now() / 1000, on = p => p.track ? `, ${/^\d/.test(p.track) ? 'track' : 'stop'} ${p.track}` : '', soon = s => min(s) < 1 ? 'now' : `in ${long(s)}`;
export const follower = ({draw, title}) => {
  let trip = null, to = null, first = 0, s = null, at = 0, due = 0, busy = false, asked = '', alarm = '', turn = 0;
  const save = () => store('ride', trip ? JSON.stringify({trip, from: s.ask.from, to, first}) : '');
  const ahead = () => ({...trip, rides: trip.rides.filter(r => r.from.at > now())});

  // ---------- the words ----------
  const then = (next, spare) => next ? `Then ${next.line}${next.toward ? ` towards ${next.toward}` : ''} at ${clock(next.from.at)}${on(next.from)}.` + (spare >= 0 && spare < 120 ? ' That is a tight change.' : '') : '';
  const words = t => {
    const p = place(trip, t), end = trip.legs.at(-1), home = `You arrive at ${to.name} at ${clock(trip.end)}.`;
    if (p.is === 'done') return ['You have arrived', to.name];
    if (p.is === 'ride') { const {ride: r} = p; return [`Get off at ${r.to.name} ${soon(r.to.at - t)}`, `You are on ${r.line}${r.toward ? ` towards ${r.toward}` : ''}. ${p.left === 1 ? 'It is the next stop' : `${p.left} stops to go`}, at ${clock(r.to.at)}${on(r.to)}.`, then(p.next, p.spare) || (end.kind === 'walk' && end.meters > 30 ? `Then walk ${far(end.meters)}.` : '')]; }
    if (p.is === 'last') return [`Walk to ${to.name}`, `${far(p.walk.meters)} to go from ${p.walk.from.name}.`];
    const r = p.next, go = `${r.line} leaves ${r.from.name} at ${clock(r.from.at)}${on(r.from)}${r.toward ? `, towards ${r.toward}` : ''}.`;
    if (p.is === 'before') return [`Leave ${soon(trip.start - t)}`, p.walk ? `Walk ${long(p.walk.to.at - p.walk.from.at)} to ${r.from.name}.` : '', go];
    return [p.is === 'walk' && p.walk.meters > 30 ? `Walk to ${r.from.name}` : `${r.line} leaves ${soon(r.from.at - t)}`, go];
  };
  const tell = () => {                              // every few seconds: the headline and the bar, nothing you could be tapping
    if (!trip) return; const t = now(); if (t > trip.end + KEEP) return stop();
    const [head, ...more] = words(t).filter(Boolean), late = min(trip.end - first), done = place(trip, t).is === 'done'; title(alarm || head, alarm ? 'Tap for another way' : more.join(' ')); document.body.classList.toggle('alarm', !!alarm); $('rt').textContent = head; $('rnext').textContent = more.join(' ');
    $('rend').textContent = done || alarm ? '' : `You arrive at ${clock(trip.end)}${late > 0 ? `, ${long(late * 60)} later than planned` : late < 0 ? `, ${long(-late * 60)} earlier than planned` : ', as planned'}.`;
    $('missed').hidden = place(trip, t).is !== 'ride'; $('rdone').value = Math.max(0, Math.min(1, (t - trip.start) / (trip.end - trip.start)));
  };
  const show = () => {
    if (!trip) return; tell(); const rest = ahead(), cov = s.cover(rest);
    $('rsteps').replaceChildren(steps(s, trip, r => rest.rides.includes(r) ? {b: cov.all[rest.rides.indexOf(r)]} : null)); $('rnote').textContent = at ? `Live times as of ${clock(at)}.` : 'Live times are not in yet.';
  };

  // ---------- another way ----------
  const offer = async (n, from, why) => {
    const mine = ++turn, box = $('rways'); box.replaceChildren(el('p', 'alert', why), el('p', 'wait', 'Looking for another way.'));
    let list; try { list = await onward(from, to); } catch { if (mine === turn) { asked = ''; due = Math.min(due, now() + 60); box.replaceChildren(el('p', 'alert', why), el('p', 'wait', 'The trip planner is not answering. It is tried again in a minute.')); } return; }
    if (mine !== turn) return; await Promise.all([learn(list), forecast(list.flatMap(outside))]); if (mine !== turn) return;
    list = list.filter(w => !w.gone).sort((a, b) => a.end - b.end); const from1 = session({from, to});
    box.replaceChildren(el('p', 'alert', why), ...list.length ? list.map(w => { w.effort = effort(w, weather); const c = card(from1, w, {fill: () => {}, plain: true}); c.querySelector('.legs').append(button('show', 'Take this instead', () => { set(reroute(trip, n, w)); $('ride').scrollTop = 0; })); return c; }) : [el('p', 'wait', 'No other way found within the coming hours.')]);
    if (list.length) box.querySelector('details').open = true;
  };
  const check = () => {
    const t = now(), bad = trouble(trip, t); if (!bad) { if (alarm) { asked = ''; quiet(); } return; }
    const key = `${bad.is} ${bad.ride.id}`; if (key === asked) return; asked = key; const before = trip.rides[bad.n - 1], r = bad.ride;
    const from = before ? {...before.to, at: Math.max(before.to.at, t)} : {...trip.legs[0].from, name: s.ask.from.name, at: Math.max(trip.start, t)};
    offer(bad.n, from, alarm = bad.is === 'gone' ? `${r.line} at ${clock(r.from.at)} is cancelled.` : `You will miss ${r.line} at ${clock(r.from.at)}: you get there ${Math.max(1, min(bad.short))} min too late.`);
  };
  const quiet = () => { turn++; alarm = ''; $('rways').replaceChildren(); };
  $('missed').onclick = () => { const p = place(trip, now()); if (p.is !== 'ride') return; asked = ''; offer(p.n, {...p.ride.from, at: now()}, `Other ways from ${p.ride.from.name}, leaving now.`); };

  // ---------- live times ----------
  const refresh = async () => {
    if (!trip || busy || document.hidden || now() < due) return; busy = true; const of = trip, t = now();
    try {
      const todo = of.rides.filter(r => r.id && r.to.at > t - 60).slice(0, 2), news = await Promise.all(todo.map(r => watch(r.id).then(w => update(r, w)))); if (of !== trip) return;
      trip = rebuild(trip, trip.legs.map(l => todo.includes(l) ? news[todo.indexOf(l)] : l)); at = now(); due = at + patience(trip, at); save(); check(); show();
    } catch { if (of === trip) due = now() + 60; } finally { busy = false; }
  };

  // ---------- starting and stopping ----------
  const set = next => { trip = next; at = due = 0; asked = ''; quiet(); trip.effort = effort(trip, weather); save(); document.body.classList.add('riding'); show(); draw(trip); refresh(); s.seek(ahead()).then(show); };
  const stop = () => { trip = null; save(); quiet(); document.body.classList.remove('riding', 'alarm'); $('ride').close(); draw(null); title(); };
  const take = (t, from) => { s = session({from: from.ask.from, to: from.ask.to}); to = from.ask.to; first = t.end; set(rebuild(t, t.legs)); $('trip').close(); $('ride').showModal(); $('ride').scrollTop = 0; };
  joining.take = take;
  $('stop').onclick = stop; $('rmap').onclick = () => { draw(trip); $('ride').close(); };
  $('ride').onclick = e => { if (e.target === $('ride')) $('ride').close(); };
  setInterval(() => { tell(); refresh(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && trip) { show(); refresh(); } });
  try {                                             // a trip from before the page was closed
    const old = JSON.parse(store('ride') || 'null');
    if (old?.trip.end + KEEP > now()) { to = old.to; first = old.first; s = session({from: old.from, to}); Promise.all([learn([old.trip]), forecast(outside(old.trip))]).finally(() => { if (!trip) set(old.trip); }); }
  } catch { store('ride', ''); }
  return {get trip() { return trip; }, redraw: () => { draw(trip); tell(); }};
};
