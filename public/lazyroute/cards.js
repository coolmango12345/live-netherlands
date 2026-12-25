// A trip as a card that opens: times, rides, effort, and what to do when a ride is cancelled.
import {el, button, clock, day, min, long, far, count} from './ui.js';
import {LEVELS, same} from './effort.js';
import {cloudy} from './weather.js';
import {seat, glance} from './sun.js';
import {habit} from './habits.js';

const time = (p, cls) => el('span', cls, clock(p.at), p.late > 0 && el('em', '', ` +${p.late}`), p.late < 0 && el('em', '', ` ${p.late}`));
const track = t => `${/^\d/.test(t) ? 'track' : 'stop'} ${t}`, cap = t => t[0].toUpperCase() + t.slice(1);
const stop = (p, name) => el('div', 'stop', '', time(p, 'clock'), el('strong', '', name ?? p.name), p.track && el('span', p.moved ? 'track new' : 'track', cap(track(p.track))));
const air = l => l.sky?.words ? `, ${l.sky.words}` : '';
const grey = l => { const p = l.path[l.path.length >> 1]; return !!p && cloudy({lon: p[0], lat: p[1]}, (l.from.at + l.to.at) / 2); };      // overcast halfway
export const why = t => [`${t.effort.walk} min walking${t.effort.sky ? ` ${t.effort.sky}` : ''}`, t.rides.length ? t.changes ? count(t.changes, 'change') : 'no changes' : '', t.effort.wait ? `${t.effort.wait} min waiting` : '', t.effort.rush ? count(t.effort.rush, 'tight change') : ''].filter(Boolean).join(', ');
const later = (b, t) => b.extra >= 60 ? `${min(b.extra)} min later` : b.extra <= -60 ? `${min(-b.extra)} min earlier` : 'at the same time';
const safe = (s, t, c) => !t.rides.length || t.gone ? '' : c.sure ? `Backup for every ride, ${min(c.worst) ? `at most ${min(c.worst)} min later` : 'without delay'}` : t.rides.some((r, i) => !c.all[i] && s.state(r) !== 'done') ? 'Open to check its backups' : c.all.some(Boolean) ? `No backup for ${t.rides.filter((r, i) => !c.all[i]).map(r => r.line).join(' and ')}` : 'No backup within an hour';
const spare = (s, t, l, b) => t.gone ? null : el('p', 'spare', '', el('strong', '', 'If it is cancelled: '), b ? `${b.line}${b.toward ? ` towards ${b.toward}` : ''} at ${clock(b.at)}${b.moved ? ` from ${b.stop}` : ''}${b.track ? `, ${track(b.track)}` : ''}${b.then.length ? `, then ${b.then.join(' and ')}` : ''}. You arrive at ${clock(b.end)}, ${later(b, t)}.` : {done: 'nothing else gets you there within an hour.', failed: 'not known, the trip planner did not answer.'}[s.state(l)] ?? 'looking for another way.');

// The steps of a trip. back: a ride's backup as {b}, or nothing for a ride that needs none
export const steps = (s, trip, back, {from, to} = s.ask, plain) => {
  const {legs} = trip, body = el('div', 'legs');
  legs.forEach((l, i) => {
    if (l.kind === 'walk') {
      const before = legs[i - 1], after = legs[i + 1];
      if (before && after) body.append(el('p', 'walk', `${long(after.from.at - before.to.at)} to change${l.meters > 150 ? `, walk ${far(l.meters)}${air(l)}` : ''}`));
      else { if (!before) body.append(stop(l.from, from.name)); body.append(el('p', 'walk', `Walk ${long(l.to.at - l.from.at)}, ${far(l.meters)}${air(l)}`)); if (!after) body.append(stop(l.to, to.name)); }
      return;
    }
    if (legs[i - 1] && legs[i - 1].kind !== 'walk') body.append(el('p', 'walk', `${long(l.from.at - legs[i - 1].to.at)} to change`));
    const sun = l.gone ? '' : seat(l, grey(l)), past = habit(l);
    body.append(el('div', `leg ${l.kind}`, '', stop(l.from), el('p', '', '', el('b', l.kind, l.line), ` ${[l.by, l.toward && `towards ${l.toward}`].filter(Boolean).join(', ')}. ${l.gone ? 'Cancelled.' : `${count(l.stops, 'stop')}, ${long(l.to.at - l.from.at)}.`}${l.live ? '' : ' Timetable only.'}`),
      ...l.notes.map(n => el('p', 'note', n)), sun && el('p', 'sun', '', el('strong', '', 'Sun: '), sun), past && el('p', 'past', past), stop(l.to), back(l) && !plain && spare(s, trip, l, back(l).b)));
  });
  return body;
};
export const joining = {take: null};                // set by ride.js: what happens when you say you are on a trip

export const card = (s, trip, {open, fill, show, title, plain}) => {      // s: the session it came from. fill: called when its backups still have to be found
  const cov = s.cover(trip), {rides} = trip, {from, to} = s.ask, d = el('details', trip.gone ? 'trip gone' : 'trip'), first = rides[0], sure = plain ? '' : safe(s, trip, cov), when = day(trip.start), light = trip.gone ? '' : glance(rides, grey);
  d.dataset.key = same(trip);
  d.append(el('summary', '', '', title && el('span', 'title', title), el('span', 'times', `${clock(trip.start)} - ${clock(trip.end)}`, when !== day(Date.now() / 1000) && el('small', '', when)), el('span', 'length', long(trip.end - trip.start)),
    el('span', 'lines', '', ...(rides.length ? rides.map(l => el('b', l.kind, l.line)) : [el('b', 'walk', 'Walk')])),
    el('span', 'extra', '', el('strong', `e${trip.effort.level}`, trip.gone ? 'Cancelled' : LEVELS[trip.effort.level]), trip.gone ? '' : ` ${why(trip)}${first?.from.late > 0 ? `, leaves ${first.from.late} min late` : ''}`), sure && el('span', cov.sure ? 'extra safe' : 'extra', sure), light && el('span', /cloudy|^dark|short/i.test(light) ? 'extra sun none' : 'extra sun', light)));
  d.open = !!open; d.ontoggle = () => { if (d.open && !trip.gone && s.unchecked(trip)) fill(trip); };
  const body = steps(s, trip, r => ({b: cov.all[rides.indexOf(r)]}), {from, to}, plain);
  if (!plain && joining.take && !trip.gone && rides.length && trip.end > Date.now() / 1000) body.append(button('show join', trip.start < Date.now() / 1000 + 3600 ? "I'm on this trip" : 'Follow this trip', () => joining.take(trip, s)));
  if (show) body.append(button('show', 'Show on map', () => show(trip, s)));
  d.append(body); return d;
};
// A card that finds its own backups and redraws itself in place.
export const lone = (s, trip, more = {}) => {
  const make = open => card(s, trip, {...more, open, fill: async () => { await s.seek(trip); const next = make(true); now.replaceWith(next); now = next; }});
  let now = make(more.open); return now;
};
